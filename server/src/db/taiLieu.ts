import type pg from 'pg'
import type { Db } from './kieu.js'
import { docIdTrang, rollbackVaNha } from './hang.js'

export function taoDbTaiLieu(pool: pg.Pool): Pick<
  Db,
  | 'fetchDocument'
  | 'fetchDocumentUpdatedAt'
  | 'fetchDocumentsUpdatedAt'
  | 'storeDocument'
  | 'listDocumentNames'
  | 'listDocuments'
  | 'deleteDocumentWithSnapshots'
  | 'insertSnapshotIfMissing'
  | 'listSnapshotSlots'
  | 'listSnapshotDocs'
  | 'readSnapshotDoc'
  | 'listSnapshotsForDoc'
  | 'pruneSnapshots'
> {
  return {
    async fetchDocument(name) {
      const res = await pool.query<{ data: Buffer }>('SELECT data FROM documents WHERE name = $1', [name])
      return res.rows[0] ? new Uint8Array(res.rows[0].data) : null
    },
    async fetchDocumentUpdatedAt(name) {
      const res = await pool.query<{ updated_at: Date }>(
        'SELECT updated_at FROM documents WHERE name = $1',
        [name],
      )
      return res.rows[0] ? res.rows[0].updated_at : null
    },
    async fetchDocumentsUpdatedAt(names) {
      if (names.length === 0) return new Map()
      const res = await pool.query<{ name: string; updated_at: Date }>(
        'SELECT name, updated_at FROM documents WHERE name = ANY($1)',
        [names],
      )
      return new Map(res.rows.map((r) => [r.name, r.updated_at]))
    },
    async storeDocument(name, data) {
      await pool.query(
        `INSERT INTO documents (name, data, updated_at) VALUES ($1, $2, now())
         ON CONFLICT (name) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`,
        [name, Buffer.from(data)],
      )
    },
    async listDocumentNames() {
      const res = await pool.query<{ name: string }>('SELECT name FROM documents ORDER BY name')
      return res.rows.map((r) => r.name)
    },
    async listDocuments() {
      const res = await pool.query<{ name: string; updated_at: Date }>(
        'SELECT name, updated_at FROM documents ORDER BY name',
      )
      return res.rows.map((r) => ({ name: r.name, updatedAt: r.updated_at }))
    },
    async deleteDocumentWithSnapshots(name) {
      // Một transaction: không bao giờ để lại snapshot mồ côi của một document
      // đã biến mất (hoặc ngược lại — document mất mà snapshot còn thì lần GC
      // sau không nhìn thấy nó nữa để dọn).
      const client = await pool.connect()
      try {
        await client.query('BEGIN')
        await client.query('DELETE FROM snapshots WHERE doc_name = $1', [name])
        // Thu hồi link công khai trong CÙNG transaction: doc biến mất mà hàng
        // public_links còn lại nghĩa là một URL sống trỏ vào hư không, và
        // không lần GC nào sau này nhìn thấy nó nữa để dọn.
        await client.query('DELETE FROM public_links WHERE doc_name = $1', [name])
        // Phản hồi form nằm ngoài Y.Doc và ngoài snapshot — không dọn ở đây thì
        // không lần GC nào thấy chúng nữa.
        await client.query('DELETE FROM form_phan_hoi WHERE doc_name = $1', [name])
        await client.query('DELETE FROM form_da_xem WHERE doc_name = $1', [name])
        await client.query('DELETE FROM chia_se_dich_danh WHERE doc_name = $1', [name])
        const trang = docIdTrang(name)
        if (trang !== null) {
          await client.query('DELETE FROM file_refs WHERE owner = $1 AND page_id = $2', [trang.owner, trang.pageId])
        }
        await client.query('DELETE FROM documents WHERE name = $1', [name])
        await client.query('COMMIT')
        client.release()
      } catch (err) {
        await rollbackVaNha(client)
        throw err
      }
    },
    async insertSnapshotIfMissing(docName, kind, name, data) {
      await pool.query(
        `INSERT INTO snapshots (doc_name, kind, name, data) VALUES ($1, $2, $3, $4)
         ON CONFLICT (doc_name, kind, name) DO NOTHING`,
        [docName, kind, name, Buffer.from(data)],
      )
    },
    // Mọi truy vấn snapshot đều lọc theo chủ sở hữu: `split_part(doc_name,
    // '/', 1)` là phần trước dấu '/' của tên tài liệu. Không lọc thì một user
    // khác đọc được toàn bộ ảnh chụp nội dung của người khác.
    async listSnapshotSlots(owner) {
      const res = await pool.query<{ kind: 'hourly' | 'daily'; name: string }>(
        `SELECT DISTINCT kind, name FROM snapshots WHERE split_part(doc_name, '/', 1) = $1
         ORDER BY kind, name`,
        [owner],
      )
      return res.rows
    },
    async listSnapshotDocs(kind, name, owner) {
      // Trả METADATA, không kèm bytes: một slot gom mọi trang của workspace, và
      // gói tất cả vào một JSON base64 làm RAM server phình theo tổng dung
      // lượng ghi chú. Muốn nội dung thì lấy từng doc qua readSnapshotDoc.
      const res = await pool.query<{ doc_name: string; bytes: string; taken_at: Date }>(
        `SELECT doc_name, octet_length(data) AS bytes, taken_at FROM snapshots
         WHERE kind = $1 AND name = $2 AND split_part(doc_name, '/', 1) = $3 ORDER BY doc_name`,
        [kind, name, owner],
      )
      return res.rows.map((r) => ({
        docName: r.doc_name,
        bytes: Number(r.bytes),
        takenAt: r.taken_at.toISOString(),
      }))
    },
    async readSnapshotDoc(kind, name, docName, owner) {
      const res = await pool.query<{ data: Buffer }>(
        `SELECT data FROM snapshots
         WHERE kind = $1 AND name = $2 AND doc_name = $3 AND split_part(doc_name, '/', 1) = $4`,
        [kind, name, docName, owner],
      )
      return res.rows[0] ? new Uint8Array(res.rows[0].data) : null
    },
    async listSnapshotsForDoc(docName, owner) {
      const res = await pool.query<{ kind: 'hourly' | 'daily'; name: string; taken_at: Date; bytes: string; hash: string }>(
        `SELECT kind, name, taken_at, octet_length(data) AS bytes, md5(data) AS hash
         FROM snapshots
         WHERE doc_name = $1 AND split_part(doc_name, '/', 1) = $2
         ORDER BY taken_at DESC`,
        [docName, owner],
      )
      return res.rows.map((r) => ({
        kind: r.kind,
        name: r.name,
        takenAt: r.taken_at.toISOString(),
        bytes: Number(r.bytes),
        hash: r.hash,
      }))
    },
    async pruneSnapshots(kind, keep) {
      // Giữ `keep` slot (theo tên, mới nhất) — xoá mọi hàng thuộc slot cũ hơn
      await pool.query(
        `DELETE FROM snapshots WHERE kind = $1 AND name NOT IN (
           SELECT name FROM (SELECT DISTINCT name FROM snapshots WHERE kind = $1 ORDER BY name DESC LIMIT $2) AS newest
         )`,
        [kind, keep],
      )
    },
  }
}
