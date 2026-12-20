import { describe, expect, it, vi } from 'vitest'
import * as Y from 'yjs'
import type { Db, DocumentDataRow, FileRefMoi } from '../db.js'
import type { ThamChieuFile } from '../agentApi.js'
import { chayBackfill, docVideoIdTuTen } from './chayBackfill.js'

const NOW = new Date('2026-09-21T00:00:00Z')
const ngayTruoc = (n: number) => new Date(NOW.getTime() - n * 86_400_000)

/** State workspace THẬT chứa đúng các trang truyền vào — copy từ fileGc.test.ts. */
function workspaceState(pageIds: string[]): Uint8Array {
  const doc = new Y.Doc()
  const pages = doc.getMap('pages')
  doc.transact(() => {
    for (const id of pageIds) {
      const entry = new Y.Map<unknown>()
      entry.set('title', `Trang ${id}`)
      entry.set('order', 0)
      entry.set('createdAt', '2026-08-01T00:00:00.000Z')
      pages.set(id, entry)
    }
  })
  const update = Y.encodeStateAsUpdate(doc)
  doc.destroy()
  return update
}

interface FileGia { id: string; owner: string; name: string; mime: string; size: number }
interface RefGia { fileId: string; owner: string; pageId: string; nguon: string; taskId: string | null }
interface Fixture {
  workspaces?: Record<string, Uint8Array>
  /** page docs: name → { updatedAt, thamChieu } — the fake bundle returns `thamChieu` for that doc's bytes */
  docs?: Record<string, { updatedAt: Date; thamChieu: ThamChieuFile[] }>
  files?: FileGia[]
  refs?: RefGia[]
  /** ids chưa có sha256 — `layFileChuaHash` phát dần theo lô, bỏ id đã có trong `hashes` */
  chuaHash?: string[]
  /** doc names whose decode throws */
  hong?: string[]
  /** doc names the bundle cannot read (returns `null`) */
  khongDoc?: string[]
  /** file ids whose `ghiHashFile` rejects */
  hongHash?: string[]
}

function fake(f: Fixture) {
  const files = f.files ?? []
  const refs: RefGia[] = f.refs ?? []
  let moc: Date | null = null
  const docNames = Object.keys(f.docs ?? {})
  const bytesOfDoc = (name: string) => new TextEncoder().encode(name)
  const bytesOfFile = (id: string) => new TextEncoder().encode(`data:${id}`)
  const hashes = new Set<string>()
  const chuaHash = f.chuaHash ?? []
  const chuyenDoi = {
    docThamChieuFile: vi.fn((update: Uint8Array): ThamChieuFile[] | null => {
      const name = new TextDecoder().decode(update)
      if ((f.hong ?? []).includes(name)) throw new Error('doc hỏng')
      if ((f.khongDoc ?? []).includes(name)) return null
      return f.docs![name].thamChieu
    }),
  }
  // Mô phỏng `AND NOT (id = ANY($2))` của `Db.layFileChuaHash` thật: id đã báo
  // lỗi bị loại NGAY TRONG truy vấn, nên vòng lặp không bao giờ nhận lại chúng.
  const layFileChuaHash = vi.fn(async (limit: number, boQua: string[] = []) => {
    const con = chuaHash.filter((id) => !hashes.has(id) && !boQua.includes(id))
    return con.slice(0, limit).map((id) => ({ id, data: bytesOfFile(id) }))
  })
  const db = {
    // Mô phỏng SQL thật: `>=`, sắp theo (updated_at, name), cắt `LIMIT` —
    // cùng ngữ nghĩa mà `duyetTrangTheoMoc` (fileGc.ts) dựa vào.
    async listDocumentsSau(sau: Date | null, _mau: string, limit: number): Promise<DocumentDataRow[]> {
      return docNames
        .filter((n) => sau === null || f.docs![n].updatedAt >= sau)
        .sort((a, b) => f.docs![a].updatedAt.getTime() - f.docs![b].updatedAt.getTime() || a.localeCompare(b))
        .slice(0, limit)
        .map((n) => ({ name: n, data: bytesOfDoc(n), updatedAt: f.docs![n].updatedAt }))
    },
    async dongBoFileRefsCuaTrang(owner: string, pageId: string, moi: FileRefMoi[]) {
      const giu = new Set(moi.map((r) => r.fileId))
      for (let i = refs.length - 1; i >= 0; i--) if (refs[i].owner === owner && refs[i].pageId === pageId && !giu.has(refs[i].fileId)) refs.splice(i, 1)
      for (const r of moi) {
        if (!files.some((x) => x.id === r.fileId)) continue
        if (!refs.some((x) => x.fileId === r.fileId && x.pageId === pageId)) refs.push({ fileId: r.fileId, owner, pageId, nguon: r.nguon, taskId: r.taskId })
      }
    },
    async ghiMocGc(_t: string, m: Date) { moc = m },
    layFileChuaHash,
    async ghiHashFile(id: string, _sha256: string) {
      if ((f.hongHash ?? []).includes(id)) throw new Error('đĩa đầy')
      hashes.add(id)
    },
    async layAudioKhongRef() {
      return files
        .filter((x) => x.mime.startsWith('audio/') && !refs.some((r) => r.fileId === x.id))
        .map((x) => ({ id: x.id, owner: x.owner, name: x.name, size: x.size }))
    },
  } as unknown as Db
  return { db, chuyenDoi, files, refs, hashes, layFileChuaHash, moc: () => moc }
}

