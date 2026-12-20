import { describe, expect, it, vi } from 'vitest'
import * as Y from 'yjs'
import type { Db, DocumentDataRow, FileRefMoi } from './db.js'
import type { ThamChieuFile } from './agentApi.js'
import { runFileGc, refsTuThamChieu, duyetTrangTheoMoc } from './fileGc.js'

const NOW = new Date('2026-09-21T00:00:00Z')
const ngayTruoc = (n: number) => new Date(NOW.getTime() - n * 86_400_000)
const TRAN = { tepMbHeThong: 1024 }

/** State workspace THẬT chứa đúng các trang truyền vào — copy từ orphanGc.test.ts. */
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

interface FileGia { id: string; owner: string; mime: string; size: number; lastSeenAt: Date }
interface RefGia { fileId: string; owner: string; pageId: string; nguon: string; taskId: string | null }
interface Fixture {
  workspaces?: Record<string, Uint8Array>
  /** page docs: name → { updatedAt, thamChieu } — the fake bundle returns `thamChieu` for that doc's bytes */
  docs?: Record<string, { updatedAt: Date; thamChieu: ThamChieuFile[] }>
  files?: FileGia[]
  refs?: RefGia[]
  moc?: Date | null
  tongBytes?: number
  /** doc names whose decode throws */
  hong?: string[]
  /** doc names the bundle cannot read (returns `null`) */
  khongDoc?: string[]
}

function fake(f: Fixture) {
  const files = f.files ?? []
  const refs: RefGia[] = [...(f.refs ?? [])]
  let moc: Date | null = f.moc ?? null
  const docNames = Object.keys(f.docs ?? {})
  const bytesOf = (name: string) => new TextEncoder().encode(name)
  const chuyenDoi = {
    docThamChieuFile: vi.fn((update: Uint8Array): ThamChieuFile[] | null => {
      const name = new TextDecoder().decode(update)
      if ((f.hong ?? []).includes(name)) throw new Error('doc hỏng')
      if ((f.khongDoc ?? []).includes(name)) return null
      return f.docs![name].thamChieu
    }),
  }
  // Mô phỏng SQL thật: mốc so bằng `>=` (Date của JS chỉ giữ mili giây, còn
  // `updated_at` lưu micro giây — `>` bỏ sót trang ghi cùng mili giây với max
  // của lô), sắp theo (updated_at, name), cắt `LIMIT`.
  const listDocumentsSau = vi.fn(async (sau: Date | null, _mau: string, limit: number): Promise<DocumentDataRow[]> =>
    docNames
      .filter((n) => sau === null || f.docs![n].updatedAt >= sau)
      .sort((a, b) => f.docs![a].updatedAt.getTime() - f.docs![b].updatedAt.getTime() || a.localeCompare(b))
      .slice(0, limit)
      .map((n) => ({ name: n, data: bytesOf(n), updatedAt: f.docs![n].updatedAt })))
  const db = {
    async fetchDocument(name: string) {
      return name.endsWith('/workspace') ? (f.workspaces?.[name.slice(0, -'/workspace'.length)] ?? null) : null
    },
    async docMocGc() { return moc },
    async ghiMocGc(_t: string, m: Date) { moc = m },
    listDocumentsSau,
    async dongBoFileRefsCuaTrang(owner: string, pageId: string, moi: FileRefMoi[]) {
      const giu = new Set(moi.map((r) => r.fileId))
      for (let i = refs.length - 1; i >= 0; i--) if (refs[i].owner === owner && refs[i].pageId === pageId && !giu.has(refs[i].fileId)) refs.splice(i, 1)
      for (const r of moi) {
        if (!files.some((x) => x.id === r.fileId)) continue
        if (!refs.some((x) => x.fileId === r.fileId && x.pageId === pageId)) refs.push({ fileId: r.fileId, owner, pageId, nguon: r.nguon, taskId: r.taskId })
      }
    },
    async layMoiFileRefs() { return refs.map((r) => ({ fileId: r.fileId, owner: r.owner, pageId: r.pageId })) },
    async danhDauDaThay(ids: string[], luc: Date) { for (const x of files) if (ids.includes(x.id)) x.lastSeenAt = luc },
    async xoaFileAudioCu(truoc: Date) {
      const chet = files.filter((x) => x.mime.startsWith('audio/') && x.lastSeenAt < truoc)
      for (const c of chet) { files.splice(files.indexOf(c), 1); for (let i = refs.length - 1; i >= 0; i--) if (refs[i].fileId === c.id) refs.splice(i, 1) }
      return chet.map((c) => ({ id: c.id, size: c.size }))
    },
    async sumFileBytesToanBo() { return f.tongBytes ?? files.reduce((s, x) => s + x.size, 0) },
  } as unknown as Db
  return { db, chuyenDoi, files, refs, listDocumentsSau, moc: () => moc }
}

