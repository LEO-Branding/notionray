import { beforeAll, describe, expect, it, vi } from 'vitest'
import * as Y from 'yjs'
import { ensureDom } from './domGia.js'
import type { BoChuyenDoi, TrangMeta } from './agentApi.js'
import {
  DAI_TRICH_TOI_DA, SO_TRICH_TOI_DA, TRAN_CACHE_TEXT, TRAN_CACHE_BYTES, catTrich, taoBoTimToanVan, type TimToanVanDeps,
} from './timToanVan.js'

// Bundle nguồn (vitest compile TS), cùng cách với agentApi.test.ts.
let chuyenDoi: BoChuyenDoi
beforeAll(async () => {
  ensureDom()
  // @ts-expect-error — import chéo server → app; xem khối comment dài ở
  // `contract.test.ts` (nodenext ⇄ bundler, thêm đuôi `.js` là kéo cả cây
  // import của app vào chương trình server).
  const mod = await import('../../src/agent/chuyenDoiHeadless')
  chuyenDoi = mod as unknown as BoChuyenDoi
})

const meta = (id: string, title: string, order = 0): TrangMeta => ({
  id, title, order, createdAt: '2026-09-09T00:00:00.000Z',
})

/** Kho giả: doc theo tên + mốc updated_at đếm tăng (không dùng Date.now — hai
 *  lượt ghi cùng mili-giây làm cache hit giả). */
function taoKho() {
  const docs = new Map<string, Uint8Array>()
  const mocs = new Map<string, Date>()
  const documents = new Map<string, Y.Doc>()
  let dongHo = 0
  const ghi = (ten: string, md: string) => {
    docs.set(ten, chuyenDoi.suaNoiDungUpdate(null, chuyenDoi.markdownToBlocks(md), 'replace'))
    mocs.set(ten, new Date(++dongHo))
  }
  const decode = vi.fn((u: Uint8Array) => chuyenDoi.docTextTuUpdate(u))
  /** Mô phỏng `SELECT ... WHERE name = ANY($1)` — gộp, không phải một lời gọi
   *  mỗi trang. `vi.fn` để test đếm được số round-trip. */
  const fetchDocumentsUpdatedAt = vi.fn(async (names: string[]) => {
    const ra = new Map<string, Date>()
    for (const t of names) {
      const moc = mocs.get(t)
      if (moc !== undefined) ra.set(t, moc)
    }
    return ra
  })
  const deps: TimToanVanDeps = {
    db: {
      async fetchDocument(ten) { return docs.get(ten) ?? null },
      fetchDocumentsUpdatedAt,
    },
    collab: { documents },
    layChuyenDoi: () => ({ docTextTuUpdate: decode, normalizeForSearch: chuyenDoi.normalizeForSearch }),
  }
  return { deps, ghi, docs, mocs, documents, decode, fetchDocumentsUpdatedAt }
}

const ten = (id: string) => `alice/page:${id}`
const q = (s: string) => chuyenDoi.normalizeForSearch(s)

