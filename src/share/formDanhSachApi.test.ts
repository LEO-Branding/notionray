import { afterEach, describe, expect, it, vi } from 'vitest'
import { updateSyncSettings, clearApiKey } from '../sync/syncStore'
import { layDanhSachForm, tinhTrangThaiForm } from './formDanhSachApi'

afterEach(() => { vi.unstubAllGlobals(); clearApiKey() })

describe('formDanhSachApi', () => {
  it('layDanhSachForm gọi GET /api/form và trả forms', async () => {
    updateSyncSettings({ apiKey: 'nk:u:abc' })
    const f = { pageId: 'p', slug: 's', title: 'T', icon: null, yeuCauDanhTinh: false, dongNhan: false, soPhanHoi: 2, taoLuc: null, trangThai: 'mo' }
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ forms: [f] }) })
    vi.stubGlobal('fetch', fetchMock)
    // Server cũ không trả `phamVi` → coi như `cong_khai` (docPhamVi).
    expect(await layDanhSachForm()).toEqual([{ ...f, thongBao: false, phamVi: 'cong_khai' }])
    expect(fetchMock.mock.calls[0][0]).toBe('/api/form')
  })
  // Cùng kỷ luật với `listPhanHoi`/`docTatCaPhanHoi` — vỏ sai dạng
  // ném lỗi rõ thay vì `.map` nổ "forms.map is not a function".
  it('layDanhSachForm: body không có mảng forms → ném, không cast mù', async () => {
    updateSyncSettings({ apiKey: 'nk:u:abc' })
    for (const body of [{}, { forms: null }, { forms: 'x' }, [], null]) {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => body }))
      await expect(layDanhSachForm(), JSON.stringify(body)).rejects.toThrow('sai dạng')
    }
  })
  // MỘT công thức cho chip trạng thái sau khi Đóng/Mở nhận — trùng với
  // `GET /api/form` server (`formPhanHoi.ts`), không tự tính tay ở component.
  it('tinhTrangThaiForm: đóng nhận → dong, mở nhận → mo', () => {
    expect(tinhTrangThaiForm(true)).toBe('dong')
    expect(tinhTrangThaiForm(false)).toBe('mo')
  })
})
