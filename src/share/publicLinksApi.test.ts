import { afterEach, describe, expect, it, vi } from 'vitest'
import { clearApiKey, updateSyncSettings } from '../sync/syncStore'
import {
  PublicLinkError, capNhatCauHinhLink, createPublicLink, docDanhSachMoi, docLinkCongKhai,
  datDanhSachMoi, listPublicLinks, thongDiepLoiCapNhatLink,
} from './publicLinksApi'

describe('thongDiepLoiCapNhatLink', () => {
  it('chưa có khoá API (status null) → dùng thẳng câu hướng dẫn sửa của goi()', () => {
    const loi = new PublicLinkError(
      'Chưa kết nối đồng bộ — hãy tạo khoá API ở mục Đồng bộ trước khi chia sẻ.',
      null,
    )
    expect(thongDiepLoiCapNhatLink(loi)).toBe(loi.message)
  })
  it('khoá hết hạn (401) → dùng thẳng câu hướng dẫn sửa', () => {
    const loi = new PublicLinkError('Khoá API không còn hợp lệ — hãy tạo khoá mới ở mục Đồng bộ.', 401)
    expect(thongDiepLoiCapNhatLink(loi)).toBe(loi.message)
  })
  it('lỗi 500 → câu chung, KHÔNG khoe message của server', () => {
    // Lỗi nhất thời của đúng lần này, không phải hỏng cấu hình. Câu chung nói
    // đúng phạm vi đó thay vì đổ nguyên thông điệp kỹ thuật lên mặt người dùng.
    expect(thongDiepLoiCapNhatLink(new PublicLinkError('boom', 500))).toBe(
      'Không cập nhật được icon cho link chia sẻ.',
    )
  })
  it('lỗi không phải PublicLinkError → câu chung', () => {
    expect(thongDiepLoiCapNhatLink(new Error('offline'))).toBe(
      'Không cập nhật được icon cho link chia sẻ.',
    )
  })
})

describe('createPublicLink / docLinkCongKhai / capNhatCauHinhLink', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    clearApiKey()
  })

  it('createPublicLink gửi cheDo khi có; docLinkCongKhai GET đúng đường; capNhatCauHinhLink PATCH chỉ trường truyền', async () => {
    updateSyncSettings({ apiKey: 'nk:u:abc' })
    const fetchGia = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ slug: 's', pageId: 'p', title: 'T', icon: null, cheDo: 'form', yeuCauDanhTinh: false, dongNhan: true, soPhanHoi: 2 }) })
    vi.stubGlobal('fetch', fetchGia)
    expect(await createPublicLink('p', 'T', undefined, 'form')).toEqual({ slug: 's', cheDo: 'form' })
    expect(JSON.parse(fetchGia.mock.calls[0][1].body)).toEqual({ pageId: 'p', title: 'T', cheDo: 'form' })
    const ch = await docLinkCongKhai('s')
    expect(fetchGia.mock.calls[1][0]).toBe('/api/public/link/s')
    expect(ch.soPhanHoi).toBe(2)
    await capNhatCauHinhLink('s', { dongNhan: true })
    expect(fetchGia.mock.calls[2][1].method).toBe('PATCH')
    expect(JSON.parse(fetchGia.mock.calls[2][1].body)).toEqual({ dongNhan: true })
    // Tạo thẳng link đích danh — `phamVi` đi trong POST, không có cửa sổ công khai.
    await createPublicLink('p', 'T', undefined, undefined, 'dich_danh')
    expect(JSON.parse(fetchGia.mock.calls[3][1].body)).toEqual({ pageId: 'p', title: 'T', phamVi: 'dich_danh' })
  })

  it('createPublicLink: server cũ không trả cheDo → mặc định "trang"', async () => {
    updateSyncSettings({ apiKey: 'nk:u:abc' })
    const fetchGia = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ slug: 's' }) })
    vi.stubGlobal('fetch', fetchGia)
    expect(await createPublicLink('p', 'T')).toEqual({ slug: 's', cheDo: 'trang' })
  })

  it('docLinkCongKhai: server cũ thiếu phamVi → cong_khai; có → giữ', async () => {
    updateSyncSettings({ apiKey: 'nk:U:x' })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ slug: 's', pageId: 'p', title: 'T', icon: null, cheDo: 'trang', yeuCauDanhTinh: false, dongNhan: false, soPhanHoi: 0 }) }))
    expect((await docLinkCongKhai('s')).phamVi).toBe('cong_khai')
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ slug: 's', phamVi: 'dich_danh' }) }))
    expect((await docLinkCongKhai('s')).phamVi).toBe('dich_danh')
  })

  it('listPublicLinks: server cũ thiếu phamVi → cong_khai; có → giữ', async () => {
    updateSyncSettings({ apiKey: 'nk:U:x' })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ links: [
      { pageId: 'a', slug: 'a', title: 'A', icon: null, createdAt: '', cheDo: 'trang' },
      { pageId: 'b', slug: 'b', title: 'B', icon: null, createdAt: '', cheDo: 'trang', phamVi: 'dich_danh' },
    ] }) }))
    expect((await listPublicLinks()).map((l) => l.phamVi)).toEqual(['cong_khai', 'dich_danh'])
  })

  it('docDanhSachMoi GET …/moi trả emails; datDanhSachMoi PUT cả mảng, 204 không parse body', async () => {
    updateSyncSettings({ apiKey: 'nk:U:x' })
    const fetchGia = vi.fn()
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ emails: ['a@x.vn'] }) })
      .mockResolvedValueOnce({ ok: true, status: 204, json: async () => { throw new Error('không có body') } })
    vi.stubGlobal('fetch', fetchGia)
    expect(await docDanhSachMoi('s')).toEqual(['a@x.vn'])
    await expect(datDanhSachMoi('s', ['a@x.vn', 'b@x.vn'])).resolves.toBeUndefined()
    expect(fetchGia.mock.calls[1][0]).toBe('/api/public/link/s/moi')
    expect(fetchGia.mock.calls[1][1]).toMatchObject({ method: 'PUT', body: JSON.stringify({ emails: ['a@x.vn', 'b@x.vn'] }) })
  })
})
