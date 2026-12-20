import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import 'fake-indexeddb/auto'
import App from './App'
import { installBlocknotePolyfills, installDefaultMatchMedia } from './test/blocknoteJsdomPolyfills'
import { SYNC_KEY } from './sync/syncStore'
import { xaTruocKhiTaiLai } from './collab/xaTruocKhiTaiLai'

// Cùng mock tối thiểu như App.test.tsx — App ở đây không set apiKey nên không
// provider nào được dựng thật.
vi.mock('@hocuspocus/provider', () => ({
  HocuspocusProviderWebsocket: class {
    on() {}
    destroy() {}
  },
  HocuspocusProvider: class {
    attach() {}
    destroy() {}
  },
}))

// Giữ nguyên phần THẬT của module (PublicLinkError, laLinkDaBienMat — hàm
// thuần, mock lại chỉ tạo cơ hội cho hai bản định nghĩa lệch nhau), chỉ thay
// bốn hàm chạm mạng.
vi.mock('./share/publicLinksApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./share/publicLinksApi')>()),
  listPublicLinks: vi.fn(async () => []),
  createPublicLink: vi.fn(async () => ({ slug: 'trang-moi', cheDo: 'trang' as const })),
  updatePublicLink: vi.fn(async () => {}),
  revokePublicLink: vi.fn(async () => {}),
  // Hai hàm SharePopover dùng để đọc/đổi phạm vi — mặc
  // định trả cấu hình cong_khai; ca "riengIds sau thu hồi" ghi đè theo kịch bản.
  docLinkCongKhai: vi.fn(async () => ({ slug: 'trang-moi', pageId: '', title: '', icon: null, cheDo: 'trang' as const, yeuCauDanhTinh: false, dongNhan: false, soPhanHoi: 0, phamVi: 'cong_khai' as const })),
  capNhatCauHinhLink: vi.fn(async () => {}),
}))
import {
  createPublicLink,
  revokePublicLink,
  updatePublicLink,
  listPublicLinks,
  docLinkCongKhai,
  PublicLinkError,
} from './share/publicLinksApi'
// Xoá vĩnh viễn dọn phản hồi form theo lô; `layChuaXem` để hook badge không
// chạm fetch thật khi test đặt apiKey.
vi.mock('./share/formPhanHoiApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./share/formPhanHoiApi')>()),
  xoaHetPhanHoi: vi.fn(async () => 0),
  layChuaXem: vi.fn(async () => ({})),
}))
import { layChuaXem, xoaHetPhanHoi } from './share/formPhanHoiApi'
// KHÔNG mock module này — chỉ spy để ghi lại THỜI ĐIỂM gọi thật (call-through),
// dùng khoá thứ tự revoke-trước-xoá-cây ở test dưới.
import * as workspaceModule from './collab/workspace'

installBlocknotePolyfills()
installDefaultMatchMedia()

async function resetWorkspaceIndexedDb(): Promise<void> {
  await new Promise<void>((resolve) => {
    const req = indexedDB.deleteDatabase('notion-test:workspace')
    req.onsuccess = () => resolve()
    req.onerror = () => resolve()
    req.onblocked = () => resolve()
  })
}

/**
 * KHÔNG dùng fake timers ở file này: `fake-indexeddb` lên
 * lịch callback mở/đóng DB bằng `setImmediate` (xem
 * node_modules/fake-indexeddb/build/cjs/lib/scheduling.js) — `vi.useFakeTimers()`
 * fake luôn `setImmediate`, nên bật fake timer trước khi App tự mở workspace
 * (mọi `moTrangMoi()`) làm treo cả hook lẫn test tới hết `testTimeout`. Toàn
 * bộ debounce 800ms dưới đây vì vậy chờ THẬT qua `waitFor` (chậm hơn vài trăm
 * ms mỗi test, không đáng kể) thay vì tua bằng `vi.advanceTimersByTimeAsync`.
 */

/** Dựng App, tạo một trang mới và mở nó. */
async function moTrangMoi() {
  const user = userEvent.setup()
  render(<App />)
  await user.click(await screen.findByTestId('empty-create-button'))
  await screen.findByTestId('page-title-input')
  return user
}

/** Bật công khai cho trang đang mở. */
async function congKhai(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByTestId('share-button'))
  await user.click(screen.getByTestId('share-toggle'))
  await waitFor(() => expect(createPublicLink).toHaveBeenCalled())
  await user.keyboard('{Escape}')
}

