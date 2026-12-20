import { describe, expect, it, vi } from 'vitest'
import { dangNhapThietBi, type PhuThuocThietBi } from './dangNhapThietBi'

const GOC = 'https://notes.example.com'
const DEVICE = 'b'.repeat(64)
const KEY = 'nk:u:' + 'a'.repeat(64)
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
const batDau = (over: object = {}) => json({ deviceCode: DEVICE, userCode: 'ABCD-2345', hetHanSauMs: 600_000, ...over })

type Poll = Response | Error
function tao(polls: Poll[], opts: { start?: () => Response | Promise<Response>; nen?: 'android' | 'ios' } = {}) {
  const goi: { url: string; body: unknown }[] = []
  let ixPoll = 0
  const fetchFake = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    goi.push({ url, body: init?.body ? JSON.parse(String(init.body)) : undefined })
    if (url.endsWith('/api/device/start')) return opts.start ? opts.start() : batDau()
    if (url.endsWith('/api/device/poll')) {
      const p = polls[Math.min(ixPoll++, polls.length - 1)]
      if (p instanceof Error) throw p
      return p.clone()
    }
    throw new Error('url la ' + url)
  })
  let nghe: ((d: string | null) => void) | null = null
  const goGo = vi.fn()
  const cau = {
    moTrinhDuyet: vi.fn(async (_url: string) => {}),
    dongTrinhDuyet: vi.fn(async () => {}),
    ngheQuayLai: vi.fn((fn: (d: string | null) => void) => { nghe = fn; return goGo }),
  }
  let t = 0
  const cho = vi.fn(async (ms: number) => { t += ms })
  const ac = new AbortController()
  const baoMa = vi.fn()
  const p: PhuThuocThietBi = {
    goc: GOC, nen: opts.nen ?? 'android', fetch: fetchFake as unknown as typeof fetch, cau,
    cho, now: () => t, baoMa, huy: ac.signal,
  }
  return { p, goi, cau, goGo, baoMa, ac, cho, fetchFake, nghe: (d: string | null) => nghe!(d), tien: (ms: number) => { t += ms }, soPoll: () => goi.filter((g) => g.url.endsWith('/poll')).length }
}
const sanSang = () => json({ trangThai: 'san_sang', key: KEY, label: 'MCP NotionRay-Android 2026-12-20' })
const cho = () => json({ trangThai: 'cho' })

