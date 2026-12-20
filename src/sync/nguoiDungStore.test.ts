import { afterEach, describe, expect, it, vi } from 'vitest'
import { docNguoiDung, taiNguoiDung, xoaCacheNguoiDung } from './nguoiDungStore'
import { SYNC_KEY } from './syncStore'

const me = { id: 'U', email: 'a@x.vn', role: 'admin', tran: { tepMb: 200, trang: 500, linkCongKhai: 100 }, daDung: { tepMb: 0, trang: 1, linkCongKhai: 0 } }

describe('nguoiDungStore', () => {
  afterEach(() => { localStorage.clear(); xoaCacheNguoiDung(); vi.restoreAllMocks() })
  it('chưa có key → null, không gọi mạng', async () => {
    const f = vi.spyOn(globalThis, 'fetch')
    expect(await taiNguoiDung()).toBeNull()
    expect(f).not.toHaveBeenCalled()
  })
  it('có key → gọi /api/me với bearer, cache lại, docNguoiDung đọc được', async () => {
    localStorage.setItem(SYNC_KEY, JSON.stringify({ apiKey: 'nk:U:abc', apiKeyId: 'i', deviceId: 'd', deviceLabel: null }))
    const f = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify(me)))
    expect(await taiNguoiDung()).toEqual(me)
    expect(f.mock.calls[0]?.[0]).toBe('/api/me')
    expect(docNguoiDung()?.role).toBe('admin')
    expect(JSON.parse(localStorage.getItem('notion-test:nguoi-dung') ?? 'null')).toEqual(me)
  })
  it('server trả 401 → null và xoá cache cũ', async () => {
    localStorage.setItem(SYNC_KEY, JSON.stringify({ apiKey: 'nk:U:abc', apiKeyId: 'i', deviceId: 'd', deviceLabel: null }))
    localStorage.setItem('notion-test:nguoi-dung', JSON.stringify(me))
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('', { status: 401 }))
    expect(await taiNguoiDung()).toBeNull()
    expect(localStorage.getItem('notion-test:nguoi-dung')).toBeNull()
  })
  // App offline-first: mất mạng là trạng thái BÌNH THƯỜNG, không phải bằng
  // chứng key đã chết. Xoá cache ở đây làm admin mở app lúc Wi-Fi chập mất
  // nút AI/Quản lý key cho tới khi tải lại trang có mạng — đúng thứ cache
  // localStorage sinh ra để tránh. Chỉ 401 (key bị thu hồi) mới được xoá.
  it('mất mạng (fetch reject) → GIỮ cache cũ, trả cache cũ', async () => {
    localStorage.setItem(SYNC_KEY, JSON.stringify({ apiKey: 'nk:U:abc', apiKeyId: 'i', deviceId: 'd', deviceLabel: null }))
    localStorage.setItem('notion-test:nguoi-dung', JSON.stringify(me))
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('fetch failed'))
    const loiError = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(await taiNguoiDung()).toEqual(me)
    expect(JSON.parse(localStorage.getItem('notion-test:nguoi-dung') ?? 'null')).toEqual(me)
    expect(docNguoiDung()?.role).toBe('admin')
    expect(loiError).toHaveBeenCalledTimes(1)
  })
  it('server 500 → GIỮ cache cũ (lỗi máy chủ, không phải key chết)', async () => {
    localStorage.setItem(SYNC_KEY, JSON.stringify({ apiKey: 'nk:U:abc', apiKeyId: 'i', deviceId: 'd', deviceLabel: null }))
    localStorage.setItem('notion-test:nguoi-dung', JSON.stringify(me))
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('', { status: 500 }))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(await taiNguoiDung()).toEqual(me)
    expect(docNguoiDung()?.role).toBe('admin')
  })
  it('cache cũ không có dubbing vẫn hợp lệ; dubbing: true cũng hợp lệ; dubbing sai kiểu → null', () => {
    localStorage.setItem('notion-test:nguoi-dung', JSON.stringify(me))
    expect(docNguoiDung()?.dubbing).toBeUndefined()
    xoaCacheNguoiDung()
    localStorage.setItem('notion-test:nguoi-dung', JSON.stringify({ ...me, dubbing: true }))
    expect(docNguoiDung()?.dubbing).toBe(true)
    xoaCacheNguoiDung()
    localStorage.setItem('notion-test:nguoi-dung', JSON.stringify({ ...me, dubbing: 'yes' }))
    expect(docNguoiDung()).toBeNull()
  })
  it('response sai hình (thiếu role) → null', async () => {
    localStorage.setItem(SYNC_KEY, JSON.stringify({ apiKey: 'nk:U:abc', apiKeyId: 'i', deviceId: 'd', deviceLabel: null }))
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ id: 'U' })))
    expect(await taiNguoiDung()).toBeNull()
  })
  // Cache cũ (vd role 'admin' từ TRƯỚC khi
  // key bị thu hồi ở máy khác) không có apiKey thì phải bị dọn NGAY, đối xứng
  // với nhánh catch (401/lỗi mạng). Nhánh "chưa có key" không được chỉ
  // `return null` mà KHÔNG gọi `datCache(null)` — cache cũ (cả module lẫn
  // localStorage) sống sót, `docNguoiDung()` gọi sau đó vẫn trả dữ liệu CŨ.
  it('chưa có key NHƯNG còn cache cũ (vd key vừa bị thu hồi) → taiNguoiDung dọn cache, docNguoiDung sau đó cũng null', async () => {
    localStorage.setItem('notion-test:nguoi-dung', JSON.stringify(me))
    const f = vi.spyOn(globalThis, 'fetch')
    expect(await taiNguoiDung()).toBeNull()
    expect(f).not.toHaveBeenCalled()
    expect(localStorage.getItem('notion-test:nguoi-dung')).toBeNull()
    expect(docNguoiDung()).toBeNull()
  })
})