/**
 * Nút xoá trang trong Sidebar mang testid ĐỘNG `delete-page-button-${pageId}`
 * (id do createId() sinh, không biết trước ở test) — cùng cách chọn với
 * App.test.tsx (querySelector prefix), test này chỉ có đúng một trang nên
 * prefix luôn khớp duy nhất một nút.
 */
function nutXoaTrang(): HTMLButtonElement {
  return document.querySelector<HTMLButtonElement>('[data-testid^="delete-page-button-"]')!
}

beforeEach(async () => {
  await resetWorkspaceIndexedDb()
})
afterEach(() => {
  vi.clearAllMocks()
  // Test "nạp danh sách link hỏng" đặt apiKey — để sót thì test sau lại đi
  // đường có đồng bộ và nạp link thật.
  localStorage.removeItem(SYNC_KEY)
})

describe('App đồng bộ link công khai', () => {
  it(
    'đổi tên trang đang công khai → PATCH sau debounce, gộp thành MỘT lần',
    async () => {
      const user = await moTrangMoi()
      await congKhai(user)
      await user.type(screen.getByTestId('page-title-input'), 'abc')
      expect(updatePublicLink).not.toHaveBeenCalled()
      // Chờ THẬT qua trần debounce 800ms — xem ghi chú fake-indexeddb ở đầu file.
      await waitFor(() => expect(updatePublicLink).toHaveBeenCalledTimes(1), { timeout: 3000 })
      expect(vi.mocked(updatePublicLink).mock.calls[0][0]).toBe('trang-moi')
    },
    10000,
  )

  it(
    'ĐẶT ICON cho trang đang công khai → PATCH kèm icon (icon nằm trong og:title)',
    async () => {
      // Ca thật đã gặp trên production: link tạo trước, icon 📌 gắn SAU đó,
      // và thẻ preview khi dán link mãi không có icon vì `handleSetIcon` chỉ ghi
      // CRDT rồi dừng — không như `handleRenameTitle`. Icon là một nửa nhận dạng
      // của link (renderShell ghép "icon + tiêu đề" vào <title> và og:title),
      // nên nó phải đồng bộ y như tiêu đề.
      const user = await moTrangMoi()
      await congKhai(user)
      await user.click(screen.getByLabelText('Chọn icon cho trang'))
      await user.click(await screen.findByLabelText('Chọn 🔥'))
      await waitFor(() => expect(updatePublicLink).toHaveBeenCalledTimes(1), { timeout: 3000 })
      // Assert luôn title: destructure bỏ qua vị trí giữa làm test mù với ca
      // PATCH icon nuốt mất tiêu đề (gửi undefined/rỗng) — server sẽ xoá tiêu đề
      // của link mà không ai biết.
      const [slug, title, icon] = vi.mocked(updatePublicLink).mock.calls[0]
      expect(slug).toBe('trang-moi')
      expect(title).toBe('Trang mới')
      expect(icon).toBe('🔥')
    },
    10000,
  )

  it(
    'GỠ icon của trang đang công khai → PATCH thứ hai mang icon undefined (xoá hẳn ở server)',
    async () => {
      // Nhánh trọng tâm của đồng bộ icon. Server dùng catChuoi()
      // nên trường icon THIẾU nghĩa là xoá; gửi null hay bỏ qua PATCH đều làm
      // thẻ preview giữ nguyên icon cũ sau khi người dùng đã gỡ.
      const user = await moTrangMoi()
      await congKhai(user)
      await user.click(screen.getByLabelText('Chọn icon cho trang'))
      await user.click(await screen.findByLabelText('Chọn 🔥'))
      await waitFor(() => expect(updatePublicLink).toHaveBeenCalledTimes(1), { timeout: 3000 })
      // IconPicker.pick() tự đóng popover sau khi chọn, và nút "Gỡ icon" chỉ
      // render khi icon !== undefined — nên phải mở lại trigger mới thấy nó.
      await user.click(screen.getByLabelText('Chọn icon cho trang'))
      await user.click(await screen.findByRole('button', { name: 'Gỡ icon' }))
      await waitFor(() => expect(updatePublicLink).toHaveBeenCalledTimes(2), { timeout: 3000 })
      const [slug, title, icon] = vi.mocked(updatePublicLink).mock.calls[1]
      expect(slug).toBe('trang-moi')
      expect(title).toBe('Trang mới')
      expect(icon).toBeUndefined()
    },
    15000,
  )

  it(
    'đặt icon → PATCH bắn NGAY, không đợi hết debounce 800ms',
    async () => {
      // Cleanup unmount (appShell/useDongBoLinkCongKhai.ts) huỷ sạch timer đang chờ, nên gắn icon rồi
      // đóng tab/F5 trong 800ms là PATCH không bao giờ bay đi và thẻ preview vẫn
      // trống — đúng lớp bug đồng bộ icon chưa vá hết. Trần 400ms dưới đây bắt đầu đếm SAU
      // khi click đã xong, nên nó chỉ đo độ trễ của chính cơ chế đồng bộ.
      const user = await moTrangMoi()
      await congKhai(user)
      await user.click(screen.getByLabelText('Chọn icon cho trang'))
      await user.click(await screen.findByLabelText('Chọn 🔥'))
      await waitFor(() => expect(updatePublicLink).toHaveBeenCalledTimes(1), { timeout: 400 })
    },
    10000,
  )

  it(
    'đặt icon cho trang KHÔNG công khai → không gọi PATCH',
    async () => {
      const user = await moTrangMoi()
      await user.click(screen.getByLabelText('Chọn icon cho trang'))
      await user.click(await screen.findByLabelText('Chọn 🔥'))
      // Chờ qua hẳn trần debounce 800ms của đường đổi tên rồi mới khẳng định
      // KHÔNG có PATCH — cùng quy ước với ba test âm khác trong file. Trang chưa
      // công khai thì `dongBoMetaLinkCongKhai` thoát sớm ở bước tra publicSlugs,
      // nên không có timer nào; phép chờ ở đây là để bắt lượt bắn TRỄ nếu ai đó
      // vô ý bỏ guard đó đi.
      await new Promise((resolve) => setTimeout(resolve, 1000))
      expect(updatePublicLink).not.toHaveBeenCalled()
    },
    10000,
  )

  it(
    'đổi tên trang KHÔNG công khai → không gọi PATCH',
    async () => {
      const user = await moTrangMoi()
      await user.type(screen.getByTestId('page-title-input'), 'abc')
      // Không có slug công khai thì không có gì được lên lịch — chờ qua trần
      // debounce thật để chắc chắn không có PATCH nào bắn trễ.
      await new Promise((resolve) => setTimeout(resolve, 1000))
      expect(updatePublicLink).not.toHaveBeenCalled()
    },
    10000,
  )

  // Ca thật trên production: trang từng là "Chỉ người được mời",
  // thu hồi link rồi chia sẻ lại (link mới luôn cong_khai) → sidebar vẫn vẽ badge
  // 🔒 riêng vì `riengIds` không được dọn cùng `publicSlugs`. Ca này ép popover
  // KHÔNG tự sửa được (docLinkCongKhai hỏng) để cô lập đường thu hồi.
  it('thu hồi link đích danh rồi chia sẻ lại → badge 🌐, KHÔNG còn 🔒 (riengIds dọn cùng slug)', async () => {
    const user = await moTrangMoi()
    await congKhai(user)
    const pageId = new URLSearchParams(window.location.search).get('page')!
    // Đặt phạm vi riêng qua popover: radio dich_danh → PATCH → onDoiPhamVi.
    await user.click(screen.getByTestId('share-button'))
    await user.click(await screen.findByTestId('share-pham-vi-dich-danh'))
    await waitFor(() => expect(screen.getByTestId(`page-rieng-link-${pageId}`)).toBeInTheDocument())
    expect(screen.queryByTestId(`page-public-link-${pageId}`)).toBeNull()
    // Thu hồi (công tắc tắt) → slug gỡ → không badge nào.
    await user.click(screen.getByTestId('share-toggle'))
    await waitFor(() => expect(revokePublicLink).toHaveBeenCalledWith('trang-moi'))
    await waitFor(() => expect(screen.queryByTestId(`page-rieng-link-${pageId}`)).toBeNull())
    // Chia sẻ lại: link mới là cong_khai; popover không nạp được cấu hình
    // (server hỏng) nên KHÔNG có đường nào khác sửa riengIds ngoài lượt thu hồi.
    vi.mocked(docLinkCongKhai).mockRejectedValue(new Error('hỏng'))
    await user.click(screen.getByTestId('share-toggle'))
    await waitFor(() => expect(createPublicLink).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(screen.getByTestId(`page-public-link-${pageId}`)).toBeInTheDocument())
    expect(screen.queryByTestId(`page-rieng-link-${pageId}`)).toBeNull()
  }, 15000)

  it('xoá trang đang công khai → thu hồi link', async () => {
    const user = await moTrangMoi()
    await congKhai(user)
    await user.click(nutXoaTrang())
    await waitFor(() => expect(revokePublicLink).toHaveBeenCalledWith('trang-moi'))
  })

  it('xoá trang đang công khai → revoke được GỌI TRƯỚC softDeletePageTree', async () => {
    const user = await moTrangMoi()
    await congKhai(user)
    // Ghi thứ tự gọi thật qua mock revokePublicLink sẵn có + spy call-through
    // softDeletePageTree (không mock — vẫn xoá cây thật) để đảo 2 dòng trong
    // handleDeletePage là bắt được ngay, không cần suy đoán qua hiệu ứng phụ.
    const thuTu: string[] = []
    vi.mocked(revokePublicLink).mockImplementationOnce(async () => {
      thuTu.push('revoke')
    })
    const goc = workspaceModule.softDeletePageTree
    const spySoftDelete = vi
      .spyOn(workspaceModule, 'softDeletePageTree')
      .mockImplementation((...args) => {
        thuTu.push('softDeletePageTree')
        return goc(...args)
      })
    try {
      await user.click(nutXoaTrang())
      await waitFor(() => expect(revokePublicLink).toHaveBeenCalledWith('trang-moi'))
      expect(thuTu).toEqual(['revoke', 'softDeletePageTree'])
    } finally {
      spySoftDelete.mockRestore()
    }
  })

  it('thu hồi lỗi mạng → VẪN xoá trang và hiện toast cảnh báo', async () => {
    const user = await moTrangMoi()
    await congKhai(user)
    vi.mocked(revokePublicLink).mockRejectedValueOnce(new Error('offline'))
    await user.click(nutXoaTrang())
    await waitFor(() => {
      expect(screen.getByText(/chưa thu hồi được link công khai/i)).toBeInTheDocument()
    })
    // Toast cảnh báo KHÔNG được thay thế cho việc xoá — trang phải biến mất
    // khỏi UI dù revoke lỗi (cùng tín hiệu "workspace rỗng" App.test.tsx dùng).
    await waitFor(() => {
      expect(screen.getByText('Chưa có trang nào')).toBeInTheDocument()
      expect(screen.getByText('Tạo trang mới để bắt đầu.')).toBeInTheDocument()
    })
  })

  it('xoá trang CHA → thu hồi luôn link công khai của trang CON', async () => {
    const user = await moTrangMoi()
    const idCha = nutXoaTrang().dataset.testid!.replace('delete-page-button-', '')
    await user.click(screen.getByTestId(`create-child-button-${idCha}`))
    await screen.findByTestId('page-title-input')
    // CHỈ trang con được công khai — nên mọi lần revoke quan sát được dưới đây
    // chắc chắn là của con, không thể là của cha.
    await congKhai(user)
    await user.click(screen.getByTestId(`delete-page-button-${idCha}`))
    // Trang con theo cha vào thùng rác nên không mở được nữa: không thu hồi ở
    // đây thì người dùng mất hẳn đường tắt chia sẻ, mà /p/<slug> vẫn phục vụ.
    await waitFor(() => expect(revokePublicLink).toHaveBeenCalledWith('trang-moi'))
  })

  it('xoá VĨNH VIỄN trang trong thùng rác → thu hồi link công khai còn sót', async () => {
    const user = await moTrangMoi()
    await congKhai(user)
    // Lượt thu hồi lúc xoá mềm TRƯỢT (offline) → link vẫn sống, trang nằm
    // trong thùng rác. Đây đúng là ca mà xoá vĩnh viễn phải dọn nốt.
    vi.mocked(revokePublicLink).mockRejectedValueOnce(new Error('offline'))
    await user.click(nutXoaTrang())
    await waitFor(() => expect(revokePublicLink).toHaveBeenCalledTimes(1))
    vi.mocked(revokePublicLink).mockClear()

    await user.click(screen.getByTestId('open-trash-button'))
    await user.click(await screen.findByLabelText(/^Xoá vĩnh viễn/))
    await user.click(await screen.findByLabelText(/^Chắc chắn xoá vĩnh viễn/))
    await waitFor(() => expect(revokePublicLink).toHaveBeenCalledWith('trang-moi'))
  })

  it('xoá VĨNH VIỄN → dọn phản hồi form của CẢ CÂY trên server bằng một request; lỗi → toast', async () => {
    localStorage.setItem(SYNC_KEY, JSON.stringify({ apiKey: 'k', deviceId: 'd', deviceLabel: null }))
    const user = await moTrangMoi()
    const idCha = nutXoaTrang().dataset.testid!.replace('delete-page-button-', '')
    await user.click(screen.getByTestId(`create-child-button-${idCha}`))
    await screen.findByTestId('page-title-input')
    const idCon = [...document.querySelectorAll<HTMLElement>('[data-testid^="delete-page-button-"]')]
      .map((b) => b.dataset.testid!.replace('delete-page-button-', ''))
      .find((id) => id !== idCha)!
    await user.click(screen.getByTestId(`delete-page-button-${idCha}`))
    // Xoá MỀM không được dọn phản hồi — thùng rác 30 ngày còn khôi phục được.
    expect(xoaHetPhanHoi).not.toHaveBeenCalled()

    vi.mocked(xoaHetPhanHoi).mockRejectedValueOnce(new Error('offline'))
    await user.click(screen.getByTestId('open-trash-button'))
    await user.click(await screen.findByLabelText(/^Xoá vĩnh viễn/))
    await user.click(await screen.findByLabelText(/^Chắc chắn xoá vĩnh viễn/))
    await waitFor(() => expect(xoaHetPhanHoi).toHaveBeenCalledTimes(1))
    expect(new Set(vi.mocked(xoaHetPhanHoi).mock.calls[0][0])).toEqual(new Set([idCha, idCon]))
    await waitFor(() => expect(screen.getByText(/chưa dọn được phản hồi form/i)).toBeInTheDocument())
  })

  // `datVeKhong` gọi LẠC QUAN trước khi `xoaHetPhanHoi` bắt
  // đầu — một lượt poll xuất phát trong lúc request dọn còn bay (đổi tab) xoá
  // tập `daDatVeKhong` rồi nhận count CŨ của trang vừa xoá vĩnh viễn → badge
  // tổng cộng nhầm tới lượt poll kế. Sau khi dọn xong phải đặt lại lần nữa.
  it('xoá VĨNH VIỄN: poll chen giữa lúc dọn phản hồi còn bay → badge vẫn về 0 khi dọn xong', async () => {
    localStorage.setItem(SYNC_KEY, JSON.stringify({ apiKey: 'k', deviceId: 'd', deviceLabel: null }))
    const user = await moTrangMoi()
    const idCha = nutXoaTrang().dataset.testid!.replace('delete-page-button-', '')
    // Trang con là trang BỊ xoá; cha ở lại để topbar (badge) còn render.
    await user.click(screen.getByTestId(`create-child-button-${idCha}`))
    await screen.findByTestId('page-title-input')
    const idCon = [...document.querySelectorAll<HTMLElement>('[data-testid^="delete-page-button-"]')]
      .map((b) => b.dataset.testid!.replace('delete-page-button-', ''))
      .find((id) => id !== idCha)!
    await user.click(screen.getByTestId(`delete-page-button-${idCon}`))

    let xongDon!: (n: number) => void
    vi.mocked(xoaHetPhanHoi).mockImplementationOnce(() => new Promise<number>((r) => { xongDon = r }))
    await user.click(screen.getByTestId('open-trash-button'))
    await user.click(await screen.findByLabelText(/^Xoá vĩnh viễn/))
    await user.click(await screen.findByLabelText(/^Chắc chắn xoá vĩnh viễn/))
    await waitFor(() => expect(xoaHetPhanHoi).toHaveBeenCalledTimes(1))
    // Đóng thùng rác, mở lại trang cha để topbar (nơi in badge) render.
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByTestId('trash-overlay')).not.toBeInTheDocument())
    await user.click(screen.getByTestId(`page-toggle-${idCha}`).parentElement!.querySelector<HTMLButtonElement>('.page-button')!)
    await screen.findByTestId('nut-menu-them')

    // Poll chen giữa: server chưa dọn xong nên vẫn trả count của trang đã xoá.
    vi.mocked(layChuaXem).mockResolvedValueOnce({ [idCon]: 3 })
    document.dispatchEvent(new Event('visibilitychange'))
    await waitFor(() => expect(screen.getByTestId('nut-menu-them')).toHaveAttribute('aria-label', 'Thêm — 3 phản hồi chưa xem'))

    xongDon(3)
    await waitFor(() => expect(screen.getByTestId('nut-menu-them')).toHaveAttribute('aria-label', 'Thêm'))
  })

  it('không có khoá đồng bộ → xoá vĩnh viễn KHÔNG gọi server dọn phản hồi', async () => {
    const user = await moTrangMoi()
    await user.click(nutXoaTrang())
    await user.click(screen.getByTestId('open-trash-button'))
    await user.click(await screen.findByLabelText(/^Xoá vĩnh viễn/))
    await user.click(await screen.findByLabelText(/^Chắc chắn xoá vĩnh viễn/))
    await waitFor(() => expect(screen.queryByLabelText(/^Xoá vĩnh viễn/)).not.toBeInTheDocument())
    expect(xoaHetPhanHoi).not.toHaveBeenCalled()
  })

  it('nạp danh sách link HỎNG → xoá trang vẫn cảnh báo thay vì im lặng bỏ qua', async () => {
    // Có khoá API mà listPublicLinks vẫn hỏng: client KHÔNG biết trang nào
    // đang công khai. Im lặng bỏ qua bước thu hồi là ca tệ nhất — người dùng
    // tin đã ngưng chia sẻ trong khi link còn sống.
    localStorage.setItem(SYNC_KEY, JSON.stringify({ apiKey: 'k', deviceId: 'd', deviceLabel: null }))
    vi.mocked(listPublicLinks).mockRejectedValueOnce(new Error('HTTP 500'))
    const user = await moTrangMoi()
    await user.click(nutXoaTrang())
    await waitFor(() => {
      expect(screen.getByText(/chưa thu hồi được link công khai/i)).toBeInTheDocument()
    })
  })

  it('PATCH tiêu đề gặp 404 → gỡ trạng thái công khai, KHÔNG khoe link đã chết', async () => {
    const user = await moTrangMoi()
    await congKhai(user)
    // 404 = link đã bị thu hồi ở tab/thiết bị khác.
    vi.mocked(updatePublicLink).mockRejectedValueOnce(new PublicLinkError('không còn', 404))
    await user.type(screen.getByTestId('page-title-input'), 'abc')
    await waitFor(() => expect(updatePublicLink).toHaveBeenCalledTimes(1), { timeout: 3000 })
    // Ô URL và nút Sao chép phải biến mất — còn hiện là mời người dùng gửi đi
    // một link chết.
    await user.click(screen.getByTestId('share-button'))
    await waitFor(() => expect(screen.queryByTestId('share-url')).not.toBeInTheDocument())
  }, 10000)

  it(
    'PATCH icon gặp 404 → gỡ trạng thái công khai, KHÔNG toast (giao diện tự sửa là đủ)',
    async () => {
      // Khoá riêng cho đường ICON: test 404 sẵn có ở trên chỉ đi qua đường ĐỔI
      // TÊN — đường đó vốn đã KHÔNG toast (hienToastLoi=false trong
      // CHINH_SACH_DONG_BO), nên nó không chứng minh được điều gì cho đường
      // icon (hienToastLoi=true). Cái giữ im lặng ở đường icon CHỈ là thứ tự:
      // guard `laLinkDaBienMat(error)` phải `return` TRƯỚC khi chạm tới
      // `if (hienToastLoi) baoLoi(...)` trong `dongBoMetaLinkCongKhai`. Đảo hai
      // dòng đó (hoặc bỏ `return`) thì suite hiện có vẫn xanh — test này phải đỏ.
      const user = await moTrangMoi()
      await congKhai(user)
      vi.mocked(updatePublicLink).mockRejectedValueOnce(new PublicLinkError('không còn', 404))
      await user.click(screen.getByLabelText('Chọn icon cho trang'))
      await user.click(await screen.findByLabelText('Chọn 🔥'))
      await waitFor(() => expect(updatePublicLink).toHaveBeenCalledTimes(1), { timeout: 3000 })
      // Chờ thêm qua nhịp render của toast trước khi khẳng định KHÔNG có nó —
      // toast lỗi dùng role="alert" (ToastHost.tsx).
      await new Promise((resolve) => setTimeout(resolve, 300))
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      // Giao diện tự sửa: ô URL và công tắc phải biến mất — còn hiện là mời
      // người dùng gửi đi một link đã chết (cùng khẳng định với ca 404 đường
      // đổi tên ở trên).
      await user.click(screen.getByTestId('share-button'))
      await waitFor(() => expect(screen.queryByTestId('share-url')).not.toBeInTheDocument())
    },
    10000,
  )

  it(
    'đổi tên đang chờ debounce → xaTruocKhiTaiLai bắn PATCH NGAY, một lần, không bắn lại khi hết hạn',
    async () => {
      const user = await moTrangMoi()
      await congKhai(user)
      await user.type(screen.getByTestId('page-title-input'), 'abc')
      expect(updatePublicLink).not.toHaveBeenCalled()
      await xaTruocKhiTaiLai(500)
      expect(updatePublicLink).toHaveBeenCalledTimes(1)
      expect(vi.mocked(updatePublicLink).mock.calls[0][0]).toBe('trang-moi')
      await new Promise((resolve) => setTimeout(resolve, 1000))
      expect(updatePublicLink).toHaveBeenCalledTimes(1)
    },
    10000,
  )

  it(
    'thu hồi qua popover trong lúc debounce PATCH đang chờ → huỷ timer, KHÔNG bắn PATCH',
    async () => {
      const user = await moTrangMoi()
      await congKhai(user)
      await user.type(screen.getByTestId('page-title-input'), 'abc')
      // Thu hồi TAY qua popover (khác nhánh xoá trang) khi debounce còn treo.
      await user.click(screen.getByTestId('share-button'))
      await user.click(screen.getByTestId('share-toggle'))
      await waitFor(() => expect(revokePublicLink).toHaveBeenCalledWith('trang-moi'))
      await new Promise((resolve) => setTimeout(resolve, 1000))
      expect(updatePublicLink).not.toHaveBeenCalled()
    },
    10000,
  )

  it(
    'xoá trang trong lúc debounce PATCH đang chờ → huỷ timer, KHÔNG bắn PATCH cho slug đã revoke',
    async () => {
      const user = await moTrangMoi()
      await congKhai(user)
      await user.type(screen.getByTestId('page-title-input'), 'abc')
      // Xoá ngay khi debounce còn đang treo (chưa qua 800ms).
      await user.click(nutXoaTrang())
      await waitFor(() => expect(revokePublicLink).toHaveBeenCalledWith('trang-moi'))
      // Chờ qua hẳn trần debounce — nếu timer không bị huỷ khi xoá, PATCH sẽ
      // bắn trễ cho slug đã thu hồi.
      await new Promise((resolve) => setTimeout(resolve, 1000))
      expect(updatePublicLink).not.toHaveBeenCalled()
    },
    10000,
  )

  it(
    'PATCH icon hỏng vì khoá hết hạn → toast nói rõ khoá, không phải câu chung',
    async () => {
      const user = await moTrangMoi()
      await congKhai(user)
      vi.mocked(updatePublicLink).mockRejectedValueOnce(
        new PublicLinkError('Khoá API không còn hợp lệ — hãy tạo khoá mới ở mục Đồng bộ.', 401),
      )
      await user.click(screen.getByLabelText('Chọn icon cho trang'))
      await user.click(await screen.findByLabelText('Chọn 🔥'))
      await waitFor(() => {
        expect(screen.getByText(/khoá api không còn hợp lệ/i)).toBeInTheDocument()
      })
    },
    10000,
  )

  it(
    'PATCH của đường ĐỔI TÊN hỏng → KHÔNG toast (gõ từng phím, lệch meta chỉ là thẩm mỹ)',
    async () => {
      const user = await moTrangMoi()
      await congKhai(user)
      vi.mocked(updatePublicLink).mockRejectedValueOnce(new Error('offline'))
      const canhBao = vi.spyOn(console, 'warn').mockImplementation(() => {})
      try {
        await user.type(screen.getByTestId('page-title-input'), 'abc')
        await waitFor(() => expect(updatePublicLink).toHaveBeenCalledTimes(1), { timeout: 3000 })
        // Chờ thêm qua nhịp render của toast trước khi khẳng định KHÔNG có nó.
        await new Promise((resolve) => setTimeout(resolve, 300))
        expect(screen.queryByText(/không cập nhật được icon/i)).not.toBeInTheDocument()
      } finally {
        canhBao.mockRestore()
      }
    },
    10000,
  )
})
