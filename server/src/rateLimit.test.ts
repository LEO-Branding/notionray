import { Hono } from 'hono'
import { describe, expect, it } from 'vitest'
import { ipTuXff, taoRateLimit } from './rateLimit.js'

describe('ipTuXff', () => {
  it('không có header → một xô chung "unknown" (gọi thẳng loopback: test, curl trên VPS)', () => {
    expect(ipTuXff(undefined)).toBe('unknown')
  })
  it('header rỗng/toàn dấu phẩy → unknown, không ra chuỗi rỗng', () => {
    expect(ipTuXff('')).toBe('unknown')
    expect(ipTuXff(' , , ')).toBe('unknown')
  })
  it('một IP → chính nó', () => {
    expect(ipTuXff('203.0.113.9')).toBe('203.0.113.9')
  })
  it('lấy phần tử CUỐI, không phải đầu — phần đầu là thứ khách tự bịa', () => {
    // Caddy NỐI IP nó thấy vào cuối header khách gửi lên. Lấy phần tử đầu là để
    // khách tự chọn xô của mình, tức rate limit thành trang trí.
    expect(ipTuXff('192.0.2.99, 203.0.113.9')).toBe('203.0.113.9')
  })
})

/** App tí hon chỉ để chạy middleware. */
function appVoi(mw: ReturnType<typeof taoRateLimit>) {
  const app = new Hono()
  app.use('/x', mw)
  app.get('/x', (c) => c.text('ok'))
  return app
}

const xff = (ip: string) => ({ headers: { 'X-Forwarded-For': ip } })

describe('taoRateLimit', () => {
  it('trong trần thì cho qua, vượt trần thì 429 kèm Retry-After', async () => {
    const app = appVoi(taoRateLimit({ soRequest: 3, cuaSoMs: 60_000, now: () => 1_000_000 }))
    for (let i = 0; i < 3; i += 1) {
      expect((await app.request('/x', xff('203.0.113.9'))).status).toBe(200)
    }
    const res = await app.request('/x', xff('203.0.113.9'))
    expect(res.status).toBe(429)
    expect(res.headers.get('Retry-After')).toBe('60')
    // no-store: cache dùng chung (CDN, proxy) lưu response 429 sẽ làm khách
    // khác — chưa hề vượt trần — thấy 429 oan.
    expect(res.headers.get('Cache-Control')).toBe('no-store')
  })

  it('hai IP khác nhau đếm riêng', async () => {
    const app = appVoi(taoRateLimit({ soRequest: 1, cuaSoMs: 60_000, now: () => 1_000_000 }))
    expect((await app.request('/x', xff('203.0.113.9'))).status).toBe(200)
    expect((await app.request('/x', xff('198.51.100.4'))).status).toBe(200)
    expect((await app.request('/x', xff('203.0.113.9'))).status).toBe(429)
  })

  it('XFF bịa khác nhau ở ĐẦU nhưng cùng IP thật ở cuối → CÙNG một xô', async () => {
    // Ca có giá trị nhất: nếu hiện thực lấy phần tử đầu, mỗi request là một xô
    // mới và không request nào bị chặn.
    const app = appVoi(taoRateLimit({ soRequest: 1, cuaSoMs: 60_000, now: () => 1_000_000 }))
    expect((await app.request('/x', xff('192.0.2.1, 203.0.113.9'))).status).toBe(200)
    expect((await app.request('/x', xff('192.0.2.2, 203.0.113.9'))).status).toBe(429)
  })

  it('qua cửa sổ thì mở lại', async () => {
    let t = 1_000_000
    const app = appVoi(taoRateLimit({ soRequest: 1, cuaSoMs: 60_000, now: () => t }))
    expect((await app.request('/x', xff('203.0.113.9'))).status).toBe(200)
    expect((await app.request('/x', xff('203.0.113.9'))).status).toBe(429)
    t += 60_000
    expect((await app.request('/x', xff('203.0.113.9'))).status).toBe(200)
  })

  it('duongJson khớp path → 429 trả JSON { error: "qua-tai" } thay vì text', async () => {
    const app = appVoi(taoRateLimit({ soRequest: 1, cuaSoMs: 60_000, now: () => 1_000_000, duongJson: () => true }))
    expect((await app.request('/x', xff('203.0.113.9'))).status).toBe(200)
    const res = await app.request('/x', xff('203.0.113.9'))
    expect(res.status).toBe(429)
    expect(res.headers.get('Content-Type')).toContain('application/json')
    expect(await res.json()).toEqual({ error: 'qua-tai' })
    expect(res.headers.get('Cache-Control')).toBe('no-store')
  })

  it('IP đã hết hạn được dọn khỏi bộ nhớ (không rò theo số IP từng thấy)', async () => {
    let t = 1_000_000
    const mw = taoRateLimit({ soRequest: 5, cuaSoMs: 60_000, now: () => t })
    const app = appVoi(mw)
    for (let i = 0; i < 50; i += 1) await app.request('/x', xff(`203.0.113.${i}`))
    expect(mw.soIpDangGiuChoTest()).toBe(50)
    // Sang cửa sổ sau, lượt dọn cơ hội chạy đúng một lần rồi mới xử lý request.
    t += 60_000
    await app.request('/x', xff('198.51.100.4'))
    expect(mw.soIpDangGiuChoTest()).toBe(1)
  })
})

describe('xô "unknown" — quyết định đã chốt, khoá lại kẻo bị "sửa"', () => {
  it('request không có X-Forwarded-For bị ĐẾM, gom chung một xô', async () => {
    // Quyết định có chủ đích, không phải bỏ sót: cho qua không đếm sẽ mở một
    // đường vòng cho đúng ca ta muốn chặn — bất kỳ ai gọi thẳng được vào tiến
    // trình. Sau proxy mọi request THẬT đều qua Caddy có đặt header nên xô
    // 'unknown' gần như luôn rỗng.
    const mw = taoRateLimit({ soRequest: 2, cuaSoMs: 60_000, now: () => 0 })
    const app = new Hono()
    app.use('*', mw)
    app.get('/x', (c) => c.text('ok'))

    expect((await app.request('/x')).status).toBe(200)
    expect((await app.request('/x')).status).toBe(200)
    expect((await app.request('/x')).status).toBe(429)
    // Một xô duy nhất cho mọi request thiếu header — không phải mỗi request một xô.
    expect(mw.soIpDangGiuChoTest()).toBe(1)
  })
})
