import { inspect } from 'node:util'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SO_NGUOI_TRONG_TIN, type Db, type ThongBaoCho } from './db.js'
import type { Telegram } from './telegram.js'
import { CUA_SO_THONG_BAO_MS, chayMotLuot, soanTin, startThongBaoJob } from './thongBaoJob.js'

const BASE = 'https://notes.example.com'
const tb = (over: Partial<ThongBaoCho> = {}): ThongBaoCho => ({
  docName: 'leo/page:p1', title: 'Khảo sát khách', owner: 'leo', chatId: '42', so: 1,
  nguoi: [{ ten: null, email: null }], mocMoiTho: '2026-09-14T10:00:00.123456Z', ...over,
})
function fakeDb(cho: ThongBaoCho[][]) {
  const daDat: [string, string][] = []
  let luot = 0
  const db = {
    async layThongBaoCho() { return cho[luot++] ?? [] },
    async datMocThongBao(docName: string, moc: string) { daDat.push([docName, moc]) },
  }
  return { db: db as unknown as Db, daDat }
}
const tgOk = (): Telegram & { tin: [string, string][] } => {
  const tin: [string, string][] = []
  return { tin, async guiTin(c, t) { tin.push([c, t]); return { ok: true } } }
}
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

describe('soanTin en', () => {
  it('tiêu đề rỗng, 1 phản hồi → "Form «Untitled page» has 1 new response"', () => {
    expect(soanTin(tb({ title: '' }), BASE, 'en').split('\n')[0]).toBe('Form «Untitled page» has 1 new response')
  })
  it('7 phản hồi, 5 người → số nhiều, Anonymous, "+2 more", dòng View', () => {
    const t = tb({ so: 7, nguoi: [
      { ten: 'An', email: 'an@x.vn' }, { ten: 'Bình', email: null }, { ten: null, email: 'c@x.vn' },
      { ten: null, email: null }, { ten: '  ', email: '' },
    ] })
    const dong = soanTin(t, BASE, 'en').split('\n')
    expect(dong[0]).toBe('Form «Khảo sát khách» has 7 new responses')
    expect(dong).toContain('– Anonymous')
    expect(dong).toContain('… +2 more')
    expect(dong.at(-1)).toBe(`View: ${BASE}/?page=p1&phanHoi=1`)
  })
})

describe('soanTin', () => {
  it('đếm + tiêu đề + tối đa 5 người + phần dư + link mở panel', () => {
    const t = tb({ so: 7, nguoi: [
      { ten: 'An', email: 'an@x.vn' }, { ten: 'Bình', email: null }, { ten: null, email: 'c@x.vn' },
      { ten: null, email: null }, { ten: '  ', email: '' },
    ] })
    expect(soanTin(t, BASE, 'vi')).toBe([
      'Form «Khảo sát khách» có 7 phản hồi mới',
      '– An (an@x.vn)', '– Bình', '– c@x.vn', '– Ẩn danh', '– Ẩn danh',
      '… +2 người khác',
      `Xem: ${BASE}/?page=p1&phanHoi=1`,
    ].join('\n'))
  })
  // `so === nguoi.length` là biên của dòng "+k người khác" — đổi `>` thành `>=` phải đỏ.
  it('so bằng đúng số người liệt kê → KHÔNG có dòng "+k người khác"', () => {
    const tin = soanTin(tb({ so: 2, nguoi: [{ ten: 'An', email: null }, { ten: 'Bình', email: null }] }), BASE, 'vi')
    expect(tin).not.toContain('người khác')
    expect(tin.split('\n')).toHaveLength(4)
  })
  // `soanTin` không được tin `nguoi` đã được db.ts cắt sẵn ở SO_NGUOI_TRONG_TIN —
  // một nguồn dữ liệu thứ hai (hoặc db bỏ `.slice`) là tin Telegram dài vô hạn.
  it('soanTin tự cắt nguoi ở SO_NGUOI_TRONG_TIN, phần dư gom vào "+k người khác"', () => {
    const nguoi = Array.from({ length: SO_NGUOI_TRONG_TIN + 3 }, (_, i) => ({ ten: `N${i}`, email: null }))
    const dong = soanTin(tb({ so: nguoi.length, nguoi }), BASE, 'vi').split('\n')
    expect(dong.filter((d) => d.startsWith('– '))).toHaveLength(SO_NGUOI_TRONG_TIN)
    expect(dong).toContain('… +3 người khác')
  })
  it('tiêu đề rỗng → "Trang không tên"; cắt 120 ký tự; không có câu trả lời nào trong tin', () => {
    expect(soanTin(tb({ title: '  ' }), BASE, 'vi')).toContain('Form «Trang không tên» có 1 phản hồi mới')
    expect(soanTin(tb({ title: 'x'.repeat(200) }), BASE, 'vi')).toContain(`«${'x'.repeat(120)}»`)
  })
  // Cắt bằng `.slice(0, 120)` đếm UTF-16 CODE UNIT, không phải
  // code point — emoji (surrogate pair, 2 unit/1 code point) đúng ngay ranh
  // giới cắt bị chặt đôi, để lại một lone surrogate. Chuỗi lone surrogate gửi
  // Telegram bị API trả 400 lặp lại mỗi lượt quét (mốc không nhích, dồn mãi).
  it('cắt tiêu đề theo CODE POINT: emoji ngay ranh giới 120 không bị chặt đôi thành lone surrogate', () => {
    const emoji = '😀' // 1 code point, 2 code unit (surrogate pair)
    const tieuDe = 'a'.repeat(119) + emoji + 'b'
    const tin = soanTin(tb({ title: tieuDe }), BASE, 'vi')
    const dongDau = tin.split('\n')[0]
    expect(dongDau).toBe(`Form «${'a'.repeat(119)}${emoji}» có 1 phản hồi mới`)
    // Không dùng `isWellFormed()` (lib es2024, tsconfig server chưa bật): regex
    // bắt surrogate cao không có thấp đi kèm và ngược lại.
    expect(dongDau).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/)
  })
})

