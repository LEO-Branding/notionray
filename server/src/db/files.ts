import type pg from 'pg'
import type { Db } from './kieu.js'
import { rollbackVaNha } from './hang.js'

export function taoDbFiles(pool: pg.Pool): Pick<
  Db,
  | 'insertFile'
  | 'readFile'
  | 'timFileTheoHash'
  | 'sumFileBytesToanBo'
  | 'locFileCuaOwner'
  | 'ghiFileRefs'
  | 'xoaFileRefsTheoTask'
  | 'dongBoFileRefsCuaTrang'
  | 'docGiongLocal'
  | 'thayGiongLocal'
  | 'coGiongLocal'
  | 'timNguonDubtrack'
  | 'datBangHashChoRefs'
  | 'layMoiFileRefs'
  | 'layFileAudio'
  | 'layAudioKhongRef'
  | 'xoaFiles'
  | 'danhDauDaThay'
  | 'xoaFileAudioCu'
  | 'docMocGc'
  | 'ghiMocGc'
  | 'listDocumentsSau'
  | 'layFileChuaHash'
  | 'ghiHashFile'
  | 'sumFileBytes'
> {
  return {
    async insertFile(id, owner, mime, name, data, sha256) {
      await pool.query(
        'INSERT INTO files (id, owner, mime, name, size, data, sha256) VALUES ($1, $2, $3, $4, $5, $6, $7)',
        [id, owner, mime, name, data.byteLength, Buffer.from(data), sha256],
      )
    },
    async readFile(id) {
      const res = await pool.query<{ mime: string; name: string; data: Buffer }>(
        'SELECT mime, name, data FROM files WHERE id = $1',
        [id],
      )
      const row = res.rows[0]
      return row ? { mime: row.mime, name: row.name, data: new Uint8Array(row.data) } : null
    },
    async timFileTheoHash(owner, sha256) {
      const res = await pool.query<{ id: string; name: string; mime: string; size: number }>(
        'SELECT id, name, mime, size FROM files WHERE owner = $1 AND sha256 = $2 LIMIT 1',
        [owner, sha256],
      )
      return res.rows[0] ?? null
    },
    async sumFileBytesToanBo() {
      const res = await pool.query<{ total: string }>('SELECT COALESCE(sum(size), 0) AS total FROM files')
      return Number(res.rows[0].total)
    },
    async locFileCuaOwner(owner, ids) {
      if (ids.length === 0) return []
      const res = await pool.query<{ id: string }>(
        'SELECT id FROM files WHERE owner = $1 AND id = ANY($2) ORDER BY id', [owner, ids],
      )
      return res.rows.map((r) => r.id)
    },
    async ghiFileRefs(refs) {
      for (const r of refs) {
        // INSERT … SELECT: a ref may name a file that was already deleted
        // (the dubtrack block outlives its file) — skip instead of
        // tripping the FK.
        // DO NOTHING, never DO UPDATE: an existing row must keep its task_id.
        // A re-dub that hits the sha256 dedupe hands back the SAME file id, so
        // an update would move a LIVE ref onto the new task — and the
        // `store_failed` rollback (`xoaFileRefsTheoTask`) would then delete a
        // ref the page still shows, leaving the audio to be GC'd.
        await pool.query(
          `INSERT INTO file_refs (file_id, owner, page_id, video_id, giong, task_id, nguon)
           SELECT id, $2, $3, $4, $5, $6, $7 FROM files WHERE id = $1
           ON CONFLICT (file_id, page_id) DO NOTHING`,
          [r.fileId, r.owner, r.pageId, r.videoId, r.giong, r.taskId, r.nguon],
        )
      }
    },
    async xoaFileRefsTheoTask(taskId) {
      await pool.query('DELETE FROM file_refs WHERE task_id = $1', [taskId])
    },
    async dongBoFileRefsCuaTrang(owner, pageId, refs) {
      const client = await pool.connect()
      try {
        await client.query('BEGIN')
        await client.query(
          'DELETE FROM file_refs WHERE owner = $1 AND page_id = $2 AND NOT (file_id = ANY($3))',
          [owner, pageId, refs.map((r) => r.fileId)],
        )
        for (const r of refs) {
          // DO NOTHING on conflict: an existing row (usually written by /xong)
          // keeps its task_id, which the store_failed rollback relies on.
          await client.query(
            `INSERT INTO file_refs (file_id, owner, page_id, video_id, giong, task_id, nguon)
             SELECT id, $2, $3, $4, $5, $6, $7 FROM files WHERE id = $1
             ON CONFLICT (file_id, page_id) DO NOTHING`,
            [r.fileId, owner, pageId, r.videoId, r.giong, r.taskId, r.nguon],
          )
        }
        await client.query('COMMIT')
        client.release()
      } catch (err) {
        await rollbackVaNha(client)
        throw err
      }
    },
    async docGiongLocal() {
      const res = await pool.query<{ id: string; ten: string; mo_ta: string }>(
        'SELECT id, ten, mo_ta FROM giong_local ORDER BY thu_tu',
      )
      return res.rows.map((r) => ({ id: r.id, ten: r.ten, moTa: r.mo_ta }))
    },
    async thayGiongLocal(ds) {
      const client = await pool.connect()
      try {
        await client.query('BEGIN')
        // Dưới READ COMMITTED, DELETE của lượt sau không thấy hàng lượt trước vừa chèn nên INSERT va khoá chính → tuần tự hoá người ghi.
        await client.query("SELECT pg_advisory_xact_lock(hashtext('giong_local')::bigint)")
        await client.query('DELETE FROM giong_local')
        for (const [i, g] of ds.entries()) {
          await client.query(
            'INSERT INTO giong_local (id, ten, mo_ta, thu_tu, cap_nhat) VALUES ($1, $2, $3, $4, now())',
            [g.id, g.ten, g.moTa, i],
          )
        }
        await client.query('COMMIT')
        client.release()
      } catch (err) {
        await rollbackVaNha(client)
        throw err
      }
    },
    async coGiongLocal(id) {
      const res = await pool.query('SELECT 1 FROM giong_local WHERE id = $1', [id])
      return res.rowCount === 1
    },
    async timNguonDubtrack(owner, videoId, giong, bangHash, truPageId) {
      const res = await pool.query<{ page_id: string; file_ids: string[] }>(
        `SELECT r.page_id, array_agg(r.file_id ORDER BY r.file_id) AS file_ids, max(r.created_at) AS moi
         FROM file_refs r JOIN files f ON f.id = r.file_id AND f.owner = r.owner
         WHERE r.owner = $1 AND r.video_id = $2 AND r.giong = $3 AND r.bang_hash = $4 AND r.page_id <> $5
         GROUP BY r.page_id ORDER BY moi DESC, r.page_id LIMIT 3`,
        [owner, videoId, giong, bangHash, truPageId],
      )
      return res.rows.map((r) => ({ pageId: r.page_id, fileIds: r.file_ids }))
    },
    async datBangHashChoRefs(owner, pageId, fileIds, bangHash) {
      if (fileIds.length === 0) return
      await pool.query(
        'UPDATE file_refs SET bang_hash = $4 WHERE owner = $1 AND page_id = $2 AND file_id = ANY($3)',
        [owner, pageId, fileIds, bangHash],
      )
    },
    async layMoiFileRefs() {
      const res = await pool.query<{ file_id: string; owner: string; page_id: string }>(
        'SELECT file_id, owner, page_id FROM file_refs ORDER BY file_id, page_id',
      )
      return res.rows.map((r) => ({ fileId: r.file_id, owner: r.owner, pageId: r.page_id }))
    },
    async layFileAudio(owner) {
      // Điều kiện join `r.owner = f.owner` là BẮT BUỘC: route đọc tiêu đề và
      // độ sống của mỗi ref từ workspace của owner ĐANG GỌI, nên một ref của
      // người khác trỏ vào file này sẽ hiện thành dòng "trang chết, không tiêu
      // đề" trong danh sách của họ và để lộ pageId của người kia.
      const res = await pool.query<{
        id: string; name: string; mime: string; size: number; sha256: string | null; created_at: Date; last_seen_at: Date
        refs: { pageId: string; videoId: string | null; giong: string | null }[] | null
      }>(
        `SELECT f.id, f.name, f.mime, f.size, f.sha256, f.created_at, f.last_seen_at,
                json_agg(json_build_object('pageId', r.page_id, 'videoId', r.video_id, 'giong', r.giong) ORDER BY r.page_id)
                  FILTER (WHERE r.file_id IS NOT NULL) AS refs
         FROM files f LEFT JOIN file_refs r ON r.file_id = f.id AND r.owner = f.owner
         WHERE f.owner = $1 AND f.mime LIKE 'audio/%'
         GROUP BY f.id ORDER BY f.created_at DESC`,
        [owner],
      )
      return res.rows.map((r) => ({
        id: r.id, name: r.name, mime: r.mime, size: r.size, sha256: r.sha256,
        createdAt: r.created_at, lastSeenAt: r.last_seen_at, refs: r.refs ?? [],
      }))
    },
    async layAudioKhongRef() {
      const res = await pool.query<{ id: string; owner: string; name: string; size: number }>(
        `SELECT f.id, f.owner, f.name, f.size FROM files f
         WHERE f.mime LIKE 'audio/%' AND NOT EXISTS (SELECT 1 FROM file_refs r WHERE r.file_id = f.id)
         ORDER BY f.created_at`,
      )
      return res.rows
    },
    async xoaFiles(owner, ids) {
      if (ids.length === 0) return []
      const res = await pool.query<{ id: string }>(
        'DELETE FROM files WHERE owner = $1 AND id = ANY($2) RETURNING id', [owner, ids],
      )
      return res.rows.map((r) => r.id)
    },
    async danhDauDaThay(fileIds, luc) {
      if (fileIds.length === 0) return
      await pool.query('UPDATE files SET last_seen_at = $2 WHERE id = ANY($1)', [fileIds, luc])
    },
    async xoaFileAudioCu(truoc) {
      const res = await pool.query<{ id: string; size: number }>(
        "DELETE FROM files WHERE mime LIKE 'audio/%' AND last_seen_at < $1 RETURNING id, size", [truoc],
      )
      return res.rows
    },
    async docMocGc(ten) {
      const res = await pool.query<{ moc: Date }>('SELECT moc FROM gc_moc WHERE ten = $1', [ten])
      return res.rows[0]?.moc ?? null
    },
    async ghiMocGc(ten, moc) {
      await pool.query(
        'INSERT INTO gc_moc (ten, moc) VALUES ($1, $2) ON CONFLICT (ten) DO UPDATE SET moc = EXCLUDED.moc', [ten, moc],
      )
    },
    async listDocumentsSau(moc, mau, limit) {
      // `>=` là CỐ Ý (xem docstring ở interface): lô sau lặp lại hàng biên,
      // người gọi bỏ trùng theo tên — đổi lại không hàng nào rơi khỏi mọi lô.
      const res = await pool.query<{ name: string; data: Buffer; updated_at: Date }>(
        `SELECT name, data, updated_at FROM documents
         WHERE name LIKE $2 AND ($1::timestamptz IS NULL OR updated_at >= $1)
         ORDER BY updated_at, name LIMIT $3`,
        [moc, mau, limit],
      )
      return res.rows.map((r) => ({ name: r.name, data: new Uint8Array(r.data), updatedAt: r.updated_at }))
    },
    async layFileChuaHash(limit, boQua) {
      const res = await pool.query<{ id: string; data: Buffer }>(
        'SELECT id, data FROM files WHERE sha256 IS NULL AND NOT (id = ANY($2)) ORDER BY created_at LIMIT $1',
        [limit, boQua],
      )
      return res.rows.map((r) => ({ id: r.id, data: new Uint8Array(r.data) }))
    },
    async ghiHashFile(id, sha256) {
      await pool.query('UPDATE files SET sha256 = $2 WHERE id = $1', [id, sha256])
    },
    async sumFileBytes(owner) {
      // COALESCE: sum() trên 0 hàng là NULL, không phải 0.
      const res = await pool.query<{ total: string }>(
        'SELECT COALESCE(sum(size), 0) AS total FROM files WHERE owner = $1',
        [owner],
      )
      return Number(res.rows[0].total)
    },
  }
}