const file = (id: string, lastSeenAt: Date, mime = 'audio/mp4', owner = 'leo'): FileGia => ({ id, owner, mime, size: 100, lastSeenAt })
const ref = (fileId: string, pageId: string, owner = 'leo', taskId: string | null = null): RefGia => ({ fileId, owner, pageId, nguon: 'xong', taskId })
const tc = (id: string, videoId: string | null = null, giong: string | null = null): ThamChieuFile => ({ url: `/api/files/${id}`, videoId, giong })

describe('refsTuThamChieu', () => {
  it('chỉ giữ url /api/files/, id là phần còn lại, mang videoId/giong', () => {
    expect(refsTuThamChieu('leo', 'p1', [tc('a', 'v', 'alloy'), { url: 'https://ngoai/x', videoId: null, giong: null }], 'quet'))
      .toEqual([{ fileId: 'a', owner: 'leo', pageId: 'p1', videoId: 'v', giong: 'alloy', taskId: null, nguon: 'quet' }])
  })
})

// `listDocumentsSau` không được nạp MỌI trang khớp mẫu trong một truy vấn (lượt
// GC đầu và backfill trên máy chủ 2 GB RAM), và lọc bằng `> date_trunc('milliseconds', …)`
// thì một trang persist cùng mili giây với max của lô — nhưng SAU lượt SELECT —
// bị bỏ qua VĨNH VIỄN. Nên quét theo lô với `>=`, và người gọi tự bỏ tên đã
// thấy trong lượt này.
describe('duyetTrangTheoMoc', () => {
  const docsGia = (n: number, luc: (i: number) => Date) => Object.fromEntries(
    Array.from({ length: n }, (_, i) => [`leo/page:p${String(i).padStart(3, '0')}`, { updatedAt: luc(i), thamChieu: [] }]),
  )

  it('250 trang, lô 100 → quét đủ 250 tên, mỗi tên đúng một lần, 3 lượt truy vấn', async () => {
    const f = fake({ docs: docsGia(250, (i) => new Date(NOW.getTime() - (250 - i) * 60_000)) })
    const ten: string[] = []
    for await (const row of duyetTrangTheoMoc(f.db, null, '%/page:%', 100)) ten.push(row.name)
    expect(ten).toHaveLength(250)
    expect(new Set(ten).size).toBe(250)
    expect(f.listDocumentsSau).toHaveBeenCalledTimes(3)
  })

  // Nhiều hơn `limit` trang chung đúng một mili giây thì con
  // trỏ không tiến được, và vì mốc được LƯU đúng mili giây đó, lượt sau lại
  // kẹt y hệt — phần dư không bao giờ có refs, audio tải tay trong đó chết sau
  // 30 ngày. Thiết kế chưa xử lý được ca này, nhưng phải kêu lên chứ không im lặng.
  it('hơn limit trang cùng một mili giây → console.warn một lần, không ném, không lặp vô hạn', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const cung = new Date(NOW.getTime() - 60_000)
    const f = fake({ docs: Object.fromEntries(
      Array.from({ length: 4 }, (_, i) => [`leo/page:q${i}`, { updatedAt: cung, thamChieu: [] }]),
    ) })
    const ten: string[] = []
    for await (const row of duyetTrangTheoMoc(f.db, null, '%/page:%', 3)) ten.push(row.name)
    expect(ten).toHaveLength(3)
    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn.mock.calls[0][0]).toContain('cùng một mili-giây')
    warn.mockRestore()
  })

  it('trang ghi CÙNG mili giây với con trỏ không bị bỏ sót', async () => {
    // p099 và p100 cùng mốc: với `>` thì p100 rơi ra khỏi mọi lô về sau.
    const luc = (i: number) => new Date(NOW.getTime() - (250 - Math.min(i, 99)) * 60_000)
    const f = fake({ docs: docsGia(101, (i) => (i === 100 ? luc(99) : luc(i))) })
    const ten: string[] = []
    for await (const row of duyetTrangTheoMoc(f.db, null, '%/page:%', 100)) ten.push(row.name)
    expect(ten).toContain('leo/page:p100')
    expect(ten).toHaveLength(101)
  })
})