describe('chayMotLuot', () => {
  // Ngôn ngữ đi từ NOTIONRAY_LANG qua deps tới soanTin: khoá cả hai chiều để một giá trị
  // cố định ở giữa đường không lọt.
  it.each([
    ['en', 'Form «Khảo sát khách» has 1 new response'],
    ['vi', 'Form «Khảo sát khách» có 1 phản hồi mới'],
  ] as const)('lang %s → tin gửi đi theo ngôn ngữ đó', async (lang, dauTin) => {
    const { db } = fakeDb([[tb()]])
    const tg = tgOk()
    await chayMotLuot({ db, telegram: tg, baseUrl: BASE, lang })
    expect(tg.tin.map(([, t]) => t.split('\n')[0])).toEqual([dauTin])
  })
  it('gửi một tin/form; ok → đặt mốc bằng mocMoiTho', async () => {
    const { db, daDat } = fakeDb([[tb(), tb({ docName: 'leo/page:p2', chatId: '7', mocMoiTho: '2026-09-14T11:00:00.000001Z' })]])
    const tg = tgOk()
    await chayMotLuot({ db, telegram: tg, baseUrl: BASE, lang: 'vi' })
    expect(tg.tin.map(([c]) => c)).toEqual(['42', '7'])
    expect(daDat).toEqual([['leo/page:p1', '2026-09-14T10:00:00.123456Z'], ['leo/page:p2', '2026-09-14T11:00:00.000001Z']])
  })
  it('gửi lỗi → KHÔNG đặt mốc, log MỘT dòng có docName + ma, không có tên/email; form khác vẫn gửi', async () => {
    const loi = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { db, daDat } = fakeDb([[tb({ nguoi: [{ ten: 'Tên Mật', email: 'mat@x.vn' }] }), tb({ docName: 'leo/page:p2' })]])
    let lan = 0
    const tg: Telegram = { async guiTin() { lan += 1; return lan === 1 ? { ok: false, ma: 'mang' } : { ok: true } } }
    await chayMotLuot({ db, telegram: tg, baseUrl: BASE, lang: 'vi' })
    expect(daDat).toEqual([['leo/page:p2', '2026-09-14T10:00:00.123456Z']])
    expect(loi).toHaveBeenCalledTimes(1)
    // `inspect` chứ không `JSON.stringify`: stringify bỏ `message`/`stack` của Error nên rò qua object lỗi lọt lưới.
    const dong = inspect(loi.mock.calls[0], { depth: 6 })
    expect(dong).toContain('leo/page:p1')
    expect(dong).toContain('mang')
    expect(dong).not.toContain('Tên Mật')
    expect(dong).not.toContain('mat@x.vn')
  })
  it('datMocThongBao ném → log, không giết lượt (form sau vẫn chạy)', async () => {
    const loi = vi.spyOn(console, 'error').mockImplementation(() => {})
    const db = {
      async layThongBaoCho() { return [tb(), tb({ docName: 'leo/page:p2' })] },
      async datMocThongBao(d: string) { if (d === 'leo/page:p1') throw new Error('DB blip') },
    } as unknown as Db
    const tg = tgOk()
    await chayMotLuot({ db, telegram: tg, baseUrl: BASE, lang: 'vi' })
    expect(tg.tin).toHaveLength(2)
    expect(loi).toHaveBeenCalledTimes(1)
  })
})

describe('startThongBaoJob', () => {
  it('tick mỗi cuaSoMs; lượt đang chạy thì bỏ tick chồng; stop() dừng hẳn', async () => {
    vi.useFakeTimers()
    let mo: (() => void) | null = null
    let goi = 0
    const db = {
      async layThongBaoCho() { goi += 1; await new Promise<void>((r) => { mo = r }); return [] },
      async datMocThongBao() {},
    } as unknown as Db
    const stop = startThongBaoJob({ db, telegram: tgOk(), baseUrl: BASE, lang: 'vi', cuaSoMs: 1000 })
    // Lượt đầu chạy NGAY lúc boot — sau restart không bắt phản hồi chờ thêm một cửa sổ.
    await vi.advanceTimersByTimeAsync(0)
    expect(goi).toBe(1)
    await vi.advanceTimersByTimeAsync(1000) // lượt boot chưa xong → bỏ tick
    expect(goi).toBe(1)
    ;(mo as unknown as () => void)()
    await vi.advanceTimersByTimeAsync(1000)
    expect(goi).toBe(2)
    ;(mo as unknown as () => void)()
    stop()
    await vi.advanceTimersByTimeAsync(5000)
    expect(goi).toBe(2)
  })
  it('mặc định 60 s', () => {
    expect(CUA_SO_THONG_BAO_MS).toBe(60_000)
  })
  it('layThongBaoCho ném → log, tick sau vẫn chạy', async () => {
    vi.useFakeTimers()
    const loi = vi.spyOn(console, 'error').mockImplementation(() => {})
    let goi = 0
    const db = { async layThongBaoCho() { goi += 1; throw new Error('DB down') } } as unknown as Db
    const stop = startThongBaoJob({ db, telegram: tgOk(), baseUrl: BASE, lang: 'vi', cuaSoMs: 100 })
    await vi.advanceTimersByTimeAsync(250)
    stop()
    // Lượt boot + hai tick 100 ms/200 ms.
    expect(goi).toBe(3)
    expect(loi).toHaveBeenCalledTimes(3)
  })
})
