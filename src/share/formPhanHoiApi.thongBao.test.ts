import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
// `readSyncSettings` chỉ nhận bản ghi có `deviceId` — ghi thẳng localStorage
// bằng `{ apiKey }` trần là bị coi như chưa có khoá. Đi qua API của store
// (cùng khuôn `formPhanHoiApi.test.ts:15`).
import { clearApiKey, updateSyncSettings } from '../sync/syncStore'
import { PublicLinkError } from './publicLinksApi'
import { danhDauDaXem, layChuaXem } from './formPhanHoiApi'
import { docCauHinhTelegram, guiTinThuTelegram, LoiTinThu, luuChatIdTelegram, xoaCacheCauHinhTelegram } from './telegramApi'

const json = (body: unknown, status = 200) => new Response(status === 204 ? null : JSON.stringify(body), { status })
beforeEach(() => { updateSyncSettings({ apiKey: 'nk:leo:abc' }); xoaCacheCauHinhTelegram() })
afterEach(() => { vi.restoreAllMocks(); clearApiKey() })

describe('formPhanHoiApi — thông báo', () => {
  it('layChuaXem: GET /api/form/chua-xem, giữ số nguyên > 0, bỏ giá trị lạ; dữ liệu không phải object → ném', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockResolvedValue(json({ p1: 2, p2: 0, p3: 'x', p4: 1.5 }))
    expect(await layChuaXem()).toEqual({ p1: 2 })
    expect(f.mock.calls[0]?.[0]).toBe('/api/form/chua-xem')
    f.mockResolvedValue(json([1]))
    await expect(layChuaXem()).rejects.toThrow()
  })
  it('danhDauDaXem: PATCH /api/form/:id/da-xem, 204 không ném', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(null, 204))
    await danhDauDaXem('p 1')
    expect(f.mock.calls[0]?.[0]).toBe('/api/form/p%201/da-xem')
    const init = f.mock.calls[0]?.[1] as RequestInit | undefined
    expect(init?.method).toBe('PATCH')
  })
  it('docCauHinhTelegram: hình dạng lỏng → chuẩn hoá; luuChatIdTelegram PUT body {chatId}', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockResolvedValue(json({ chatId: '42', botSanSang: true }))
    expect(await docCauHinhTelegram()).toEqual({ chatId: '42', botSanSang: true })
    xoaCacheCauHinhTelegram()
    f.mockResolvedValue(json({}))
    expect(await docCauHinhTelegram()).toEqual({ chatId: null, botSanSang: false })
    f.mockResolvedValue(json(null, 204))
    await luuChatIdTelegram(null)
    const init = f.mock.calls[2]?.[1] as RequestInit | undefined
    expect(init?.method).toBe('PUT')
    expect(init?.body).toBe(JSON.stringify({ chatId: null }))
  })
  // Panel Form remount mỗi lần mở → không cache thì GET cấu hình mỗi lần.
  // Cache theo KHOÁ API (đổi chủ/đổi khoá là cấu hình khác); PUT thành công
  // cập nhật cache tại chỗ; lỗi nạp không được cache (mở lại phải thử lại).
  it('docCauHinhTelegram: cache theo khoá — gọi hai lần một fetch; đổi khoá fetch lại; lỗi không cache; PUT cập nhật chatId trong cache', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => json({ chatId: '42', botSanSang: true }))
    const [a, b] = await Promise.all([docCauHinhTelegram(), docCauHinhTelegram()])
    expect(a).toEqual(b)
    expect(f).toHaveBeenCalledTimes(1)
    await docCauHinhTelegram()
    expect(f).toHaveBeenCalledTimes(1)
    updateSyncSettings({ apiKey: 'nk:khac:xyz' })
    await docCauHinhTelegram()
    expect(f).toHaveBeenCalledTimes(2)
    f.mockImplementationOnce(async () => json(null, 204))
    await luuChatIdTelegram('77')
    expect(await docCauHinhTelegram()).toEqual({ chatId: '77', botSanSang: true })
    expect(f).toHaveBeenCalledTimes(3)
    xoaCacheCauHinhTelegram()
    f.mockImplementationOnce(async () => json({ error: 'unavailable' }, 503))
    await expect(docCauHinhTelegram()).rejects.toThrow()
    f.mockImplementationOnce(async () => json({ chatId: null, botSanSang: false }))
    expect(await docCauHinhTelegram()).toEqual({ chatId: null, botSanSang: false })
  })
  it('guiTinThuTelegram: 200 ok; 503/400/502 → LoiTinThu với ma từ body.error; lỗi khác → ma khac', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockResolvedValue(json({ ok: true }))
    await expect(guiTinThuTelegram()).resolves.toBeUndefined()
    for (const [status, ma] of [[503, 'bot-chua-cau-hinh'], [400, 'chua-co-chat-id'], [502, 'telegram']] as const) {
      f.mockResolvedValue(json({ error: ma }, status))
      const err = await guiTinThuTelegram().catch((e: unknown) => e)
      expect(err).toBeInstanceOf(LoiTinThu)
      expect((err as LoiTinThu).ma).toBe(ma)
    }
    // 503 `unavailable` (server bận/DB rớt) có mã riêng — khác hẳn
    // "bot chưa cấu hình" cùng mã HTTP; mã lạ mới rơi về `khac`.
    f.mockResolvedValue(json({ error: 'unavailable' }, 503))
    expect(((await guiTinThuTelegram().catch((e: unknown) => e)) as LoiTinThu).ma).toBe('unavailable')
    f.mockResolvedValue(json({ error: 'ma-la' }, 500))
    expect(((await guiTinThuTelegram().catch((e: unknown) => e)) as LoiTinThu).ma).toBe('khac')
    f.mockResolvedValue(json({}, 401))
    const e401 = await guiTinThuTelegram().catch((e: unknown) => e)
    expect(e401).toBeInstanceOf(PublicLinkError)
  })
  // `goiChiaSe` gọi `fetch` trần nên lỗi mạng là TypeError thô, UI
  // hiện thông điệp chung của nó ("Failed to fetch"). Bọc thành LoiTinThu(khac)
  // để UI dùng câu tiếng Việt.
  it('guiTinThuTelegram: fetch ném (mất mạng) → LoiTinThu ma khac, giữ lỗi gốc ở cause', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'))
    const err = await guiTinThuTelegram().catch((e: unknown) => e)
    expect(err).toBeInstanceOf(LoiTinThu)
    expect((err as LoiTinThu).ma).toBe('khac')
    expect((err as LoiTinThu).cause).toBeInstanceOf(TypeError)
  })
  // Entry sai dạng bị lọc im lặng — một server trả sai hình mãi mà
  // không ai biết. Warn MỘT lần cho cả phiên (không spam mỗi 60 s).
  it('layChuaXem: có entry bị lọc → console.warn đúng một lần dù gọi nhiều lượt; dữ liệu sạch không warn', async () => {
    vi.resetModules()
    const { layChuaXem: lay } = await import('./formPhanHoiApi')
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    // `mockImplementation` chứ không `mockResolvedValue`: một `Response` chỉ đọc body được một lần.
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => json({ p1: 2 }))
    await lay()
    expect(warn).not.toHaveBeenCalled()
    f.mockImplementation(async () => json({ p1: 2, p3: 'x' }))
    await lay()
    await lay()
    expect(warn).toHaveBeenCalledTimes(1)
    expect(String(warn.mock.calls[0]?.[0])).toContain('[chua-xem]')
    expect(warn.mock.calls[0]?.[1]).toEqual({ soBiLoc: 1 })
  })
  it('guiTinThuTelegram: chưa có khoá (status null) → ném lại đúng PublicLinkError, không bọc LoiTinThu', async () => {
    const f = vi.spyOn(globalThis, 'fetch')
    clearApiKey()
    const err = await guiTinThuTelegram().catch((e: unknown) => e)
    expect(err).toBeInstanceOf(PublicLinkError)
    expect(err).not.toBeInstanceOf(LoiTinThu)
    expect((err as PublicLinkError).status).toBeNull()
    // goiChiaSe ném NGAY khi thấy thiếu khoá — chưa từng gọi fetch.
    expect(f).not.toHaveBeenCalled()
  })
})