describe('catTrich — ≤ 160 ký tự quanh vị trí khớp, lùi về ranh giới từ', () => {
  it('block ngắn → trả nguyên block', () => {
    expect(catTrich('Bún bò Huế ngon', q('Bún bò Huế ngon'), 4, 2, chuyenDoi.normalizeForSearch)).toBe('Bún bò Huế ngon')
  })

  it('block dài → đoạn ≤ 160, chứa từ khớp, không bắt đầu/kết thúc giữa từ', () => {
    const tu = Array.from({ length: 60 }, (_, i) => `từ${i}`).join(' ') // ~300 ký tự
    const goc = `${tu} MỤC-TIÊU ${tu}`
    const chuan = q(goc)
    const vt = chuan.indexOf('muc-tieu')
    const ra = catTrich(goc, chuan, vt, 'muc-tieu'.length, chuyenDoi.normalizeForSearch)
    expect(ra.length).toBeLessThanOrEqual(DAI_TRICH_TOI_DA)
    expect(ra).toContain('MỤC-TIÊU')
    // Ranh giới từ: đầu và cuối đoạn là nguyên từ (không có ký tự chữ kề sát bên ngoài đoạn).
    const dau = goc.indexOf(ra)
    expect(dau).toBeGreaterThanOrEqual(0)
    expect(dau === 0 || goc[dau - 1] === ' ').toBe(true)
    const cuoi = dau + ra.length
    expect(cuoi === goc.length || goc[cuoi] === ' ').toBe(true)
  })

  it('vị trí khớp tính trên chuỗi ĐÃ bỏ dấu nhưng đoạn cắt lấy từ chuỗi gốc (có dấu)', () => {
    const goc = 'x '.repeat(100) + 'Đường Đầu Tư' + ' y'.repeat(100)
    const chuan = q(goc)
    const vt = chuan.indexOf('dau tu')
    const ra = catTrich(goc, chuan, vt, 'dau tu'.length, chuyenDoi.normalizeForSearch)
    expect(ra).toContain('Đầu Tư')
    expect(ra.length).toBeLessThanOrEqual(DAI_TRICH_TOI_DA)
  })

  // Ba ca trên đều đặt khớp ở GIỮA chuỗi nên `Math.max(0, dauKhop - nua)` chưa
  // bao giờ chạm biên. Bỏ clamp đó đi thì `dau` âm, và `String.slice` với chỉ
  // số âm đếm NGƯỢC từ cuối — đoạn trích thành RỖNG chứ không phải lệch vài ký
  // tự. Ca này là thứ duy nhất bắt được điều đó.
  it('khớp sát ĐẦU block dài → vẫn trả đoạn chứa khớp (không để chỉ số cắt âm)', () => {
    const tu = Array.from({ length: 60 }, (_, i) => `từ${i}`).join(' ') // ~300 ký tự
    const goc = `MỤC-TIÊU ${tu}`
    const chuan = q(goc)
    const ra = catTrich(goc, chuan, chuan.indexOf('muc-tieu'), 'muc-tieu'.length, chuyenDoi.normalizeForSearch)
    expect(ra).not.toBe('')
    expect(ra).toContain('MỤC-TIÊU')
    expect(ra.length).toBeLessThanOrEqual(DAI_TRICH_TOI_DA)
  })

  it('khớp sát CUỐI block dài → vẫn trả đoạn chứa khớp', () => {
    const tu = Array.from({ length: 60 }, (_, i) => `từ${i}`).join(' ')
    const goc = `${tu} MỤC-TIÊU`
    const chuan = q(goc)
    const ra = catTrich(goc, chuan, chuan.indexOf('muc-tieu'), 'muc-tieu'.length, chuyenDoi.normalizeForSearch)
    expect(ra).toContain('MỤC-TIÊU')
    expect(ra.length).toBeLessThanOrEqual(DAI_TRICH_TOI_DA)
  })

  it('vùng khớp tự nó ≥ 160 ký tự (query dài) → trả trọn phần khớp, bỏ trần', () => {
    const tu = Array.from({ length: 60 }, (_, i) => `từ${i}`).join(' ')
    const khopGoc = 'A'.repeat(180)
    const goc = `${tu} ${khopGoc} ${tu}`
    const chuan = q(goc)
    const khopChuan = q(khopGoc)
    const vt = chuan.indexOf(khopChuan)
    const ra = catTrich(goc, chuan, vt, khopChuan.length, chuyenDoi.normalizeForSearch)
    expect(ra).toContain(khopGoc)
    expect(ra.length).toBeGreaterThanOrEqual(180)
  })
})

