import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import 'fake-indexeddb/auto'
import App from './App'
import { installBlocknotePolyfills, installDefaultMatchMedia } from './test/blocknoteJsdomPolyfills'

vi.mock('@hocuspocus/provider', () => ({
  HocuspocusProviderWebsocket: class { on() {} destroy() {} },
  HocuspocusProvider: class { attach() {} destroy() {} },
}))
vi.mock('./share/publicLinksApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./share/publicLinksApi')>()),
  listPublicLinks: vi.fn(async () => []),
}))
vi.mock('./share/formPhanHoiApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./share/formPhanHoiApi')>()),
  layChuaXem: vi.fn(async () => ({ p1: 2, p2: 3 })),
}))
import { layChuaXem } from './share/formPhanHoiApi'
import { clearApiKey, updateSyncSettings } from './sync/syncStore'

installBlocknotePolyfills()
installDefaultMatchMedia()

/** Stub fetch tối thiểu (khuôn `App.test.tsx` "modal Form từ sidebar"): SSO, link, form — mọi thứ khác trả object rỗng. */
function stubFetch(forms: () => unknown[] = () => []) {
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (url.startsWith('/api/me')) return { ok: true, status: 200, json: async () => ({ id: 'u1', email: 'u@x.vn', role: 'user', tran: {}, daDung: {} }) }
    if (url === '/api/public') return { ok: true, status: 200, json: async () => ({ links: [] }) }
    if (url === '/api/form') return { ok: true, status: 200, json: async () => ({ forms: forms() }) }
    if (/^\/api\/form\/[^/]+\/da-xem$/.test(url) && init?.method === 'PATCH') return { ok: true, status: 204, json: async () => { throw new Error('204') } }
    if (/^\/api\/form\/[^/]+\/phan-hoi/.test(url)) return { ok: true, status: 200, json: async () => ({ phanHoi: [], tong: 0, tiep: null }) }
    return { ok: true, status: 200, json: async () => ({}) }
  }))
}
const pageIdHienTai = () => new URLSearchParams(window.location.search).get('page') ?? ''

beforeEach(async () => {
  await new Promise<void>((r) => { const q = indexedDB.deleteDatabase('notion-test:workspace'); q.onsuccess = q.onerror = q.onblocked = () => r() })
})
afterEach(() => { vi.clearAllMocks(); vi.unstubAllGlobals(); clearApiKey(); history.replaceState(null, '', '/') })