const file = (id: string, _lastSeenAt: Date, mime = 'audio/mp4', owner = 'leo'): FileGia => ({ id, owner, name: `${id}.m4a`, mime, size: 100 })
const ref = (fileId: string, pageId: string, owner = 'leo', taskId: string | null = null): RefGia => ({ fileId, owner, pageId, nguon: 'xong', taskId })
const tc = (id: string, videoId: string | null = null, giong: string | null = null): ThamChieuFile => ({ url: `/api/files/${id}`, videoId, giong })

describe('docVideoIdTuTen', () => {
  it('khớp <videoId>-<k>.m4a', () => expect(docVideoIdTuTen('dQw4w9WgXcQ-3.m4a')).toBe('dQw4w9WgXcQ'))
  it('tên khác → null', () => {
    expect(docVideoIdTuTen('ảnh.png')).toBeNull()
    expect(docVideoIdTuTen('abc-1.m4a')).toBeNull()
    expect(docVideoIdTuTen('dQw4w9WgXcQ.m4a')).toBeNull()
  })
})

describe('chayBackfill', () => {
  it('băm mọi file chưa có sha256 theo lô 20, quét mọi trang, đặt mốc GC, báo audio không trang nào trỏ', async () => {
    const f = fake({
      workspaces: { leo: workspaceState(['p1', 'p2']) },
      docs: { 'leo/page:p1': { updatedAt: ngayTruoc(2), thamChieu: [tc('f1', 'v', 'alloy')] }, 'leo/page:p2': { updatedAt: ngayTruoc(1), thamChieu: [] } },
      files: [...Array.from({ length: 25 }, (_, i) => file(`f${i + 1}`, NOW)), file('anh', NOW, 'image/png')],
      chuaHash: Array.from({ length: 25 }, (_, i) => `f${i + 1}`),
    })
    f.files[1].name = 'dQw4w9WgXcQ-1.m4a' // f2: orphan with a parseable name
    const log: string[] = []
    const kq = await chayBackfill(f.db, f.chuyenDoi, (s) => log.push(s))
    expect(kq).toEqual({ daBam: 25, fileLoi: 0, trangDaQuet: 2, trangLoi: 0, khongRoTrang: 24 })
    expect(f.layFileChuaHash.mock.calls).toEqual([[20, []], [20, []], [20, []]]) // 20 + 5 + empty
    expect(f.hashes.size).toBe(25)
    expect(f.refs).toEqual([{ fileId: 'f1', owner: 'leo', pageId: 'p1', nguon: 'backfill', taskId: null }])
    expect(f.moc()).toEqual(ngayTruoc(1))
    expect(log.some((l) => l.includes('f2') && l.includes('videoId=dQw4w9WgXcQ'))).toBe(true)
  })

  it('chạy lần hai: không băm lại, không nhân đôi refs, giữ task_id của ref có sẵn', async () => {
    const f = fake({
      workspaces: { leo: workspaceState(['p1']) },
      docs: { 'leo/page:p1': { updatedAt: ngayTruoc(1), thamChieu: [tc('f1')] } },
      files: [file('f1', NOW)],
      refs: [ref('f1', 'p1', 'leo', 'tx')],
      chuaHash: [],
    })
    const kq = await chayBackfill(f.db, f.chuyenDoi, () => {})
    expect(kq.daBam).toBe(0)
    expect(f.refs).toEqual([{ fileId: 'f1', owner: 'leo', pageId: 'p1', nguon: 'xong', taskId: 'tx' }])
  })

  it('trang trỏ id đã xoá hoặc decode ném → bỏ qua, đếm trangLoi, tiếp tục', async () => {
    const f = fake({
      workspaces: { leo: workspaceState(['p1', 'p2']) },
      docs: {
        'leo/page:p1': { updatedAt: ngayTruoc(2), thamChieu: [tc('da-xoa')] },
        'leo/page:p2': { updatedAt: ngayTruoc(1), thamChieu: [tc('f1')] },
      },
      files: [file('f1', NOW)],
      chuaHash: [],
      hong: ['leo/page:p1'],
    })
    const kq = await chayBackfill(f.db, f.chuyenDoi, () => {})
    expect(kq).toMatchObject({ trangDaQuet: 2, trangLoi: 1 })
    expect(f.refs.map((r) => r.fileId)).toEqual(['f1'])
  })

  // Cùng lý do với fileGc — `null` là "không đọc
  // được trang", đưa `[]` xuống `dongBoFileRefsCuaTrang` sẽ xoá sạch ref của
  // trang đó. Backfill chạy MỘT LẦN sau deploy nên một lỗi ở đây là mất luôn.
  it('bundle trả null cho một trang → refs của trang đó KHÔNG bị đụng, đếm trangLoi, trang khác vẫn seed', async () => {
    const f = fake({
      workspaces: { leo: workspaceState(['p1', 'p2']) },
      docs: {
        'leo/page:p1': { updatedAt: ngayTruoc(2), thamChieu: [] },
        'leo/page:p2': { updatedAt: ngayTruoc(1), thamChieu: [tc('f2')] },
      },
      files: [file('f1', NOW), file('f2', NOW)],
      refs: [ref('f1', 'p1', 'leo', 't1')],
      chuaHash: [],
      khongDoc: ['leo/page:p1'],
    })
    const log: string[] = []
    const kq = await chayBackfill(f.db, f.chuyenDoi, (s) => log.push(s))
    expect(kq).toMatchObject({ trangDaQuet: 2, trangLoi: 1 })
    expect(f.refs.map((r) => r.fileId).sort()).toEqual(['f1', 'f2'])
    expect(log.some((l) => l.includes('không đọc được khối của trang') && l.includes('leo/page:p1'))).toBe(true)
    expect(f.moc()).toEqual(ngayTruoc(1))
  })

  it('file băm lỗi → bỏ qua, không kẹt vòng lặp, vẫn seed refs cho các trang khác', async () => {
    const f = fake({
      workspaces: { leo: workspaceState(['p1']) },
      docs: { 'leo/page:p1': { updatedAt: ngayTruoc(1), thamChieu: [tc('f1')] } },
      files: [file('f1', NOW), file('f2', NOW), file('f3', NOW)],
      chuaHash: ['f1', 'f2', 'f3'],
      hongHash: ['f2'],
    })
    const log: string[] = []
    const kq = await chayBackfill(f.db, f.chuyenDoi, (s) => log.push(s))
    expect(kq.daBam).toBe(2)
    // CLI in nguyên object này làm tổng kết — số file băm lỗi
    // phải nằm trong đó, không chỉ trôi qua log.
    expect(kq.fileLoi).toBe(1)
    expect(f.hashes).toEqual(new Set(['f1', 'f3']))
    // Id lỗi được loại ở TRUY VẤN, nên lượt hai trả 0 hàng và
    // vòng lặp dừng vì hết việc — không phải vì luật "cả lô đều lỗi thì break",
    // luật đó bỏ sót phần còn lại của bảng khi lô đầu toàn file hỏng.
    expect(f.layFileChuaHash.mock.calls).toEqual([[20, []], [20, ['f2']]])
    expect(log.some((l) => l.includes('f2'))).toBe(true)
    expect(f.refs).toEqual([{ fileId: 'f1', owner: 'leo', pageId: 'p1', nguon: 'backfill', taskId: null }])
    expect(f.moc()).toEqual(ngayTruoc(1))
  })
})