describe('taoBoTimToanVan — khớp, trích, xếp hạng', () => {
  it('khớp bỏ dấu trong nội dung; trich ≤ 3 đoạn; khớp chỉ tiêu đề → trich []', async () => {
    const { deps, ghi } = taoKho()
    ghi(ten('a'), 'Kế hoạch đầu tư.\n\nĐầu tư vàng.\n\nĐầu tư đất.\n\nĐầu tư cổ phiếu.\n')
    ghi(ten('b'), 'Không liên quan.\n')
    const bo = taoBoTimToanVan(deps)
    const ra = await bo.tim('alice', [meta('a', 'Trang A'), meta('b', 'Đầu tư tổng quan', 1), meta('c', 'Trang C', 2)], q('dau tu'))
    expect(ra.map((r) => r.meta.id)).toEqual(['b', 'a'])
    const a = ra.find((r) => r.meta.id === 'a')!
    expect(a.khopTieuDe).toBe(false)
    expect(a.soBlockKhop).toBe(4)
    expect(a.trich).toHaveLength(SO_TRICH_TOI_DA)
    expect(a.trich[0]).toBe('Kế hoạch đầu tư.')
    const b = ra.find((r) => r.meta.id === 'b')!
    expect(b.khopTieuDe).toBe(true)
    expect(b.trich).toEqual([])
  })

  it('thứ tự: khớp tiêu đề trước → số block khớp giảm dần → order', async () => {
    const { deps, ghi } = taoKho()
    ghi(ten('it'), 'wiki\n')
    ghi(ten('nhieu'), 'wiki\n\nwiki\n\nwiki\n')
    ghi(ten('tieuDe2'), 'wiki\n')
    ghi(ten('tieuDe1'), 'wiki\n') // cùng số block với tieuDe2 để tie-break rơi về order
    const bo = taoBoTimToanVan(deps)
    const ra = await bo.tim('alice', [
      meta('it', 'x', 0), meta('nhieu', 'y', 1), meta('tieuDe2', 'Wiki B', 3), meta('tieuDe1', 'Wiki A', 2),
    ], q('wiki'))
    expect(ra.map((r) => r.meta.id)).toEqual(['tieuDe1', 'tieuDe2', 'nhieu', 'it'])
  })

  it('trang chưa có doc nội dung không ném, chỉ khớp theo tiêu đề', async () => {
    const { deps } = taoKho()
    const bo = taoBoTimToanVan(deps)
    const ra = await bo.tim('alice', [meta('moi', 'Trang mới')], q('trang'))
    expect(ra.map((r) => r.meta.id)).toEqual(['moi'])
  })

  it('doc hỏng → bỏ trang đó, console.warn, các trang khác vẫn ra', async () => {
    const { deps, ghi, docs } = taoKho()
    ghi(ten('ok'), 'chữ\n')
    ghi(ten('hong'), 'chữ\n')
    docs.set(ten('hong'), new Uint8Array([1, 2, 3]))
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const bo = taoBoTimToanVan(deps)
      const ra = await bo.tim('alice', [meta('ok', 'a'), meta('hong', 'b', 1)], q('chữ'))
      expect(ra.map((r) => r.meta.id)).toEqual(['ok'])
      expect(warn).toHaveBeenCalledTimes(1)
      expect(String(warn.mock.calls[0][0])).toContain('hong')
    } finally {
      warn.mockRestore()
    }
  })

  // Khớp TIÊU ĐỀ không cần đọc nội dung, nên doc hỏng không được phép nuốt nó:
  // nếu nuốt, `?noiDung=1` trả ÍT hơn `/search` thường cho cùng một truy vấn, và
  // agent ingest (chỉ gọi đường `noiDung=1`) kết luận "chưa có trang liên quan"
  // rồi POST một trang wiki TRÙNG.
  it('doc hỏng nhưng TIÊU ĐỀ khớp → vẫn trả trang, soBlockKhop 0, trich rỗng', async () => {
    const { deps, ghi, docs } = taoKho()
    ghi(ten('hong'), 'không liên quan\n')
    docs.set(ten('hong'), new Uint8Array([1, 2, 3]))
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const bo = taoBoTimToanVan(deps)
      const ra = await bo.tim('alice', [meta('hong', 'Kế Hoạch Đầu Tư')], q('kế hoạch'))
      expect(ra.map((r) => r.meta.id)).toEqual(['hong'])
      expect(ra[0].khopTieuDe).toBe(true)
      expect(ra[0].soBlockKhop).toBe(0)
      expect(ra[0].trich).toEqual([])
    } finally {
      warn.mockRestore()
    }
  })
})

