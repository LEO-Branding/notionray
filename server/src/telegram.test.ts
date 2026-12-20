import { inspect } from 'node:util'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { taoTelegram } from './telegram.js'

// Ghép chuỗi để sensor secret-scan không flag fixture.
const TOKEN = ['1234567890', 'AAHtokenGIAdeTEST'].join(':')
const okJson = () => new Response(JSON.stringify({ ok: true, result: {} }), { status: 200 })

afterEach(() => vi.restoreAllMocks())

describe('taoTelegram', () => {
  it('POST sendMessage JSON: chat_id, text, không parse_mode, tắt preview; 2xx ok:true → {ok:true}', async () => {
    const fetchFn = vi.fn(async () => okJson())
    const tg = taoTelegram(TOKEN, fetchFn as unknown as typeof fetch)
    expect(await tg.guiTin('42', 'xin chào')).toEqual({ ok: true })
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe(`https://api.telegram.org/bot${TOKEN}/sendMessage`)
    expect(init.method).toBe('POST')
    // Telegram parse body theo header — thiếu `content-type: application/json` là 400 "Bad Request: message text is empty".
    expect(new Headers(init.headers).get('content-type')).toBe('application/json')
    expect(JSON.parse(init.body as string)).toEqual({ chat_id: '42', text: 'xin chào', disable_web_page_preview: true })
    expect(init.signal).toBeInstanceOf(AbortSignal)
  })
  it('HTTP 400 hoặc ok:false → ma telegram; log không có text/chat_id', async () => {
    const loi = vi.spyOn(console, 'error').mockImplementation(() => {})
    const tg = taoTelegram(TOKEN, (async () => new Response(JSON.stringify({ ok: false, description: 'chat not found' }), { status: 400 })) as typeof fetch)
    expect(await tg.guiTin('42', 'bí mật')).toEqual({ ok: false, ma: 'telegram' })
    const tg2 = taoTelegram(TOKEN, (async () => new Response(JSON.stringify({ ok: false }), { status: 200 })) as typeof fetch)
    expect(await tg2.guiTin('42', 'bí mật')).toEqual({ ok: false, ma: 'telegram' })
    // `inspect` chứ không `JSON.stringify`: stringify bỏ qua `message`/`stack` của Error nên rò qua object lỗi lọt lưới.
    const daLog = inspect(loi.mock.calls, { depth: 6 })
    expect(daLog).not.toContain('bí mật')
    expect(daLog).not.toContain('42')
    expect(daLog).toContain('telegram')
    // Log HTTP 400 phải mang lý do, không chỉ `status` —
    // `description` nằm trong BODY JSON Telegram trả (KHÔNG phải `err.message`
    // của undici chứa URL/token — bẫy đó là nhánh `catch` mạng ở test dưới).
    expect(daLog).toContain('chat not found')
    expect(daLog).not.toContain(TOKEN)
  })
  it('fetch ném (mạng/timeout) → ma mang; TOKEN KHÔNG lọt vào log dù message lỗi chứa URL', async () => {
    const loi = vi.spyOn(console, 'error').mockImplementation(() => {})
    const fetchFn = (async (url: string) => { throw new TypeError(`fetch failed: ${url}`) }) as unknown as typeof fetch
    expect(await taoTelegram(TOKEN, fetchFn).guiTin('42', 'x')).toEqual({ ok: false, ma: 'mang' })
    expect(inspect(loi.mock.calls, { depth: 6 })).not.toContain(TOKEN)
  })
  it('JSON hỏng dù 200 → ma telegram', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const tg = taoTelegram(TOKEN, (async () => new Response('<html>', { status: 200 })) as typeof fetch)
    expect(await tg.guiTin('42', 'x')).toEqual({ ok: false, ma: 'telegram' })
  })
  it('timeoutMs đi vào AbortSignal.timeout', async () => {
    const spy = vi.spyOn(AbortSignal, 'timeout')
    await taoTelegram(TOKEN, (async () => okJson()) as typeof fetch, 1234).guiTin('1', 'x')
    expect(spy).toHaveBeenCalledWith(1234)
  })
  // `AbortSignal.timeout` nằm NGOÀI `try` — nếu nằm trong, một `timeoutMs` hỏng
  // (env sai) bị nuốt thành `ma: 'mang'` mỗi lượt gửi, log nói "mạng" trong khi
  // lỗi là cấu hình. Nên factory từ chối ngay lúc dựng, và một signal ném lúc
  // gọi cũng KHÔNG được đội lốt lỗi mạng.
  it('timeoutMs không hợp lệ → taoTelegram ném RangeError ngay, không phải ma mang lúc gửi', () => {
    for (const xau of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => taoTelegram(TOKEN, (async () => okJson()) as typeof fetch, xau), String(xau)).toThrow(RangeError)
    }
  })
  it('AbortSignal.timeout ném lúc gửi → lỗi nổi lên nguyên vẹn, không thành { ok:false, ma:mang }', async () => {
    vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => { throw new TypeError('cấu hình hỏng') })
    const fetchFn = vi.fn(async () => okJson())
    await expect(taoTelegram(TOKEN, fetchFn as unknown as typeof fetch).guiTin('1', 'x')).rejects.toThrow('cấu hình hỏng')
    expect(fetchFn).not.toHaveBeenCalled()
  })
})