describe('App — badge phản hồi + deep link', () => {
  it('có apiKey → poll chưa xem, mục Form trong ⋯ (cần trang mở) hiện tổng (5)', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:abc' })
    stubFetch()
    const user = userEvent.setup()
    render(<App />)
    await waitFor(() => expect(layChuaXem).toHaveBeenCalled())
    await user.click(await screen.findByTestId('empty-create-button'))
    await screen.findByTestId('page-title-input')
    await user.click(await screen.findByTestId('nut-menu-them'))
    expect(await screen.findByTestId('open-form-button')).toHaveTextContent('Form (5)')
  })
  it('không apiKey → không poll', async () => {
    stubFetch()
    render(<App />)
    await screen.findByTestId('open-trash-button')
    expect(layChuaXem).not.toHaveBeenCalled()
  })
  it('wiring đã xem: mở panel từ panel Form → PATCH da-xem → badge của trang đó về 0 (Form (3) còn p2)', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:abc' })
    const user = userEvent.setup()
    stubFetch(() => [{ pageId: pageIdHienTai(), slug: 's1', title: 'F', icon: null, yeuCauDanhTinh: false, dongNhan: false, soPhanHoi: 2, taoLuc: null, trangThai: 'mo', thongBao: true }])
    vi.mocked(layChuaXem).mockImplementation(async () => ({ [pageIdHienTai()]: 2, p2: 3 }))
    render(<App />)
    await user.click(await screen.findByTestId('empty-create-button'))
    await screen.findByTestId('page-title-input')
    // Trang vừa tạo SAU poll đầu (bắt pageId='' lúc mount) → ép hook nạp lại
    // bằng đúng cơ chế refetch khi tab trở lại visible để map có
    // đúng pageId thật — không thêm API nào ngoài hợp đồng `useChuaXem` (không
    // sửa hook, chỉ dựng kịch bản test này).
    await waitFor(() => expect(layChuaXem).toHaveBeenCalledTimes(1))
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')) })
    await waitFor(() => expect(layChuaXem).toHaveBeenCalledTimes(2))
    // Mục Form nằm trong menu ⋯ — mở menu rồi mới đọc/chọn mục.
    await user.click(await screen.findByTestId('nut-menu-them'))
    await waitFor(() => expect(screen.getByTestId('open-form-button')).toHaveTextContent('Form (5)'))
    await user.click(screen.getByTestId('open-form-button'))
    await user.click(await screen.findByTestId(`form-modal-xem/${pageIdHienTai()}`))
    // Panel nạp (phan-hoi rỗng) → PATCH da-xem 204 → onDaXem → App xoá pageId khỏi map, còn p2.
    // Chọn "Xem phản hồi" làm App đổi trang → Main remount → menu ⋯ đóng. Tên
    // nút ⋯ mang tổng chưa xem nên đợi ở ĐÓ (không side effect trong waitFor),
    // rồi mới mở menu một lần để đọc nhãn mục.
    await waitFor(() => expect(screen.getByTestId('nut-menu-them')).toHaveAccessibleName('Thêm — 3 phản hồi chưa xem'))
    await user.click(screen.getByTestId('nut-menu-them'))
    expect(await screen.findByTestId('open-form-button')).toHaveTextContent('Form (3)')
  })
  it('?page=x&phanHoi=1 + có apiKey → param phanHoi bị gỡ ngay sau mount', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:abc' })
    stubFetch()
    history.replaceState(null, '', '/?page=x&phanHoi=1')
    render(<App />)
    await waitFor(() => expect(window.location.search).not.toContain('phanHoi'))
  })
  it('?page=x&phanHoi=1 KHÔNG có apiKey → gỡ param, không mở panel, không toast lỗi', async () => {
    stubFetch()
    history.replaceState(null, '', '/?page=x&phanHoi=1')
    render(<App />)
    await waitFor(() => expect(window.location.search).not.toContain('phanHoi'))
    await screen.findByTestId('open-trash-button')
    expect(screen.queryByTestId('phan-hoi-panel')).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
  })
  // Bốn ca trên chỉ kiểm param bị gỡ, KHÔNG kiểm panel THẬT SỰ
  // mở — mutant khoá điều kiện apiKey trong effect (App.tsx ~:170) vẫn xanh
  // hết. Ca này tạo trang thật trong IndexedDB TRƯỚC khi mount App bằng deep
  // link, để `yeuCauMoPhanHoi.pageId` khớp `pageIdHienTai` ở Main (Main.tsx
  // ~:290) và panel phải bật lên thấy được.
  it('?phanHoi=1 trỏ trang có thật + có khoá → panel Phản hồi mở thật, param bị gỡ', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:abc' })
    const user = userEvent.setup()
    stubFetch(() => [{ pageId: pageIdHienTai(), slug: null, title: 'F', icon: null, yeuCauDanhTinh: false, dongNhan: false, soPhanHoi: 0, taoLuc: null, trangThai: 'mo', thongBao: false }])
    // Lượt mount 1: chỉ để tạo trang thật rồi lấy id — không liên quan panel.
    const { unmount } = render(<App />)
    await user.click(await screen.findByTestId('empty-create-button'))
    await screen.findByTestId('page-title-input')
    const id = pageIdHienTai()
    expect(id).not.toBe('')
    unmount()
    // Lượt mount 2: mở lại với đúng deep link `?page=<id>&phanHoi=1` — trang
    // còn nguyên trong IndexedDB (beforeEach chỉ xoá DB giữa các `it`, không
    // giữa hai lần mount trong CÙNG ca).
    history.replaceState(null, '', `/?page=${id}&phanHoi=1`)
    render(<App />)
    expect(await screen.findByTestId('phan-hoi-panel')).toBeInTheDocument()
    await waitFor(() => expect(window.location.search).not.toContain('phanHoi'))
  })
})