describe('cache — đếm lượt decode (quyết định chủ dự án: không ghim ms)', () => {
  it('lần đầu decode mỗi trang có doc một lần; lần hai updated_at không đổi → 0 lượt', async () => {
    const { deps, ghi, decode, fetchDocumentsUpdatedAt } = taoKho()
    const trang = Array.from({ length: 20 }, (_, i) => meta(`p${i}`, `Trang ${i}`, i))
    for (const t of trang) ghi(ten(t.id), `nội dung ${t.id}\n`)
    const bo = taoBoTimToanVan(deps)
    await bo.tim('alice', trang, q('nội dung'))
    expect(decode).toHaveBeenCalledTimes(20)
    // Gộp: MỘT round-trip `fetchDocumentsUpdatedAt` cho cả 20 trang, không
    // phải 20 lời gọi tuần tự.
    expect(fetchDocumentsUpdatedAt).toHaveBeenCalledTimes(1)
    decode.mockClear()
    fetchDocumentsUpdatedAt.mockClear()
    await bo.tim('alice', trang, q('khác'))
    expect(decode).toHaveBeenCalledTimes(0)
    expect(fetchDocumentsUpdatedAt).toHaveBeenCalledTimes(1)
  })

  it('updated_at đổi ở MỘT trang → chỉ trang đó decode lại', async () => {
    const { deps, ghi, decode } = taoKho()
    const trang = [meta('a', 'A'), meta('b', 'B', 1)]
    ghi(ten('a'), 'cũ\n'); ghi(ten('b'), 'cũ\n')
    const bo = taoBoTimToanVan(deps)
    await bo.tim('alice', trang, q('cũ'))
    decode.mockClear()
    ghi(ten('b'), 'mới\n')
    const ra = await bo.tim('alice', trang, q('mới'))
    expect(decode).toHaveBeenCalledTimes(1)
    expect(ra.map((r) => r.meta.id)).toEqual(['b'])
  })

  it('doc đang mở trong collab.documents → decode MỖI lượt, đọc từ RAM chứ không từ db', async () => {
    const { deps, ghi, decode, documents } = taoKho()
    ghi(ten('a'), 'bản trong db\n')
    const doc = new Y.Doc()
    Y.applyUpdate(doc, chuyenDoi.suaNoiDungUpdate(null, chuyenDoi.markdownToBlocks('bản trong ram\n'), 'replace'))
    documents.set(ten('a'), doc)
    const bo = taoBoTimToanVan(deps)
    const ra1 = await bo.tim('alice', [meta('a', 'A')], q('ram'))
    expect(ra1).toHaveLength(1)
    expect(await bo.tim('alice', [meta('a', 'A')], q('trong db'))).toHaveLength(0)
    expect(decode).toHaveBeenCalledTimes(2)
  })

  // `canTra` loại trang đang trong `collab.documents` khỏi truy vấn gộp, rồi
  // vòng lặp mới đọc từng trang — giữa hai mốc đó là nhiều lượt `await` (một
  // round-trip Postgres MỖI trang, kho 813 trang thì lượt quét kéo dài nhiều
  // giây). Người dùng đóng tab trong khoảng đó là chuyện thường, và Hocuspocus
  // gỡ doc khỏi RAM. Khi ấy cả nhánh RAM lẫn `moc` đều trượt.
  it('trang bị gỡ khỏi RAM giữa lượt quét → đọc lại từ db, KHÔNG coi là trang rỗng', async () => {
    const { deps, ghi, documents, fetchDocumentsUpdatedAt } = taoKho()
    ghi(ten('a'), 'đầu tư dài hạn\n')
    const doc = new Y.Doc()
    Y.applyUpdate(doc, chuyenDoi.suaNoiDungUpdate(null, chuyenDoi.markdownToBlocks('đầu tư dài hạn\n'), 'replace'))
    documents.set(ten('a'), doc)
    // Gỡ đúng vào khe giữa `canTra` và vòng lặp.
    fetchDocumentsUpdatedAt.mockImplementationOnce(async () => {
      documents.delete(ten('a'))
      return new Map<string, Date>()
    })
    const bo = taoBoTimToanVan(deps)
    const ra = await bo.tim('alice', [meta('a', 'Không liên quan')], q('đầu tư'))
    expect(ra).toHaveLength(1)
    expect(ra[0].soBlockKhop).toBe(1)
  })

  it('LRU: vượt trần xoá entry lâu nhất KHÔNG DÙNG (không phải entry cũ nhất)', async () => {
    const { deps, ghi, decode } = taoKho()
    for (const id of ['a', 'b', 'c']) ghi(ten(id), `chữ ${id}\n`)
    const bo = taoBoTimToanVan(deps, 2)
    await bo.tim('alice', [meta('a', 'A'), meta('b', 'B', 1)], q('chữ')) // cache: a, b
    await bo.tim('alice', [meta('a', 'A')], q('chữ'))                     // a vừa dùng → b là LRU
    await bo.tim('alice', [meta('c', 'C', 2)], q('chữ'))                  // thêm c → đẩy b
    expect(bo.kichThuocCache()).toBe(2)
    decode.mockClear()
    await bo.tim('alice', [meta('a', 'A')], q('chữ'))
    expect(decode).toHaveBeenCalledTimes(0)
    await bo.tim('alice', [meta('b', 'B', 1)], q('chữ'))
    expect(decode).toHaveBeenCalledTimes(1)
  })

  // `fetchDocumentsUpdatedAt` (gộp) và `fetchDocument` (từng trang) là HAI
  // round-trip Postgres tách rời, nên một trang bị xoá xen giữa hai lượt có
  // `moc` mà không còn blob. Bỏ nhánh `update === null` thì `decode(null)` ném,
  // bị try/catch nuốt thành `null`, và trang biến mất khỏi kết quả DÙ TIÊU ĐỀ
  // KHỚP — mất kết quả im lặng, không phải chỉ mất đoạn trích.
  it('document biến mất giữa hai round-trip (còn moc, hết blob) → trang RỖNG, KHÔNG phải doc hỏng', async () => {
    const { deps, ghi, docs } = taoKho()
    ghi(ten('a'), 'nội dung\n')
    docs.delete(ten('a'))
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const bo = taoBoTimToanVan(deps)
      const ra = await bo.tim('alice', [meta('a', 'Kế Hoạch')], q('kế hoạch'))
      expect(ra.map((r) => r.meta.id)).toEqual(['a'])
      expect(ra[0].trich).toEqual([])
      // Chốt phân biệt: blob vắng là trang RỖNG, phải đi đường `{goc:[],chuan:[]}`.
      // Bỏ nhánh `update === null` thì `decode(null)` ném, bị catch nuốt thành
      // "doc hỏng" và warn. Không có assert này thì hai đường cho cùng kết quả
      // (vì nhánh doc hỏng nay cũng giữ trang khớp tiêu đề) → test xanh rỗng ruột.
      expect(warn).not.toHaveBeenCalled()
    } finally {
      warn.mockRestore()
    }
  })

  // `tim()` quét TUẦN TỰ toàn kho theo cùng thứ tự mỗi lượt, nên LRU nghiêm ngặt
  // với trần nhỏ hơn kho cho tỉ lệ trúng đúng bằng 0 — không phải "thấp", và
  // vách rơi ĐỘT NGỘT khi vượt trần đúng một trang. Số đo trên production:
  // 388 trang sống, 824 blob trong bảng `documents`. Ghim theo 824 (cận trên
  // rộng hơn) để trần luôn còn biên kể cả khi trang xoá mềm được khôi phục.
  it('trần còn biên trên cận trên đo được của kho production', () => {
    expect(TRAN_CACHE_TEXT).toBeGreaterThan(824)
  })

  // Doc hỏng không được cache là hỏng → mỗi lượt tìm decode lại (ném) và warn
  // lại — một doc rác làm log đầy theo số lượt tìm.
  it('doc hỏng được cache theo moc: lượt sau KHÔNG decode lại, KHÔNG warn lại; moc đổi → thử lại', async () => {
    const { deps, ghi, docs, decode } = taoKho()
    ghi(ten('hong'), 'chữ\n')
    docs.set(ten('hong'), new Uint8Array([1, 2, 3]))
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const bo = taoBoTimToanVan(deps)
      const trang = [meta('hong', 'Tiêu đề khớp')]
      await bo.tim('alice', trang, q('tiêu đề'))
      await bo.tim('alice', trang, q('tiêu đề'))
      expect(decode).toHaveBeenCalledTimes(1)
      expect(warn).toHaveBeenCalledTimes(1)
      // Vẫn trả trang khớp tiêu đề từ cache-hỏng (không "mất trang" ở lượt hai).
      expect((await bo.tim('alice', trang, q('tiêu đề'))).map((r) => r.meta.id)).toEqual(['hong'])
      // Doc được sửa (moc mới) → decode lại; nội dung tốt → hết hỏng.
      ghi(ten('hong'), 'chữ mới\n')
      const ra = await bo.tim('alice', trang, q('chữ mới'))
      expect(decode).toHaveBeenCalledTimes(2)
      expect(ra[0]?.trich).toEqual(['chữ mới'])
    } finally {
      warn.mockRestore()
    }
  })

  // Trần theo SỐ TRANG không chặn RAM: 2000 trang × vài trăm KB text vẫn qua.
  // Trần byte đi kèm, đuổi LRU cho tới khi tổng byte ≤ trần.
  it('trần byte: vượt tổng byte thì đuổi LRU dù số entry còn dưới trần trang', async () => {
    const { deps, ghi, decode } = taoKho()
    const dai = 'x'.repeat(2000)
    for (const id of ['a', 'b', 'c']) ghi(ten(id), `chữ ${id} ${dai}\n`)
    const motTrang = taoBoTimToanVan(deps)
    await motTrang.tim('alice', [meta('a', 'A')], q('chữ'))
    const byteMotTrang = motTrang.byteCache()
    expect(byteMotTrang).toBeGreaterThan(2000)
    // Trần trang rộng (10) nhưng byte chỉ đủ hai trang.
    const bo = taoBoTimToanVan(deps, 10, byteMotTrang * 2)
    const trang = [meta('a', 'A'), meta('b', 'B', 1), meta('c', 'C', 2)]
    await bo.tim('alice', trang, q('chữ'))
    expect(bo.kichThuocCache()).toBe(2)
    expect(bo.byteCache()).toBeLessThanOrEqual(byteMotTrang * 2)
    decode.mockClear()
    // `a` là LRU (quét theo thứ tự a,b,c) nên bị đuổi; b, c còn.
    await bo.tim('alice', [meta('c', 'C', 2)], q('chữ'))
    expect(decode).toHaveBeenCalledTimes(0)
    await bo.tim('alice', [meta('a', 'A')], q('chữ'))
    expect(decode).toHaveBeenCalledTimes(1)
    // Entry bị đuổi phải trừ byte — tổng không phồng lên theo lịch sử.
    expect(bo.byteCache()).toBeLessThanOrEqual(byteMotTrang * 2)
  })
  it('TRAN_CACHE_BYTES cỡ vài chục MiB — đủ cho kho 2000 trang, không đủ nuốt RAM VPS 2 GB', () => {
    expect(TRAN_CACHE_BYTES).toBeGreaterThanOrEqual(16 * 1024 * 1024)
    expect(TRAN_CACHE_BYTES).toBeLessThanOrEqual(256 * 1024 * 1024)
  })

  it('quét lại toàn kho khi trần ≥ số trang → KHÔNG decode lại lượt nào', async () => {
    const { deps, ghi, decode } = taoKho()
    const ids = Array.from({ length: 8 }, (_, i) => `p${i}`)
    for (const id of ids) ghi(ten(id), 'chữ chung\n')
    const trang = ids.map((id, i) => meta(id, `T${i}`, i))
    const bo = taoBoTimToanVan(deps, ids.length)
    await bo.tim('alice', trang, q('chữ chung'))
    expect(decode).toHaveBeenCalledTimes(ids.length)
    decode.mockClear()
    // Trần NHỎ hơn kho một bậc thôi là con số này nhảy về `ids.length`.
    await bo.tim('alice', trang, q('chữ chung'))
    expect(decode).toHaveBeenCalledTimes(0)
  })
})