describe('dangNhapThietBi', () => {
  it('bắt đầu, mở trình duyệt, poll tới khi nhận key', async () => {
    const h = tao([cho(), sanSang()])
    const kq = await dangNhapThietBi(h.p)
    expect(kq).toEqual({ kieu: 'xong', key: KEY, label: 'MCP NotionRay-Android 2026-12-20' })
    expect(h.goi[0]).toEqual({ url: GOC + '/api/device/start', body: { hostname: 'NotionRay-Android' } })
    const url = GOC + '/?thietBi=ABCD-2345&tuApp=1'
    expect(h.cau.moTrinhDuyet).toHaveBeenCalledWith(url)
    expect(h.baoMa).toHaveBeenCalledWith('ABCD-2345', url)
    expect(h.goi[1].body).toEqual({ deviceCode: DEVICE })
    expect(h.soPoll()).toBe(2)
    expect(h.cau.dongTrinhDuyet).toHaveBeenCalled()
    expect(h.goGo).toHaveBeenCalledTimes(1)
  })

  it('iOS gửi hostname riêng', async () => {
    const h = tao([sanSang()], { nen: 'ios' })
    await dangNhapThietBi(h.p)
    expect(h.goi[0].body).toEqual({ hostname: 'NotionRay-iOS' })
  })

  it('không URL nào chứa key', async () => {
    const h = tao([sanSang()])
    await dangNhapThietBi(h.p)
    for (const g of h.goi) expect(g.url).not.toContain('nk:')
    for (const c of h.cau.moTrinhDuyet.mock.calls) expect(String(c[0])).not.toContain('nk:')
  })

  describe('đánh thức khi quay lại app', () => {
    async function treo() {
      const h = tao([cho(), sanSang()])
      h.p.cho = () => new Promise<void>(() => {})
      const kq = dangNhapThietBi(h.p)
      await vi.waitFor(() => expect(h.cau.ngheQuayLai).toHaveBeenCalled())
      await new Promise((r) => setTimeout(r, 0))
      return { h, kq }
    }
    it('deep link notionray:// poll ngay', async () => {
      const { h, kq } = await treo()
      expect(h.soPoll()).toBe(0)
      h.nghe('notionray://login')
      await vi.waitFor(() => expect(h.soPoll()).toBe(1))
      h.nghe(null)
      await expect(kq).resolves.toMatchObject({ kieu: 'xong' })
    })
    it('resume và deep link cùng lúc chỉ poll một lần', async () => {
      const { h, kq } = await treo()
      h.nghe(null)
      h.nghe('notionray://login')
      await vi.waitFor(() => expect(h.soPoll()).toBe(1))
      await new Promise((r) => setTimeout(r, 10))
      expect(h.soPoll()).toBe(1)
      h.nghe(null)
      await kq
    })
    it('link lạ không đánh thức', async () => {
      const { h } = await treo()
      h.nghe('https://evil.example.com')
      await new Promise((r) => setTimeout(r, 10))
      expect(h.soPoll()).toBe(0)
      h.ac.abort()
    })
  })

  it('429 vẫn poll tiếp', async () => {
    const h = tao([json({}, 429), json({}, 429), sanSang()])
    await expect(dangNhapThietBi(h.p)).resolves.toMatchObject({ kieu: 'xong' })
    expect(h.soPoll()).toBe(3)
  })
  it('404 là mã không còn', async () => {
    const h = tao([json({ error: 'khong-thay-ma' }, 404)])
    await expect(dangNhapThietBi(h.p)).resolves.toEqual({ kieu: 'loi', lyDo: 'ma-khong-con' })
  })
  it('410 kèm thông điệp server', async () => {
    const m = 'Key "MCP x" đã được cấp'
    const h = tao([json({ message: m }, 410)])
    await expect(dangNhapThietBi(h.p)).resolves.toEqual({ kieu: 'loi', lyDo: 'da-giao', thongDiepServer: m })
  })
  it('start 500 hoặc không phải JSON', async () => {
    const a = tao([], { start: () => json({}, 500) })
    await expect(dangNhapThietBi(a.p)).resolves.toEqual({ kieu: 'loi', lyDo: 'khong-bat-dau' })
    const b = tao([], { start: () => new Response('<html>', { status: 200 }) })
    await expect(dangNhapThietBi(b.p)).resolves.toEqual({ kieu: 'loi', lyDo: 'khong-bat-dau' })
    expect(b.cau.moTrinhDuyet).not.toHaveBeenCalled()
  })
  it('start trả userCode sai dạng thì không mở trình duyệt', async () => {
    const h = tao([], { start: () => batDau({ userCode: 'AB&calc' }) })
    await expect(dangNhapThietBi(h.p)).resolves.toEqual({ kieu: 'loi', lyDo: 'khong-bat-dau' })
    expect(h.cau.moTrinhDuyet).not.toHaveBeenCalled()
  })
  it('poll mất mạng', async () => {
    const h = tao([new Error('offline')])
    await expect(dangNhapThietBi(h.p)).resolves.toEqual({ kieu: 'loi', lyDo: 'mat-mang' })
    expect(h.goGo).toHaveBeenCalled()
  })
  it('poll sai dạng', async () => {
    const h = tao([json({ trangThai: 'la' })])
    await expect(dangNhapThietBi(h.p)).resolves.toEqual({ kieu: 'loi', lyDo: 'phan-hoi-sai' })
  })
  it('hết hạn sau 15 phút cộng 60 giây dù server hứa lâu hơn', async () => {
    const h = tao([cho()], { start: () => batDau({ hetHanSauMs: 1e12 }) })
    h.p.cho = async () => { h.tien(5 * 60_000) }
    await expect(dangNhapThietBi(h.p)).resolves.toEqual({ kieu: 'loi', lyDo: 'het-han' })
    expect(h.soPoll()).toBe(4)
  })
  it('huỷ giữa lúc chờ thì không fetch thêm', async () => {
    const h = tao([cho()])
    h.p.cho = () => new Promise<void>(() => {})
    const kq = dangNhapThietBi(h.p)
    await new Promise((r) => setTimeout(r, 0))
    const truoc = h.fetchFake.mock.calls.length
    h.ac.abort()
    await expect(kq).resolves.toEqual({ kieu: 'loi', lyDo: 'huy' })
    expect(h.fetchFake.mock.calls.length).toBe(truoc)
    expect(h.goGo).toHaveBeenCalled()
  })
})