describe('runFileGc', () => {
  it('lượt đầu (mốc null) quét mọi trang, đồng bộ refs, bump last_seen_at cho file được trang sống trỏ', async () => {
    const f = fake({ workspaces: { leo: workspaceState(['p1']) }, docs: { 'leo/page:p1': { updatedAt: ngayTruoc(1), thamChieu: [tc('f1')] } }, files: [file('f1', ngayTruoc(40))] })
    const kq = await runFileGc(f.db, f.chuyenDoi, NOW, TRAN)
    expect(kq).toEqual({ trangDaQuet: 1, trangLoi: 0, fileDaXoa: 0, byteDaXoa: 0 })
    expect(f.refs).toEqual([{ fileId: 'f1', owner: 'leo', pageId: 'p1', nguon: 'quet', taskId: null }])
    expect(f.files[0].lastSeenAt).toEqual(NOW)
    expect(f.moc()).toEqual(ngayTruoc(1))
  })

  it('lượt sau chỉ decode doc mới hơn mốc; mốc = max(updated_at) của lô, không phải now', async () => {
    const f = fake({ workspaces: { leo: workspaceState(['p1', 'p2']) }, docs: {
      'leo/page:p1': { updatedAt: ngayTruoc(5), thamChieu: [tc('f1')] },
      'leo/page:p2': { updatedAt: ngayTruoc(2), thamChieu: [tc('f2')] },
    }, files: [file('f1', NOW), file('f2', NOW)], moc: ngayTruoc(3) })
    await runFileGc(f.db, f.chuyenDoi, NOW, TRAN)
    expect(f.chuyenDoi.docThamChieuFile).toHaveBeenCalledTimes(1)
    expect(f.moc()).toEqual(ngayTruoc(2))
  })

  it('không có doc mới → mốc không đổi', async () => {
    const f = fake({ workspaces: { leo: workspaceState([]) }, docs: {}, moc: ngayTruoc(3) })
    await runFileGc(f.db, f.chuyenDoi, NOW, TRAN)
    expect(f.moc()).toEqual(ngayTruoc(3))
  })

  it('trang trỏ id KHÔNG còn trong files (khối dubtrack sống lâu hơn file) → bỏ qua ref đó, không ném, mốc vẫn tiến', async () => {
    const f = fake({ workspaces: { leo: workspaceState(['p1']) }, docs: { 'leo/page:p1': { updatedAt: ngayTruoc(1), thamChieu: [tc('da-xoa'), tc('f1')] } }, files: [file('f1', ngayTruoc(40))] })
    const kq = await runFileGc(f.db, f.chuyenDoi, NOW, TRAN)
    expect(kq.trangLoi).toBe(0)
    expect(f.refs.map((r) => r.fileId)).toEqual(['f1'])
    expect(f.moc()).toEqual(ngayTruoc(1))
  })

  it('một trang decode ném → log, đếm trangLoi, trang khác vẫn quét, mốc vẫn tiến qua trang hỏng', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    const f = fake({ workspaces: { leo: workspaceState(['p1', 'p2']) }, docs: {
      'leo/page:p1': { updatedAt: ngayTruoc(2), thamChieu: [] },
      'leo/page:p2': { updatedAt: ngayTruoc(1), thamChieu: [tc('f2')] },
    }, files: [file('f2', ngayTruoc(40))], hong: ['leo/page:p1'] })
    const kq = await runFileGc(f.db, f.chuyenDoi, NOW, TRAN)
    expect(kq).toMatchObject({ trangDaQuet: 2, trangLoi: 1 })
    expect(f.refs.map((r) => r.fileId)).toEqual(['f2'])
    expect(f.moc()).toEqual(ngayTruoc(1))
    expect(err).toHaveBeenCalledTimes(1)
    err.mockRestore()
  })

  // Bundle trả `null` = KHÔNG đọc được trang. Coi
  // nó như `[]` sẽ gọi `dongBoFileRefsCuaTrang(…, [])` và cắt sạch ref của
  // trang — audio đang sống bị GC sau 30 ngày. Xử y hệt nhánh catch: giữ refs,
  // đếm `trangLoi`, mốc vẫn tiến qua trang đó.
  it('bundle trả null cho một trang → refs của trang đó KHÔNG bị đụng, trangLoi 1, mốc vẫn tiến', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    const f = fake({ workspaces: { leo: workspaceState(['p1', 'p2']) }, docs: {
      'leo/page:p1': { updatedAt: ngayTruoc(2), thamChieu: [] },
      'leo/page:p2': { updatedAt: ngayTruoc(1), thamChieu: [tc('f2')] },
    }, files: [file('f1', ngayTruoc(40)), file('f2', ngayTruoc(40))], refs: [ref('f1', 'p1', 'leo', 't1')], khongDoc: ['leo/page:p1'] })
    const kq = await runFileGc(f.db, f.chuyenDoi, NOW, TRAN)
    expect(kq).toMatchObject({ trangDaQuet: 2, trangLoi: 1, fileDaXoa: 0 })
    expect(f.refs.map((r) => r.fileId).sort()).toEqual(['f1', 'f2'])
    expect(f.files.find((x) => x.id === 'f1')!.lastSeenAt).toEqual(NOW)
    expect(f.moc()).toEqual(ngayTruoc(1))
    // Nhánh RIÊNG, không phải TypeError tình cờ lọt vào catch: log phải nói rõ
    // "không đọc được khối", vì đây là bundle cũ chứ không phải doc hỏng.
    expect(err).toHaveBeenCalledTimes(1)
    expect(err.mock.calls[0][0]).toContain('không đọc được khối của trang')
    expect(err.mock.calls[0][1]).toBe('leo/page:p1')
    err.mockRestore()
  })

  // Race CÓ GIỚI HẠN, đã cân nhắc và chấp nhận. Lô doc được
  // đọc trước, các trang được đồng bộ lần lượt sau — một `/xong` rơi đúng vào
  // khoảng giữa sẽ bị ghi đè bằng danh sách khối CŨ của trang đó. Tự lành ở
  // tick sau (updated_at của trang đã nhích) và không bao giờ xoá file, vì
  // grace là 30 ngày. Test này ghim đúng hai vế đó.
  it('/xong chen giữa lô và lượt đồng bộ → ref mới bị danh sách cũ ghi đè, nhưng tick sau khôi phục và file không chết', async () => {
    const fixture: Fixture = {
      workspaces: { leo: workspaceState(['p1']) },
      docs: { 'leo/page:p1': { updatedAt: ngayTruoc(1), thamChieu: [] } },
      files: [file('f1', ngayTruoc(2))],
      // `/xong` vừa ghi ref này trong khi lô doc (bytes CŨ, chưa có dubtrack)
      // đã nằm trong RAM của lượt quét.
      refs: [ref('f1', 'p1', 'leo', 't1')],
    }
    const f = fake(fixture)
    await runFileGc(f.db, f.chuyenDoi, NOW, TRAN)
    expect(f.refs).toEqual([])
    expect(f.files.map((x) => x.id)).toEqual(['f1'])

    // Tick sau: `/xong` đã đẩy updated_at của trang, khối dubtrack có mặt.
    fixture.docs!['leo/page:p1'] = { updatedAt: new Date(NOW.getTime() - 3600_000), thamChieu: [tc('f1', 'v', 'alloy')] }
    await runFileGc(f.db, f.chuyenDoi, NOW, TRAN)
    expect(f.refs.map((r) => r.fileId)).toEqual(['f1'])
  })

  it('audio upload tay (block audio, không phải dubtrack) vẫn được giữ sống', async () => {
    const f = fake({ workspaces: { leo: workspaceState(['p1']) }, docs: { 'leo/page:p1': { updatedAt: ngayTruoc(1), thamChieu: [tc('tay')] } }, files: [file('tay', ngayTruoc(40))] })
    const kq = await runFileGc(f.db, f.chuyenDoi, NOW, TRAN)
    expect(kq.fileDaXoa).toBe(0)
    expect(f.files[0].lastSeenAt).toEqual(NOW)
  })

  it('đồng bộ không ghi đè ref có sẵn: task_id của ref do /xong ghi được giữ', async () => {
    const f = fake({ workspaces: { leo: workspaceState(['p1']) }, docs: { 'leo/page:p1': { updatedAt: ngayTruoc(1), thamChieu: [tc('f1')] } }, files: [file('f1', NOW)], refs: [ref('f1', 'p1', 'leo', 't1')] })
    await runFileGc(f.db, f.chuyenDoi, NOW, TRAN)
    expect(f.refs).toEqual([{ fileId: 'f1', owner: 'leo', pageId: 'p1', nguon: 'xong', taskId: 't1' }])
  })

  it('file không còn ref tới trang SỐNG quá 30 ngày → xoá; trang trong thùng rác (còn trong workspace map) vẫn nuôi file', async () => {
    // p1 hard-deleted (not in workspace map), p2 in trash (still in map)
    const f = fake({ workspaces: { leo: workspaceState(['p2']) }, docs: {}, refs: [ref('f1', 'p1'), ref('f2', 'p2')], files: [file('f1', ngayTruoc(31)), file('f2', ngayTruoc(31))] })
    const kq = await runFileGc(f.db, f.chuyenDoi, NOW, TRAN)
    expect(kq).toMatchObject({ fileDaXoa: 1, byteDaXoa: 100 })
    expect(f.files.map((x) => x.id)).toEqual(['f2'])
    expect(f.files[0].lastSeenAt).toEqual(NOW)
  })

  it('khối dubtrack bị xoá khỏi trang → ref biến mất ở lượt quét; file chết sau grace, sống trong grace', async () => {
    const f = fake({ workspaces: { leo: workspaceState(['p1']) }, docs: { 'leo/page:p1': { updatedAt: ngayTruoc(1), thamChieu: [] } }, refs: [ref('f1', 'p1')], files: [file('f1', ngayTruoc(10))] })
    expect((await runFileGc(f.db, f.chuyenDoi, NOW, TRAN)).fileDaXoa).toBe(0)
    expect(f.refs).toEqual([])
    expect((await runFileGc(f.db, f.chuyenDoi, new Date(NOW.getTime() + 21 * 86_400_000), TRAN)).fileDaXoa).toBe(1)
  })

  it('ảnh không bao giờ bị xoá dù không ref và quá 30 ngày', async () => {
    const f = fake({ workspaces: { leo: workspaceState([]) }, docs: {}, files: [file('anh', ngayTruoc(400), 'image/png')] })
    expect((await runFileGc(f.db, f.chuyenDoi, NOW, TRAN)).fileDaXoa).toBe(0)
  })

  it('ref quét tới file của owner KHÁC vẫn bump (hạn chế đã biết)', async () => {
    const f = fake({ workspaces: { bob: workspaceState(['p9']) }, docs: {}, refs: [ref('f1', 'p9', 'bob')], files: [file('f1', ngayTruoc(31), 'audio/mp4', 'leo')] })
    expect((await runFileGc(f.db, f.chuyenDoi, NOW, TRAN)).fileDaXoa).toBe(0)
    expect(f.files[0].lastSeenAt).toEqual(NOW)
  })

  it('chưa có workspace của owner (liveDocNames null) → mọi ref của owner đó coi là sống', async () => {
    const f = fake({ workspaces: {}, docs: {}, refs: [ref('f1', 'p1')], files: [file('f1', ngayTruoc(31))] })
    expect((await runFileGc(f.db, f.chuyenDoi, NOW, TRAN)).fileDaXoa).toBe(0)
  })

  it('tổng > 80 % trần hệ thống → console.warn một dòng có số MB; dưới 80 % không warn', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const f = fake({ workspaces: {}, docs: {}, tongBytes: 900 * 1024 * 1024 })
    await runFileGc(f.db, f.chuyenDoi, NOW, { tepMbHeThong: 1024 })
    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn.mock.calls[0][0]).toContain('900')
    warn.mockClear()
    await runFileGc(fake({ workspaces: {}, docs: {}, tongBytes: 100 * 1024 * 1024 }).db, f.chuyenDoi, NOW, { tepMbHeThong: 1024 })
    expect(warn).not.toHaveBeenCalled()
    warn.mockRestore()
  })
})
