import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import 'fake-indexeddb/auto' // vá indexedDB toàn cục cho jsdom — xem docManager.test.ts
import App from './App'
import * as Y from 'yjs'
import { openDoc } from './collab/docManager'
import { listPages, listCategories, softDeletePageTree, upsertPageMeta } from './collab/workspace'
import { demMucBiBo, parseCauHinhCot } from './blocknote/cot/cotModel'
import { THONG_DIEP_BI_KHOA } from './components/CauHinhCotPanel'
import { resetConnectionForTest, markQuaTran } from './collab/connection'
import { clearApiKey, updateSyncSettings } from './sync/syncStore'
import { NGUOI_DUNG_KEY, xoaCacheNguoiDung } from './sync/nguoiDungStore'
import { THEME_STORAGE_KEY } from './theme/themePreference'
import { installBlocknotePolyfills, installDefaultMatchMedia } from './test/blocknoteJsdomPolyfills'
import { getPageLinkContext } from './blocknote/pageLinkBridge'
import { KHOA_THIET_BI_CHO, THAM_SO_THIET_BI } from './share/thietBiCho'

// Cùng mock tối thiểu đã dùng ở docManager.test.ts/hooks.test.tsx:
// PHẦN LỚN test dưới đây không set apiKey nên `getCollabSocket()` luôn trả
// null (không key = không provider) — mock chỉ để module import được, không
// có provider thật nào được dựng. Nhóm test "đã chạm trần" là NGOẠI LỆ — chúng set apiKey nên `useWorkspace()` dựng provider giả
// này thật; `on()`/`off()` (waitProviderSynced ở appShell/useDonThungRac.ts gọi cả hai) phải có
// mặt dù không test nào assert qua chúng, nếu không `new Promise(...)` bên
// trong `waitProviderSynced` ném `TypeError` ngay lập tức (rơi vào catch
// console.error của effect purge thùng rác — không làm đỏ test, nhưng ồn log
// vô ích và che một lỗi thật nếu sau này thật sự có).
vi.mock('@hocuspocus/provider', () => ({
  HocuspocusProviderWebsocket: class {
    on() {}
    destroy() {}
  },
  HocuspocusProvider: class {
    opts: Record<string, unknown>
    attached = false
    destroyed = false
    synced = false
    constructor(opts: Record<string, unknown>) {
      this.opts = opts
    }
    attach() {
      this.attached = true
    }
    destroy() {
      this.destroyed = true
    }
    on() {}
    off() {}
  },
}))

// jsdom không vẽ canvas, thư viện đọc window lúc import — mock để App test
// mở được dialog đồ thị. Ghi lại props (qua vi.hoisted vì factory vi.mock chạy
// lúc import App, TRƯỚC khi các khai báo top-level của file này được gán) để
// gọi được `onNodeClick`: nếu không có mock này thì không ca test nào đi qua
// đường bấm node → App điều hướng. forwardRef vì DoThiCanvas thật truyền ref.
const doThiMock = vi.hoisted(() => ({ props: [] as Record<string, unknown>[] }))
vi.mock('react-force-graph-2d', async () => {
  const { forwardRef } = await import('react')
  return {
    default: forwardRef((props: Record<string, unknown>, _ref: unknown) => {
      doThiMock.props.push(props)
      return <div data-testid="force-graph-mock" />
    }),
  }
})

// Proves the lazy `DuyetThietBi` chunk is genuinely
// never REQUESTED (not just never rendered) when there is no `?thietBi=` and
// no pending sessionStorage record. Delegates to the real module via
// `vi.importActual` so every OTHER test in this file still gets the real
// component transparently; only `taiThietBiSpy` observes whether it loaded.
const { taiThietBiSpy } = vi.hoisted(() => ({ taiThietBiSpy: vi.fn() }))
vi.mock('./components/DuyetThietBi', async () => {
  taiThietBiSpy()
  return await vi.importActual<typeof import('./components/DuyetThietBi')>('./components/DuyetThietBi')
})

installBlocknotePolyfills()
installDefaultMatchMedia()

/**
 * `workspace` (Y.Doc tên cố định 'workspace', xem docManager.ts) được TÁI SỬ
 * DỤNG giữa mọi test trong file này — khác các test docManager/hooks vốn đặt
 * tên doc riêng mỗi test để né va chạm. Xoá hẳn IndexedDB của nó trước mỗi
 * test (sau khi `cleanup()` toàn cục ở `test/setup.ts` đã unmount App của test
 * trước — effect cleanup của `useWorkspace` đã release ref) để mỗi test bắt
 * đầu từ một workspace HOÀN TOÀN RỖNG, không thấy trang do test trước tạo ra.
 */
async function resetWorkspaceIndexedDb(): Promise<void> {
  await new Promise<void>((resolve) => {
    const req = indexedDB.deleteDatabase('notion-test:workspace')
    req.onsuccess = () => resolve()
    req.onerror = () => resolve()
    req.onblocked = () => resolve()
  })
}

beforeEach(async () => {
  // Mảng dùng chung cả file: ca nào đọc `.at(-1)` mà quên dọn sẽ thấy props
  // của ca TRƯỚC và xanh nhầm.
  doThiMock.props.length = 0
  localStorage.clear()
  sessionStorage.clear()
  history.replaceState(null, '', '/') // mỗi test bắt đầu với URL sạch, không dính ?page của test trước
  resetConnectionForTest()
  await resetWorkspaceIndexedDb()
})

/**
 * Trạng thái "workspace đã mở xong, chưa có trang nào" — tín hiệu app sẵn sàng
 * thao tác. Trạng thái rỗng gồm tiêu đề + mô tả (xem EmptyState.tsx) —
 * chờ riêng tiêu đề là đủ, hàm này chỉ dùng để ĐỒNG BỘ chứ không khẳng định
 * nội dung.
 */
async function waitForEmptyWorkspace() {
  await screen.findByText('Chưa có trang nào')
}

describe('App', () => {
  it('hiển thị sidebar rỗng + "Đang nạp…" ngay khi mount, rồi chuyển sang trạng thái sẵn sàng', async () => {
    render(<App />)
    expect(screen.getByTestId('sidebar')).toBeInTheDocument()
    // Không assert "Đang nạp…" có mặt: effect mở doc (fake-indexeddb) có thể
    // hoàn tất trước khi assertion này chạy tới trên máy nhanh — assertion
    // KHÔNG được hứa hẹn timing của một tick React. Tín hiệu chắc chắn duy nhất
    // là trạng thái CUỐI: workspace mở xong, không có trang nào.
    await waitForEmptyWorkspace()
  })

  it('click nút tạo trang mới: trang "Trang mới" xuất hiện trong sidebar và trở thành active', async () => {
    const user = userEvent.setup()
    render(<App />)
    await waitForEmptyWorkspace()

    await user.click(screen.getByTestId('create-page-button'))

    const sidebar = screen.getByTestId('sidebar')
    expect(await within(sidebar).findByText('Trang mới')).toBeInTheDocument()
    expect(screen.getByTestId('page-title-input')).toHaveValue('Trang mới')
  })

  it('sửa tiêu đề trang qua input: ghi ngay (controlled), không cần blur', async () => {
    render(<App />)
    await waitForEmptyWorkspace()
    await userEvent.setup().click(screen.getByTestId('create-page-button'))
    const titleInput = await screen.findByTestId('page-title-input')

    fireEvent.change(titleInput, { target: { value: 'Trang đã đổi tên' } })

    expect(screen.getByTestId('page-title-input')).toHaveValue('Trang đã đổi tên')
    expect(within(screen.getByTestId('sidebar')).getByText('Trang đã đổi tên')).toBeInTheDocument()
  })

  it('xoá trang: sidebar rỗng lại, toast "Hoàn tác" xuất hiện, bấm Hoàn tác trả trang về đúng tiêu đề cũ', async () => {
    const user = userEvent.setup()
    render(<App />)
    await waitForEmptyWorkspace()
    await user.click(screen.getByTestId('create-page-button'))
    const titleInput = await screen.findByTestId('page-title-input')
    fireEvent.change(titleInput, { target: { value: 'Trang cần xoá' } })
    await waitFor(() => expect(within(screen.getByTestId('sidebar')).getByText('Trang cần xoá')).toBeInTheDocument())

    const deleteButton = document.querySelector<HTMLButtonElement>('[data-testid^="delete-page-button-"]')!
    await user.click(deleteButton)

    await waitForEmptyWorkspace()
    const undoButton = await screen.findByRole('button', { name: 'Hoàn tác' })
    await user.click(undoButton)

    expect(await within(screen.getByTestId('sidebar')).findByText('Trang cần xoá')).toBeInTheDocument()
  })

  it('xoá trang là xoá MỀM: biến khỏi sidebar nhưng meta còn lại với deletedAt', async () => {
    const user = userEvent.setup()
    render(<App />)
    await waitForEmptyWorkspace()
    await user.click(screen.getByTestId('create-page-button'))
    await screen.findByTestId('page-title-input')

    const deleteButton = document.querySelector<HTMLButtonElement>('[data-testid^="delete-page-button-"]')!
    await user.click(deleteButton)
    await waitForEmptyWorkspace()

    // Soi thẳng Y.Doc dùng chung (openDoc refcount cùng instance 'workspace') —
    // không mock workspace.ts: khẳng định meta CÒN, chỉ mang dấu xoá mềm.
    const h = openDoc('workspace')
    try {
      const metas = listPages(h.doc)
      expect(metas).toHaveLength(1)
      expect(metas[0].deletedAt).toBeDefined()
      // (nút "Thùng rác (1)" ở sidebar không được assert ở đây)
    } finally {
      h.release()
    }
  })

  it('xoá trang cuối cùng không throw lỗi, app vẫn render được (workspace rỗng có xử lý)', async () => {
    const user = userEvent.setup()
    render(<App />)
    await waitForEmptyWorkspace()
    await user.click(screen.getByTestId('create-page-button'))
    await screen.findByTestId('page-title-input')

    const deleteButton = document.querySelector<HTMLButtonElement>('[data-testid^="delete-page-button-"]')!
    await user.click(deleteButton)

    await waitForEmptyWorkspace()
    expect(within(screen.getByTestId('sidebar')).queryAllByRole('listitem')).toHaveLength(0)
  })

  it('gõ nhãn ở trang → chip hiện; bấm chip → sidebar chuyển sang "Đang lọc"; ✕ → về tab nhóm', async () => {
    const user = userEvent.setup()
    render(<App />)
    await waitForEmptyWorkspace()
    await user.click(screen.getByTestId('create-page-button'))
    await screen.findByTestId('page-title-input')

    await user.type(await screen.findByTestId('nhan-nhap'), 'Kế hoạch{Enter}')
    expect(await screen.findByTestId('nhan-chip-0')).toHaveTextContent('Kế hoạch')
    await user.click(screen.getByTestId('nhan-chip-0'))
    expect(screen.getByTestId('loc-nhan-bar')).toHaveTextContent('Đang lọc #Kế hoạch · 1 trang')
    await user.click(screen.getByTestId('loc-nhan-bo'))
    expect(screen.queryByTestId('loc-nhan-bar')).not.toBeInTheDocument()
    expect(screen.getByTestId('category-picker-button')).toBeInTheDocument()
  })

  it('gỡ nhãn đang lọc bằng ✕ trên chip rồi gõ lại CÙNG TÊN → không tự hồi sinh chế độ lọc', async () => {
    const user = userEvent.setup()
    render(<App />)
    await waitForEmptyWorkspace()
    await user.click(screen.getByTestId('create-page-button'))
    await screen.findByTestId('page-title-input')

    await user.type(await screen.findByTestId('nhan-nhap'), 'Blog{Enter}')
    await user.click(await screen.findByTestId('nhan-chip-0'))
    expect(screen.getByTestId('loc-nhan-bar')).toHaveTextContent('Đang lọc #Blog · 1 trang')

    // Gỡ hẳn nhãn (không phải bấm ✕ của thanh lọc) — nhãn biến mất khỏi trang,
    // nhanLocHieuLuc rơi về null nhưng nhanDangLoc (state thô) từng đứng yên.
    await user.click(screen.getByTestId('nhan-go-0'))
    expect(screen.queryByTestId('loc-nhan-bar')).not.toBeInTheDocument()

    // Gõ lại nhãn TRÙNG TÊN — nếu state lọc cũ còn sống, thanh "Đang lọc" sẽ tự
    // hiện lại dù người dùng chưa hề bấm chip lần nữa.
    await user.type(await screen.findByTestId('nhan-nhap'), 'Blog{Enter}')
    expect(await screen.findByTestId('nhan-chip-0')).toHaveTextContent('Blog')
    expect(screen.queryByTestId('loc-nhan-bar')).not.toBeInTheDocument()
  })

  it('đang lọc nhãn, bấm node của trang KHÔNG mang nhãn → mở trang đó và GỠ lọc, không mất dấu trang vừa mở', async () => {
    // WHY: đồ thị hiển thị TOÀN kho, bỏ qua bộ lọc nhãn, nên nó là UI đầu tiên
    // bấm thẳng được vào một trang đang bị lọc ẩn. Không gỡ lọc thì trang mở ra
    // nhưng biến mất khỏi sidebar — đúng triệu chứng mà handleSelectPage đã xử
    // lý cho tab nhóm.
    const user = userEvent.setup()
    render(<App />)
    await waitForEmptyWorkspace()

    await user.click(screen.getByTestId('create-page-button'))
    fireEvent.change(await screen.findByTestId('page-title-input'), { target: { value: 'Đích' } })
    await user.click(screen.getByTestId('create-page-button'))
    fireEvent.change(await screen.findByTestId('page-title-input'), { target: { value: 'Nguồn' } })
    await user.type(await screen.findByTestId('nhan-nhap'), 'Blog{Enter}')
    await user.click(await screen.findByTestId('nhan-chip-0'))
    expect(screen.getByTestId('loc-nhan-bar')).toHaveTextContent('Đang lọc #Blog')

    // Chỉ mục lienKet vốn sinh từ nội dung trang; ở tầng App chỉ cần meta có
    // cạnh để đồ thị dựng được node đích.
    const h = openDoc('workspace')
    const dich = listPages(h.doc).find((p) => p.title === 'Đích')!
    const nguon = listPages(h.doc).find((p) => p.title === 'Nguồn')!
    await act(async () => { upsertPageMeta(h.doc, { ...nguon, lienKet: [dich.id] }) })
    h.release()
    expect(within(screen.getByTestId('sidebar')).queryByText('Đích')).not.toBeInTheDocument()

    await user.click(screen.getByTestId('do-thi-button'))
    await screen.findByTestId('force-graph-mock')
    await act(async () => {
      ;(doThiMock.props.at(-1)!.onNodeClick as (n: { id: string }) => void)({ id: dich.id })
    })
    // Click now only focuses the node; opening the page goes through the preview card.
    await user.click(await screen.findByTestId('do-thi-mo-trang'))

    await waitFor(() => expect(screen.queryByTestId('do-thi-dialog')).not.toBeInTheDocument())
    expect(screen.queryByTestId('loc-nhan-bar')).not.toBeInTheDocument()
    expect(within(screen.getByTestId('sidebar')).getByText('Đích')).toBeInTheDocument()
    expect(screen.getByTestId('page-title-input')).toHaveValue('Đích')
  })

  it('đồ thị: "Quanh trang đang mở" chỉ giữ trang đang mở và láng giềng của nó', async () => {
    const user = userEvent.setup()
    render(<App />)
    await waitForEmptyWorkspace()

    for (const ten of ['Trang A', 'Trang B', 'Trang C', 'Trang D']) {
      await user.click(screen.getByTestId('create-page-button'))
      fireEvent.change(await screen.findByTestId('page-title-input'), { target: { value: ten } })
    }
    const h = openDoc('workspace')
    const theoTen = (ten: string) => listPages(h.doc).find((p) => p.title === ten)!
    const [a, b, c, d] = ['Trang A', 'Trang B', 'Trang C', 'Trang D'].map(theoTen)
    await act(async () => {
      upsertPageMeta(h.doc, { ...a, lienKet: [b.id] })
      upsertPageMeta(h.doc, { ...c, lienKet: [d.id] })
    })
    h.release()

    await user.click(within(screen.getByTestId('sidebar')).getByText('Trang A'))
    await user.click(screen.getByTestId('do-thi-button'))
    await screen.findByTestId('force-graph-mock', {}, { timeout: 5000 })
    await user.click(screen.getByRole('button', { name: 'Quanh trang đang mở' }))
    await waitFor(() => {
      const ids = (doThiMock.props.at(-1)!.graphData as { nodes: { id: string }[] }).nodes.map((n) => n.id).sort()
      expect(ids).toEqual([a.id, b.id].sort())
    })
  })

  it('đang lọc nhãn, bấm node của trang CÓ mang nhãn đó (khác hoa/thường) → GIỮ nguyên bộ lọc', async () => {
    // WHY: nhánh đối chứng của ca trên. Không có nó thì `setNhanDangLoc(null)`
    // vô điều kiện cũng xanh — đã đo — và phép so chuẩn hoá `khoaNhan(...)`
    // cũng không được chứng minh (so `===` thô từng lọt).
    const user = userEvent.setup()
    render(<App />)
    await waitForEmptyWorkspace()

    await user.click(screen.getByTestId('create-page-button'))
    fireEvent.change(await screen.findByTestId('page-title-input'), { target: { value: 'Đích' } })
    await user.type(await screen.findByTestId('nhan-nhap'), 'blog{Enter}') // thường
    await user.click(screen.getByTestId('create-page-button'))
    fireEvent.change(await screen.findByTestId('page-title-input'), { target: { value: 'Nguồn' } })
    await user.type(await screen.findByTestId('nhan-nhap'), 'Blog{Enter}') // HOA
    await user.click(await screen.findByTestId('nhan-chip-0'))
    expect(screen.getByTestId('loc-nhan-bar')).toHaveTextContent('Đang lọc #Blog · 2 trang')

    const h = openDoc('workspace')
    const dich = listPages(h.doc).find((p) => p.title === 'Đích')!
    const nguon = listPages(h.doc).find((p) => p.title === 'Nguồn')!
    await act(async () => { upsertPageMeta(h.doc, { ...nguon, lienKet: [dich.id] }) })
    h.release()

    await user.click(screen.getByTestId('do-thi-button'))
    await screen.findByTestId('force-graph-mock')
    await act(async () => {
      ;(doThiMock.props.at(-1)!.onNodeClick as (n: { id: string }) => void)({ id: dich.id })
    })
    // Click now only focuses the node; opening the page goes through the preview card.
    await user.click(await screen.findByTestId('do-thi-mo-trang'))

    await waitFor(() => expect(screen.queryByTestId('do-thi-dialog')).not.toBeInTheDocument())
    // Trang đích mang nhãn 'blog' — cùng nhãn đang lọc theo khoaNhan, nên bộ
    // lọc không có lý do gì để bị gỡ.
    expect(screen.getByTestId('loc-nhan-bar')).toHaveTextContent('Đang lọc #Blog')
    expect(screen.getByTestId('page-title-input')).toHaveValue('Đích')
  })

  it('bấm link @trang tới trang KHÔNG mang nhãn đang lọc → gỡ lọc như mọi đường điều hướng khác', async () => {
    // WHY: `setPageLinkContext({ navigate })` nằm trong effect deps [workspace]
    // nên bridge giữ đúng MỘT bản `handleSelectPage` chụp từ lúc workspace sẵn
    // sàng — khi đó chưa lọc gì, `nhanLocHieuLuc` trong closure là null nên
    // nhánh gỡ lọc KHÔNG BAO GIỜ chạy: trang mở ra mà biến mất khỏi sidebar,
    // đúng triệu chứng gỡ lọc nhưng qua đường @trang.
    const user = userEvent.setup()
    render(<App />)
    await waitForEmptyWorkspace()

    await user.click(screen.getByTestId('create-page-button'))
    fireEvent.change(await screen.findByTestId('page-title-input'), { target: { value: 'Đích' } })
    await user.click(screen.getByTestId('create-page-button'))
    fireEvent.change(await screen.findByTestId('page-title-input'), { target: { value: 'Nguồn' } })
    await user.type(await screen.findByTestId('nhan-nhap'), 'Blog{Enter}')
    await user.click(await screen.findByTestId('nhan-chip-0'))
    expect(screen.getByTestId('loc-nhan-bar')).toHaveTextContent('Đang lọc #Blog · 1 trang')

    const h = openDoc('workspace')
    const dich = listPages(h.doc).find((p) => p.title === 'Đích')!
    h.release()

    // Đúng thứ inline content pageLink gọi khi người dùng bấm một @trang.
    await act(async () => { getPageLinkContext()!.navigate(dich.id) })

    expect(screen.getByTestId('page-title-input')).toHaveValue('Đích')
    expect(screen.queryByTestId('loc-nhan-bar')).not.toBeInTheDocument()
    expect(within(screen.getByTestId('sidebar')).getByText('Đích')).toBeInTheDocument()
  })

  it('nút Đồ thị ở hàng công cụ mở dialog toàn màn; kho rỗng hiện chữ "Chưa có liên kết"; Esc đóng', async () => {
    const user = userEvent.setup()
    render(<App />)
    await waitForEmptyWorkspace()
    await user.click(screen.getByTestId('do-thi-button'))
    expect(screen.getByTestId('do-thi-dialog')).toBeInTheDocument()
    expect(screen.getByText('Chưa có liên kết nào giữa các trang')).toBeInTheDocument()
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByTestId('do-thi-dialog')).not.toBeInTheDocument())
  })
})

describe('Ctrl+K mở SearchModal (đấu nối App — P4b)', () => {
  it('bấm Ctrl+K mở modal, bấm lần nữa đóng (toggle)', async () => {
    render(<App />)
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
    expect(await screen.findByRole('dialog', { name: 'Tìm kiếm trang' })).toBeInTheDocument()
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
    expect(screen.queryByRole('dialog', { name: 'Tìm kiếm trang' })).toBeNull()
  })
})

describe('Toggle theme ở footer Sidebar (đấu nối App — P4b)', () => {
  // `data-theme` sống trên <html>, ngoài phạm vi RTL cleanup giữa các test
  // trong CÙNG file (jsdom môi trường dùng chung theo file, không theo test) —
  // phải tự dọn để không rò sang test khác.
  afterAll(() => {
    document.documentElement.removeAttribute('data-theme')
  })

  it('nút theme-toggle-button xuất hiện trong footer Sidebar, bấm một lần xoay system → light', async () => {
    const user = userEvent.setup()
    render(<App />)

    const button = screen.getByTestId('theme-toggle-button')
    expect(document.documentElement.getAttribute('data-theme')).toBeNull()

    await user.click(button)

    expect(document.documentElement.getAttribute('data-theme')).toBe('light')
  })
})

// ---------------------------------------------------------------------------
// Cụm "đổi prefers-color-scheme khi app đang mở" cần Editor THẬT mount qua
// App để chốt "không cần reload": không liên quan CRDT/editor content, thuần
// ThemeProvider+BlockNote đồng bộ theme khi app đang sống.
// ---------------------------------------------------------------------------
describe('đổi prefers-color-scheme khi app đang mở', () => {
  // KHÔNG dùng `installDefaultMatchMedia()`: bản đó có listener no-op nên
  // không bắn được sự kiện 'change'. Bản dưới đây `matches` là GETTER đọc biến
  // closure, nên `setPrefersDark()` đổi được cả giá trị lẫn bắn listener, và
  // `removeEventListener` gỡ THẬT — cần thiết để test rò rỉ listener có nghĩa.
  const darkListeners = new Set<(event: MediaQueryListEvent) => void>()
  let prefersDark = false
  let originalMatchMedia: typeof window.matchMedia

  beforeAll(() => {
    originalMatchMedia = window.matchMedia
    window.matchMedia = ((query: string) =>
      ({
        get matches() {
          return query.includes('dark') ? prefersDark : false
        },
        media: query,
        onchange: null,
        addEventListener: (type: string, listener: (event: MediaQueryListEvent) => void) => {
          if (type === 'change') darkListeners.add(listener)
        },
        removeEventListener: (type: string, listener: (event: MediaQueryListEvent) => void) => {
          if (type === 'change') darkListeners.delete(listener)
        },
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => false,
      }) as unknown as MediaQueryList) as typeof window.matchMedia
  })
  afterAll(() => {
    window.matchMedia = originalMatchMedia
  })
  beforeEach(() => {
    prefersDark = false
    darkListeners.clear()
  })

  function setPrefersDark(next: boolean) {
    prefersDark = next
    for (const listener of Array.from(darkListeners)) {
      listener({ matches: next } as MediaQueryListEvent)
    }
  }

  /** Vùng soạn thảo THẬT (duy nhất) của BlockNote — chờ chunk Editor `lazy()` nạp xong. */
  async function findEditable(): Promise<HTMLElement> {
    return await waitFor(
      () => {
        const editables = document.querySelectorAll<HTMLElement>('[contenteditable="true"]')
        expect(editables).toHaveLength(1)
        return editables[0]
      },
      { timeout: 5000 },
    )
  }

  it('đổi qua lại sáng/tối nhiều lần: BlockNote đổi theme tại chỗ, editor không remount', async () => {
    const user = userEvent.setup()
    render(<App />)
    await waitForEmptyWorkspace()
    await user.click(screen.getByTestId('create-page-button'))

    const editable = await findEditable()
    const colorScheme = () => document.querySelector('.bn-container')?.getAttribute('data-color-scheme')
    expect(colorScheme()).toBe('light')

    for (const dark of [true, false, true]) {
      setPrefersDark(dark)
      await waitFor(() => expect(colorScheme()).toBe(dark ? 'dark' : 'light'))
      // "Không cần reload": CÙNG một phần tử contenteditable, không phải một
      // editor mới được dựng lại.
      expect(await findEditable()).toBe(editable)
    }
  })

  it('không rò rỉ listener matchMedia sau khi App unmount', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const user = userEvent.setup()
    const { unmount } = render(<App />)
    await waitForEmptyWorkspace()
    await user.click(screen.getByTestId('create-page-button'))
    await findEditable()
    expect(darkListeners.size).toBeGreaterThan(0)

    unmount()
    expect(darkListeners.size, 'unmount phải gỡ hết listener matchMedia').toBe(0)

    // Nếu listener còn sót, lời gọi này setState trên component đã unmount và
    // React ghi thẳng ra console.error.
    setPrefersDark(true)
    expect(errorSpy).not.toHaveBeenCalled()
    errorSpy.mockRestore()
  })

  it('pref lưu "dark" thắng OS đang sáng: BlockNote vẫn tối', async () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'dark')
    setPrefersDark(false)
    const user = userEvent.setup()
    try {
      render(<App />)
      await waitForEmptyWorkspace()
      await user.click(screen.getByTestId('create-page-button'))
      await findEditable()

      expect(document.querySelector('.bn-container')?.getAttribute('data-color-scheme')).toBe('dark')
    } finally {
      localStorage.removeItem(THEME_STORAGE_KEY)
    }
  })
})

// ---------------------------------------------------------------------------
// Chỗ NỐI giữa dialog chọn mẫu và Editor chỉ tồn tại ở `handleCreatePage`
// (App.tsx). Ba mảnh đều đã có test riêng — `templatePending.test.ts` (hàm cầu
// nối thuần), `Editor.test.tsx` (áp template với pending ĐÃ set sẵn khớp
// pageId), `TemplatePickerDialog.test.tsx` (UI dialog với `onPick` là mock
// trần) — nhưng không cái nào chạy qua chính chỗ nối, nên cả ba xanh mà đường
// dây vẫn có thể đứt.
//
// Sức mạnh của test này đã ĐO bằng đột biến, không phải phỏng đoán:
//   - bỏ hẳn lời gọi `setPendingTemplate` → ĐỎ (đúng thứ nó sinh ra để canh);
//   - đảo `setPendingTemplate` xuống sau `setActivePageId` → VẪN XANH, vì React
//     gộp cập nhật trong cùng handler nên Editor chỉ mount sau khi cả hai dòng
//     đã chạy. Thứ tự đó KHÔNG được test này canh — đừng ghi công cho nó.
// ---------------------------------------------------------------------------
describe('tạo trang từ mẫu (chỗ nối App ↔ Editor)', () => {
  it('chọn mẫu "Báo giá chi tiết" → trang mới mang tên VÀ nội dung của mẫu', async () => {
    const user = userEvent.setup()
    render(<App />)
    await waitForEmptyWorkspace()

    await user.click(screen.getByTestId('create-from-template-button'))
    await user.click(await screen.findByTestId('template-option-bao-gia'))

    // Tên lấy từ mẫu: chứng minh `getTemplate` đã chạy trong `handleCreatePage`.
    expect(await screen.findByTestId('page-title-input')).toHaveValue('Báo giá chi tiết')
    // Còn ĐÂY mới là thứ khoá đúng thứ tự hai dòng nói trên: block của mẫu đã
    // thực sự được áp vào editor, không phải một trang trắng mang tên đẹp.
    // Tín hiệu là `doc-hero` — block MỞ ĐẦU của mọi mẫu trừ Learn, bất biến mà
    // `registry.test.ts` khoá; ví dụ `quote-subtotal` của block báo giá
    // chuyên biệt, thứ không mẫu nào còn sinh ra.
    expect(await screen.findByTestId('doc-hero', undefined, { timeout: 5000 })).toBeInTheDocument()
  })

  it('tạo trang từ mẫu KHI ĐANG MỞ một trang khác: nội dung mẫu vẫn vào đúng trang', async () => {
    const user = userEvent.setup()
    render(<App />)
    await waitForEmptyWorkspace()

    // ĐIỀU KIỆN TÁI HIỆN, đừng gỡ: phải có sẵn một trang đang mở. `usePageDoc`
    // mở doc trong effect nên doc của trang MỚI luôn tới chậm hơn
    // `activePageId` đúng một render; trong lượt đó Editor đã remount theo id
    // mới nhưng `collab.doc` vẫn là doc trang CŨ. Khi workspace rỗng
    // (`collab === null`) không có doc cũ nào để ghi nhầm — nên ca đó, ca duy
    // nhất test trên phủ, không bao giờ đỏ dù đường dây đứt.
    await user.click(screen.getByTestId('create-page-button'))
    await waitFor(
      () => expect(document.querySelectorAll('[contenteditable="true"]')).toHaveLength(1),
      { timeout: 5000 },
    )

    await user.click(screen.getByTestId('create-from-template-button'))
    await user.click(await screen.findByTestId('template-option-bao-gia'))

    expect(await screen.findByTestId('page-title-input')).toHaveValue('Báo giá chi tiết')
    expect(await screen.findByTestId('doc-hero', undefined, { timeout: 5000 })).toBeInTheDocument()
  })

  it('nút "Từ mẫu" đóng drawer mobile trước khi mở dialog', async () => {
    const user = userEvent.setup()
    render(<App />)
    await waitForEmptyWorkspace()
    await user.click(screen.getByTestId('mobile-menu-button'))
    expect(screen.getByTestId('sidebar')).toHaveClass('mobile-open')

    await user.click(screen.getByTestId('create-from-template-button'))

    // Drawer (z-100) và backdrop (z-95) nằm TRÊN dialog nếu không đóng — đúng
    // cái bẫy đã cắn dự án một lần, xem ghi chú ở App.css.
    expect(screen.getByTestId('sidebar')).not.toHaveClass('mobile-open')
    expect(await screen.findByTestId('template-picker')).toBeInTheDocument()
  })

  it('trang tạo từ mẫu bật sẵn kiểu tài liệu — chia sẻ ra là thấy ngay', async () => {
    const user = userEvent.setup()
    render(<App />)
    await waitForEmptyWorkspace()

    await user.click(screen.getByTestId('create-from-template-button'))
    await user.click(await screen.findByTestId('template-option-bao-gia'))
    await screen.findByTestId('page-title-input')

    const h = openDoc('workspace')
    try {
      expect(listPages(h.doc).find((p) => p.title === 'Báo giá chi tiết')?.layout).toBe('doc')
    } finally {
      h.release()
    }
  })

  it('trang từ mẫu Learn mang nhãn learn (để /dubbing liệt kê); mẫu khác không nhãn', async () => {
    const user = userEvent.setup()
    render(<App />)
    await waitForEmptyWorkspace()

    await user.click(screen.getByTestId('create-from-template-button'))
    await user.click(await screen.findByTestId('template-option-learn'))
    await screen.findByTestId('page-title-input')
    await user.click(screen.getByTestId('create-from-template-button'))
    await user.click(await screen.findByTestId('template-option-bao-gia'))
    await waitFor(() => expect(screen.getByTestId('page-title-input')).toHaveValue('Báo giá chi tiết'))

    const h = openDoc('workspace')
    try {
      const pages = listPages(h.doc)
      expect(pages.find((p) => p.title === 'Learn — video YouTube')?.nhan).toEqual(['learn'])
      expect(pages.find((p) => p.title === 'Báo giá chi tiết')?.nhan).toBeUndefined()
    } finally {
      h.release()
    }
  })

  it('trang trống tạo bằng nút thường KHÔNG bị gán kiểu trình bày', async () => {
    // Ca đối chứng của ca ngay trên, và là ca duy nhất bắt được lỗi "gán 'doc'
    // cho mọi trang mới". Kiểu trình bày của một trang do người dùng tự chọn;
    // chỉ mẫu — thứ đã được thiết kế cho kiểu tài liệu — mới được khai hộ.
    //
    // Đường chèn-mẫu-vào-trang-ĐANG-MỞ (slash menu) không có ca riêng ở đây vì
    // nó gọi thẳng `editor.insertBlocks` và không chạm page meta được:
    // `slashMenuItems.test.ts` đã khoá rằng onItemClick chỉ làm đúng việc đó.
    const user = userEvent.setup()
    render(<App />)
    await waitForEmptyWorkspace()

    await user.click(screen.getByTestId('create-page-button'))
    await screen.findByTestId('page-title-input')

    const h = openDoc('workspace')
    try {
      expect(listPages(h.doc)[0].layout).toBeUndefined()
    } finally {
      h.release()
    }
  })
})

describe('luật tô màu ô trong bảng (chỗ nối App ↔ bảng chia sẻ)', () => {
  it('thêm luật trong bảng chia sẻ ghi thẳng vào workspace doc của trang', async () => {
    const user = userEvent.setup()
    render(<App />)
    await waitForEmptyWorkspace()

    await user.click(screen.getByTestId('create-page-button'))
    await screen.findByTestId('page-title-input')
    await user.click(screen.getByTestId('share-button'))
    await user.click(screen.getByTestId('cot-them-luat'))

    const h = openDoc('workspace')
    try {
      // Đọc qua `parseCauHinhCot` chứ không so chuỗi JSON thô: hình dạng chuỗi
      // là chuyện của `serializeCauHinhCot`, thứ cần khoá ở đây là luật đã tới
      // được CRDT.
      expect(parseCauHinhCot(listPages(h.doc)[0].cauHinhCot).luat).toHaveLength(1)
    } finally {
      h.release()
    }
  })

  // Trang chưa từng công khai vẫn phải khai được luật: màu áp ngay lúc soạn
  // riêng tư, không đợi có link.
  it('bảng chia sẻ của trang riêng tư vẫn có panel khai luật', async () => {
    const user = userEvent.setup()
    render(<App />)
    await waitForEmptyWorkspace()

    await user.click(screen.getByTestId('create-page-button'))
    await screen.findByTestId('page-title-input')
    await user.click(screen.getByTestId('share-button'))

    expect(screen.getByTestId('cot-panel')).toBeInTheDocument()
    expect(screen.queryByTestId('share-url')).toBeNull()
  })
})

// Từng lớp đã có test riêng (`demMucBiBo` ở cotModel, `setCauHinhCot` ở
// workspace, prop `biKhoa` ở panel) nhưng không gì nối chúng qua App — hoán đổi
// nhánh switch, gõ nhầm thông điệp, hay quên truyền `cauHinhCotBiKhoa` đều
// không ca nào bắt được trước cụm này.
describe('cấu hình cột do bản mới hơn đặt (chỗ nối demMucBiBo ↔ App ↔ panel)', () => {
  /** Ghi chuỗi `cauHinhCot` THÔ vào Y.Map của trang đầu tiên — giả lập một
   *  bundle mới hơn vừa đồng bộ về qua CRDT, thứ mà UI của bản này không tạo
   *  ra được. */
  function ghiThoCauHinh(chuoi: string): void {
    const h = openDoc('workspace')
    try {
      const id = listPages(h.doc)[0].id
      const entry = h.doc.getMap<Y.Map<unknown>>('pages').get(id)
      expect(entry).toBeDefined()
      h.doc.transact(() => entry!.set('cauHinhCot', chuoi))
    } finally {
      h.release()
    }
  }

  it('cấu hình mang khoá lạ → panel bị KHOÁ: dải giải thích hiện, nút thêm disabled', async () => {
    const user = userEvent.setup()
    render(<App />)
    await waitForEmptyWorkspace()
    await user.click(screen.getByTestId('create-page-button'))
    await screen.findByTestId('page-title-input')

    ghiThoCauHinh(JSON.stringify({ luat: [], luaChon: [], kiemHopLe: [] }))

    await user.click(screen.getByTestId('share-button'))
    // Câu trên dải phải là ĐÚNG hằng dùng chung — App toast và panel không được
    // phép nói hai câu khác nhau cho cùng một trạng thái.
    expect(await screen.findByTestId('cot-bi-khoa')).toHaveTextContent(THONG_DIEP_BI_KHOA())
    expect(screen.getByTestId('cot-them-luat')).toBeDisabled()
    expect(screen.getByTestId('cot-them-cot-lua-chon')).toBeDisabled()
  })

  it("cấu hình sát trần byte + thêm một luật → toast 'quá dài', KHÔNG ghi gì vào CRDT", async () => {
    const user = userEvent.setup()
    render(<App />)
    await waitForEmptyWorkspace()
    await user.click(screen.getByTestId('create-page-button'))
    await screen.findByTestId('page-title-input')

    // Cấu hình HỢP LỆ về hình dạng nhưng đã vượt trần byte: mọi chuỗi ≤ 64 ký
    // tự và đúng 20 cột (không đụng trần mảng), tổng cộng lại mới vượt.
    const luaChon = Array.from({ length: 20 }, (_, i) => ({
      cot: `Cột ${i} ${'x'.repeat(50)}`,
      luaChon: ['x'.repeat(60), 'y'.repeat(60)],
    }))
    const chuoi = JSON.stringify({ luat: [], luaChon })
    // Chốt tiền đề kép kẻo ca này xanh rỗng ruột: chuỗi phải KHÔNG bị khoá
    // (panel còn bấm được) và phải ĐÃ vượt trần byte (một luật đắp thêm chắc
    // chắn bị `serializeCauHinhCot` trả null).
    expect(demMucBiBo(chuoi)).toBe(0)
    expect(new TextEncoder().encode(chuoi).length).toBeGreaterThan(4096)
    ghiThoCauHinh(chuoi)

    await user.click(screen.getByTestId('share-button'))
    // Đợi cấu hình thô về tới panel (qua observer → App → prop) rồi mới bấm,
    // kẻo "Thêm luật" chạy trên bản rỗng cũ và ghi thành công.
    await waitFor(() => expect(screen.getAllByTestId('cot-lua-chon-dong')).toHaveLength(20))
    await user.click(screen.getByTestId('cot-them-luat'))

    expect(
      await screen.findByText('Cấu hình quá dài — bớt luật hoặc rút gọn tên cột.'),
    ).toBeInTheDocument()
    // Không ghi một phần: chuỗi trong CRDT còn nguyên bản cũ.
    const h = openDoc('workspace')
    try {
      expect(listPages(h.doc)[0].cauHinhCot).toBe(chuoi)
    } finally {
      h.release()
    }
  })

  // Trạng thái khoá phải có đường thoát: nếu panel `disabled` toàn
  // bộ thì không còn thao tác nào gọi tới CRDT được, và lời khuyên "tải lại
  // trang" chỉ đúng khi bundle mới VẪN đang được phục vụ (sau một lần rollback
  // thì không). Ca chạy TRỌN đường thoát: panel → App → CRDT → panel tự mở khoá.
  it('khoá → bấm ghi đè + xác nhận → CRDT sạch khoá lạ, panel mở khoá lại', async () => {
    const user = userEvent.setup()
    render(<App />)
    await waitForEmptyWorkspace()
    await user.click(screen.getByTestId('create-page-button'))
    await screen.findByTestId('page-title-input')

    const luatThat = {
      cot: 'Hạn',
      phep: 'truocHomNay',
      giaTri: '',
      giaTri2: '',
      mau: '#d92d20',
      to: 'nen',
    }
    // Luật bản này ĐỌC ĐƯỢC nằm cạnh một khoá lạ: sau khi ghi đè, luật thật
    // phải còn (panel gửi lên chính bản nó đang hiển thị) còn khoá lạ phải mất.
    ghiThoCauHinh(JSON.stringify({ luat: [luatThat], luaChon: [], kiemHopLe: [] }))

    await user.click(screen.getByTestId('share-button'))
    expect(await screen.findByTestId('cot-bi-khoa')).toBeInTheDocument()

    await user.click(screen.getByTestId('cot-ghi-de'))
    await user.click(screen.getByTestId('cot-ghi-de-xac-nhan'))

    expect(
      await screen.findByText('Đã ghi đè — cấu hình cột của trang này sửa được lại bình thường.'),
    ).toBeInTheDocument()
    // Panel tự mở khoá vì `demMucBiBo` về 0 — không cần tải lại trang, đó là
    // toàn bộ điểm của issue.
    await waitFor(() => expect(screen.queryByTestId('cot-bi-khoa')).not.toBeInTheDocument())
    expect(screen.getByTestId('cot-them-luat')).toBeEnabled()

    const h = openDoc('workspace')
    try {
      const chuoi = listPages(h.doc)[0].cauHinhCot
      expect(demMucBiBo(chuoi)).toBe(0)
      expect(chuoi).not.toContain('kiemHopLe')
      expect(parseCauHinhCot(chuoi).luat).toHaveLength(1)
    } finally {
      h.release()
    }
  })
})

describe('drawer mobile', () => {
  it('bấm ☰ mở drawer (sidebar có class mobile-open + backdrop hiện), bấm backdrop đóng lại', async () => {
    const user = userEvent.setup()
    render(<App />)
    await waitForEmptyWorkspace()
    expect(screen.getByTestId('sidebar')).not.toHaveClass('mobile-open')

    await user.click(screen.getByTestId('mobile-menu-button'))
    expect(screen.getByTestId('sidebar')).toHaveClass('mobile-open')

    await user.click(screen.getByTestId('sidebar-backdrop'))
    expect(screen.getByTestId('sidebar')).not.toHaveClass('mobile-open')
    expect(screen.queryByTestId('sidebar-backdrop')).toBeNull()
  })

  it('chọn trang trong sidebar tự đóng drawer', async () => {
    const user = userEvent.setup()
    render(<App />)
    await waitForEmptyWorkspace()
    await user.click(screen.getByTestId('create-page-button'))
    await screen.findByTestId('page-title-input')

    await user.click(screen.getByTestId('mobile-menu-button'))
    await user.click(within(screen.getByTestId('sidebar')).getByText('Trang mới'))
    expect(screen.getByTestId('sidebar')).not.toHaveClass('mobile-open')
  })

  it('Escape đóng drawer khi đang mở (bẫy bàn phím)', async () => {
    const user = userEvent.setup()
    render(<App />)
    await waitForEmptyWorkspace()
    await user.click(screen.getByTestId('mobile-menu-button'))
    expect(screen.getByTestId('sidebar')).toHaveClass('mobile-open')

    await user.keyboard('{Escape}')
    expect(screen.getByTestId('sidebar')).not.toHaveClass('mobile-open')
  })

  it('nút đóng trong sidebar đóng drawer (vùng chạm mobile)', async () => {
    const user = userEvent.setup()
    render(<App />)
    await waitForEmptyWorkspace()
    await user.click(screen.getByTestId('mobile-menu-button'))
    expect(screen.getByTestId('sidebar')).toHaveClass('mobile-open')

    await user.click(screen.getByTestId('mobile-close-button'))
    expect(screen.getByTestId('sidebar')).not.toHaveClass('mobile-open')
  })
})

describe('tab nhóm trang (category)', () => {
  it('tạo nhóm qua [+], chọn tab, tạo trang → trang mang categoryId của nhóm', async () => {
    const user = userEvent.setup()
    render(<App />)
    await waitForEmptyWorkspace()

    await user.click(screen.getByTestId('category-add-button'))
    await user.keyboard('Công việc{Enter}')
    await user.click(await screen.findByRole('tab', { name: 'Công việc' }))
    await user.click(screen.getByTestId('create-page-button'))
    expect(await within(screen.getByTestId('sidebar')).findByText('Trang mới')).toBeInTheDocument()

    const h = openDoc('workspace')
    const cats = listCategories(h.doc)
    const metas = listPages(h.doc)
    expect(cats.map((c) => c.name)).toEqual(['Công việc'])
    expect(metas).toHaveLength(1)
    expect(metas[0].categoryId).toBe(cats[0].id)
    h.release()
  })

  it('trang chưa gán nhóm chỉ hiện ở "Tất cả": vào tab nhóm thì biến mất, quay lại thì hiện', async () => {
    const user = userEvent.setup()
    render(<App />)
    await waitForEmptyWorkspace()

    await user.click(screen.getByTestId('create-page-button')) // tạo ở "Tất cả" → chưa phân loại
    const sidebar = screen.getByTestId('sidebar')
    await within(sidebar).findByText('Trang mới')

    await user.click(screen.getByTestId('category-add-button'))
    await user.keyboard('Riêng{Enter}')
    await user.click(await screen.findByRole('tab', { name: 'Riêng' }))
    expect(within(sidebar).queryByText('Trang mới')).toBeNull()

    await user.click(screen.getByRole('tab', { name: 'Tất cả' }))
    expect(within(sidebar).getByText('Trang mới')).toBeInTheDocument()
  })

  it('xoá nhóm đang chọn: về "Tất cả", trang của nhóm KHÔNG bị xoá', async () => {
    const user = userEvent.setup()
    render(<App />)
    await waitForEmptyWorkspace()

    await user.click(screen.getByTestId('category-add-button'))
    await user.keyboard('Sắp xoá{Enter}')
    await user.click(await screen.findByRole('tab', { name: 'Sắp xoá' }))
    await user.click(screen.getByTestId('create-page-button'))
    const sidebar = screen.getByTestId('sidebar')
    await within(sidebar).findByText('Trang mới')

    await user.click(screen.getByRole('button', { name: 'Tuỳ chọn nhóm Sắp xoá' }))
    await user.click(screen.getByTestId('category-delete-button'))
    await user.click(screen.getByTestId('category-delete-confirm'))

    // Tab biến mất, selection về "Tất cả", trang vẫn còn (giờ là chưa phân loại)
    expect(screen.queryByRole('tab', { name: 'Sắp xoá' })).toBeNull()
    expect(screen.getByRole('tab', { name: 'Tất cả' })).toHaveAttribute('aria-selected', 'true')
    expect(within(sidebar).getByText('Trang mới')).toBeInTheDocument()

    const h = openDoc('workspace')
    expect(listCategories(h.doc)).toEqual([])
    expect(listPages(h.doc)).toHaveLength(1)
    h.release()
  })
})

describe('deep link ?page=<id>', () => {
  it('mount với ?page=<id> mở đúng trang (không dựa vào sessionStorage)', async () => {
    const user = userEvent.setup()
    const dauTien = render(<App />)
    await waitForEmptyWorkspace()
    await user.click(screen.getByTestId('create-page-button'))
    await screen.findByDisplayValue('Trang mới')
    const h = openDoc('workspace')
    const id = listPages(h.doc)[0].id
    h.release()
    dauTien.unmount()
    sessionStorage.clear() // chứng minh trang mở là nhờ ?page, không phải phiên cũ
    history.replaceState(null, '', `/?page=${id}`)
    render(<App />)
    expect(await screen.findByDisplayValue('Trang mới')).toBeInTheDocument()
    expect(new URL(window.location.href).searchParams.get('page')).toBe(id)
  })

  // Hợp đồng với dispatcher: nó mở trình duyệt bằng ĐÚNG URL này, trong khi
  // phiên cũ trong sessionStorage có thể đang trỏ trang khác. Ca "không dựa vào
  // sessionStorage" ở trên xoá sạch phiên trước khi render nên không phân biệt
  // được "URL THẮNG phiên" với "URL là nguồn duy nhất còn lại" — đo bằng đột
  // biến: đảo thứ tự thành `sessionStorage ?? URL` thì ca đó vẫn xanh.
  it('URL THẮNG phiên cũ khi hai bên trỏ hai trang khác nhau', async () => {
    const user = userEvent.setup()
    const dauTien = render(<App />)
    await waitForEmptyWorkspace()
    // Hai trang phải khác TÊN: assert phải soi trang nào THỰC SỰ mở. Assert
    // trên `?page` là xanh rỗng ruột — URL đã mang sẵn id đó từ trước khi
    // render, nên waitFor khớp ngay vòng đầu, trước cả khi effect phản chiếu
    // kịp chạy (đo bằng đột biến đảo thứ tự `??`: ca kiểu đó vẫn xanh).
    await user.click(screen.getByTestId('create-page-button'))
    fireEvent.change(await screen.findByTestId('page-title-input'), {
      target: { value: 'Trang phiên cũ' },
    })
    await user.click(screen.getByTestId('create-page-button'))
    fireEvent.change(await screen.findByTestId('page-title-input'), {
      target: { value: 'Trang deep link' },
    })

    const h = openDoc('workspace')
    const idTheoTen = new Map(listPages(h.doc).map((p) => [p.title, p.id]))
    h.release()
    dauTien.unmount()

    sessionStorage.setItem('notion-test:active-page', idTheoTen.get('Trang phiên cũ')!)
    history.replaceState(null, '', `/?page=${idTheoTen.get('Trang deep link')!}`)
    render(<App />)

    expect(await screen.findByDisplayValue('Trang deep link')).toBeInTheDocument()
  })

  // Nhánh `url.searchParams.delete('page')`: trang đang mở bị xoá thì
  // `validActiveId` về null và ?page phải biến mất. Bỏ hẳn nhánh này thì URL
  // kẹt id đã chết vĩnh viễn — mỗi lần refresh lại mở vào một trang không tồn
  // tại, và người dùng gửi link đó đi thì người nhận thấy trang trắng.
  it('xoá trang đang mở → ?page biến mất khỏi URL', async () => {
    const user = userEvent.setup()
    render(<App />)
    await waitForEmptyWorkspace()
    await user.click(screen.getByTestId('create-page-button'))
    await screen.findByDisplayValue('Trang mới')
    const h = openDoc('workspace')
    const id = listPages(h.doc)[0].id
    await waitFor(() =>
      expect(new URL(window.location.href).searchParams.get('page')).toBe(id),
    )

    act(() => {
      softDeletePageTree(h.doc, id, new Date().toISOString())
    })
    h.release()

    await waitFor(() =>
      expect(new URL(window.location.href).searchParams.get('page')).toBeNull(),
    )
  })

  it('đổi trang đang mở thì URL cập nhật theo; không có trang → không còn ?page', async () => {
    const user = userEvent.setup()
    render(<App />)
    await waitForEmptyWorkspace()
    // Workspace rỗng, không trang nào mở → URL không được mang ?page
    expect(new URL(window.location.href).searchParams.get('page')).toBeNull()
    await user.click(screen.getByTestId('create-page-button'))
    await screen.findByDisplayValue('Trang mới')
    const h = openDoc('workspace')
    const id = listPages(h.doc)[0].id
    h.release()
    await waitFor(() =>
      expect(new URL(window.location.href).searchParams.get('page')).toBe(id),
    )
  })

  it('mount với ?page=<id>: không thoáng xoá tham số trong khung workspace đang nạp từ IndexedDB', async () => {
    // `useWorkspace()` trả handle non-null NGAY khi openDoc() xong (đồng bộ),
    // nhưng IndexeddbPersistence bên trong đọc bất đồng bộ — `pages` vẫn rỗng
    // cho tới khi `whenLoaded` resolve. Nếu effect phản chiếu URL chỉ gate
    // bằng `workspace === null`, nó sẽ chạy trong khung này với validActiveId
    // = null (vì pages rỗng) và xoá mất ?page — dù kết quả CUỐI đúng nên
    // findBy/waitFor không bắt được. Test này soi TOÀN BỘ lịch sử gọi
    // history.replaceState() từ lúc mount tới lúc ổn định, không chỉ trạng
    // thái cuối.
    //
    // GIỚI HẠN, đo bằng đột biến — đừng tin ca này nhiều hơn nó xứng đáng:
    // xoá hẳn dòng gate thì ca này ĐỎ, nhưng đổi `!wsDaNap` thành
    // `workspace === null` (đúng cái bug đoạn comment trên mô tả) thì nó vẫn
    // XANH. Lý do: fake-indexeddb resolve trong cùng microtask với lúc dựng
    // handle, nên khung "có handle nhưng pages còn rỗng" không tồn tại đủ lâu
    // trong jsdom để phân biệt hai cách gate. Nó neo được "CÓ gate", không neo
    // được "gate ĐÚNG". Cơ chế `wsDaNap` (useState + useEffect + whenLoaded +
    // cờ huyBo) vì vậy vẫn phải review bằng mắt khi sửa.
    const user = userEvent.setup()
    const dauTien = render(<App />)
    await waitForEmptyWorkspace()
    await user.click(screen.getByTestId('create-page-button'))
    await screen.findByDisplayValue('Trang mới')
    const h = openDoc('workspace')
    const id = listPages(h.doc)[0].id
    h.release()
    dauTien.unmount()

    history.replaceState(null, '', `/?page=${id}`)
    const replaceStateSpy = vi.spyOn(history, 'replaceState')
    render(<App />)
    await screen.findByDisplayValue('Trang mới')

    expect(replaceStateSpy.mock.calls.length).toBeGreaterThan(0)
    for (const [, , url] of replaceStateSpy.mock.calls) {
      expect(new URL(String(url), window.location.origin).searchParams.get('page')).toBe(id)
    }
    replaceStateSpy.mockRestore()
  })
})

// SSO — chỗ nối App ↔ onQuaTran/layTranTrang. `markQuaTran`
// mô phỏng đúng tín hiệu docManager.ts phát ra khi server từ chối mở một trang
// vì đủ trần (xem docManager.ts, connection.ts) — gọi thẳng ở đây để không phải
// dựng cả một socket/provider thật chỉ để kích hoạt callback này.
describe('toast "đã chạm trần số trang"', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    clearApiKey() // hai ca dưới đặt apiKey — đưa lại về trạng thái không key, như mọi test khác trong file
  })

  it('server trả tran.trang → toast có ĐÚNG số đó, kèm cả hai ý "chỉ lưu trên máy" và "mở lại trang này"', async () => {
    // Bắt buộc có khoá: `layTranTrang()` chưa có khoá thì trả `null` NGAY,
    // không gọi fetch — phải có khoá thật để nhánh "đọc được số" chạy tới.
    // Có khoá thì App CŨNG tự gọi `GET /api/public` (danh sách link công khai,
    // effect riêng không liên quan tới toast này) — fetch giả phải phân biệt
    // theo URL, nếu không nhánh đó ăn phải payload trần và tự lỗi (console.error
    // ồn ào dù không làm test này đỏ).
    updateSyncSettings({ apiKey: 'nk:leo:abc' })
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        url.startsWith('/api/me')
          ? { ok: true, json: async () => ({ tran: { trang: 500 } }) }
          : { ok: true, json: async () => ({ links: [] }) },
      ),
    )
    render(<App />)
    await waitForEmptyWorkspace()

    act(() => {
      markQuaTran('page:qua-tran')
    })

    const toast = await screen.findByText(
      'Đã đạt trần 500 trang (tính cả Thùng rác). Trang này hiện chỉ lưu trên máy, chưa đồng bộ. Hãy xoá hẳn bớt trang trong Thùng rác rồi mở lại trang này.',
    )
    expect(toast).toBeInTheDocument()
  })

  // layTranTrang() lỗi/timeout KHÔNG được nuốt mất toast — chỉ
  // rớt số, câu vẫn phải nói đủ hai ý (chưa đồng bộ + cách khôi phục).
  it('layTranTrang() lỗi (timeout/mất mạng) → vẫn toast, câu KHÔNG có số', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:abc' })
    // Cùng lý do phân biệt URL ở ca trên — chỉ /api/me lỗi, /api/public
    // vẫn "khoẻ" để effect danh sách link công khai không ồn thêm một lỗi
    // không liên quan.
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.startsWith('/api/me')) throw new DOMException('timeout', 'TimeoutError')
        return { ok: true, json: async () => ({ links: [] }) }
      }),
    )
    render(<App />)
    await waitForEmptyWorkspace()

    act(() => {
      markQuaTran('page:qua-tran')
    })

    const toast = await screen.findByText(
      'Đã đạt trần số trang của tài khoản miễn phí (tính cả Thùng rác). Trang này hiện chỉ lưu trên máy, chưa đồng bộ. Hãy xoá hẳn bớt trang trong Thùng rác rồi mở lại trang này.',
    )
    expect(toast).toBeInTheDocument()
  })
})

describe('App — formIds từ listPublicLinks', () => {
  afterEach(() => { clearApiKey(); vi.unstubAllGlobals() })

  it('link form KHÔNG phủ cây con (con của form không có badge công khai), chính trang form vẫn có href; onPublished cheDo=form giữ nút Phản hồi', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:abc' })
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      if (url.startsWith('/api/me')) return { ok: true, json: async () => ({ id: 'u1', email: 'u@x.vn', role: 'user', tran: {}, daDung: {} }) }
      if (url === '/api/public' && init?.method === 'POST') return { ok: true, status: 200, json: async () => ({ slug: 'f', url: '/p/f', cheDo: 'form' }) }
      if (url === '/api/public') return { ok: true, json: async () => ({ links: [
        { pageId: 'goc', slug: 'goc', title: 'Gốc', icon: null, createdAt: 'x', cheDo: 'trang' },
        { pageId: 'form', slug: 'f', title: 'Form', icon: null, createdAt: 'x', cheDo: 'form' },
      ] }) }
      if (url.startsWith('/api/public/link/')) return { ok: true, json: async () => ({ slug: 'f', pageId: 'form', title: 'Form', icon: null, cheDo: 'form', yeuCauDanhTinh: false, dongNhan: false, soPhanHoi: 0 }) }
      return { ok: true, json: async () => ({}) }
    }))
    render(<App />)
    await waitForEmptyWorkspace()
    // Dựng cây với id CỐ ĐỊNH (khớp links ở fetch giả): goc > con-goc ; form > con-form
    // — cùng khuôn `openDoc('workspace')` + `upsertPageMeta` ở ca đồ thị phía trên.
    const h = openDoc('workspace')
    const luc = '2026-09-13T00:00:00.000Z'
    await act(async () => {
      upsertPageMeta(h.doc, { id: 'goc', title: 'Gốc', order: 0, createdAt: luc })
      upsertPageMeta(h.doc, { id: 'con-goc', title: 'Con gốc', order: 1, createdAt: luc, parentId: 'goc' })
      upsertPageMeta(h.doc, { id: 'form', title: 'Form', order: 2, createdAt: luc })
      upsertPageMeta(h.doc, { id: 'con-form', title: 'Con form', order: 3, createdAt: luc, parentId: 'form' })
    })
    h.release()
    const user = userEvent.setup()
    await user.click(await screen.findByTestId('page-toggle-goc'))
    await user.click(screen.getByTestId('page-toggle-form'))
    // Badge công khai (`data-testid="page-public-link-<id>"`, Sidebar.tsx:198):
    // gốc `trang` phủ cây con; gốc `form` KHÔNG phủ, nhưng chính nó vẫn có.
    expect(await screen.findByTestId('page-public-link-con-goc')).toHaveAttribute('href', '/p/goc/con-goc')
    expect(screen.getByTestId('page-public-link-form')).toHaveAttribute('href', '/p/f')
    expect(screen.queryByTestId('page-public-link-con-form')).toBeNull()
    // laForm theo trang đang mở — thu hẹp vào `.page-list`:
    // sidebar có thêm nút "Form" mở modal (cùng text với trang tên "Form" ở
    // đây), `getByText('Form')` không thu hẹp sẽ khớp CẢ HAI.
    const pageList = document.querySelector('.page-list') as HTMLElement
    await user.click(within(pageList).getByText('Form'))
    // Mục Phản hồi nằm trong menu ⋯ — mở menu rồi mới đọc.
    await user.click(await screen.findByTestId('nut-menu-them'))
    expect(await screen.findByTestId('nut-phan-hoi')).toBeInTheDocument()
    await user.keyboard('{Escape}')
    await user.click(within(pageList).getByText('Gốc'))
    await user.click(await screen.findByTestId('nut-menu-them'))
    await waitFor(() => expect(screen.queryByTestId('nut-phan-hoi')).toBeNull())
  })

  // Mutant: App giữ `xoaFormId` vô điều kiện trong onPublished —
  // chỉ ca này bắt được, SharePopover.test chỉ chứng minh cheDo được TRUYỀN.
  it('onPublished với cheDo=form (server trả link đã có ở chế độ form) → nút Phản hồi hiện ngay', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:abc' })
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      if (url.startsWith('/api/me')) return { ok: true, json: async () => ({ id: 'u1', email: 'u@x.vn', role: 'user', tran: {}, daDung: {} }) }
      if (url === '/api/public' && init?.method === 'POST') return { ok: true, status: 200, json: async () => ({ slug: 'f', url: '/p/f', cheDo: 'form' }) }
      if (url === '/api/public') return { ok: true, json: async () => ({ links: [] }) }
      return { ok: true, json: async () => ({}) }
    }))
    const user = userEvent.setup()
    render(<App />)
    await waitForEmptyWorkspace()
    await user.click(screen.getByTestId('create-page-button'))
    await screen.findByTestId('page-title-input')
    await user.click(await screen.findByTestId('nut-menu-them'))
    expect(screen.queryByTestId('nut-phan-hoi')).toBeNull()
    await user.keyboard('{Escape}')
    await user.click(screen.getByTestId('share-button'))
    await user.click(await screen.findByTestId('share-toggle'))
    await user.click(await screen.findByTestId('nut-menu-them'))
    expect(await screen.findByTestId('nut-phan-hoi')).toBeInTheDocument()
  })
})

describe('App — panel Form từ topbar (side panel)', () => {
  afterEach(() => { clearApiKey(); vi.unstubAllGlobals() })

  // Hai đầu đã có unit test (PanelForm.test gọi `onRevoked`, App
  // `goLinkDaThuHoi` qua đường panel Chia sẻ) nhưng chưa có ca nối tầng App:
  // thu hồi TỪ panel Form phải gỡ cả badge công khai ở sidebar lẫn `formIds`
  // (mục Phản hồi trong menu ⋯ biến mất) — mutant "PanelForm gọi onRevoked
  // nhưng App nối nhầm prop" chỉ ca này bắt được.
  it('thu hồi từ panel Form → badge công khai của trang biến mất, mục Phản hồi không còn (formIds cập nhật)', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:abc' })
    const daXoa = vi.fn()
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      if (url.startsWith('/api/me')) return { ok: true, json: async () => ({ id: 'u1', email: 'u@x.vn', role: 'user', tran: {}, daDung: {} }) }
      if (url === '/api/public') return { ok: true, json: async () => ({ links: [
        { pageId: 'form', slug: 'f', title: 'Form', icon: null, createdAt: 'x', cheDo: 'form' },
      ] }) }
      if (url === '/api/form') return { ok: true, json: async () => ({ forms: [
        { pageId: 'form', slug: 'f', title: 'Form', icon: null, yeuCauDanhTinh: false, dongNhan: false, soPhanHoi: 0, taoLuc: null, trangThai: 'mo', thongBao: true },
      ] }) }
      if (url === '/api/public/link/f' && init?.method === 'DELETE') { daXoa(); return { ok: true, status: 204 } }
      return { ok: true, json: async () => ({}) }
    }))
    render(<App />)
    await waitForEmptyWorkspace()
    const h = openDoc('workspace')
    await act(async () => {
      upsertPageMeta(h.doc, { id: 'form', title: 'Form', order: 0, createdAt: '2026-09-13T00:00:00.000Z' })
    })
    h.release()
    const user = userEvent.setup()
    expect(await screen.findByTestId('page-public-link-form')).toHaveAttribute('href', '/p/f')
    const pageList = document.querySelector('.page-list') as HTMLElement
    await user.click(within(pageList).getByText('Form'))
    await user.click(await screen.findByTestId('nut-menu-them'))
    expect(await screen.findByTestId('nut-phan-hoi')).toBeInTheDocument()
    await user.click(screen.getByTestId('open-form-button'))
    await user.click(await screen.findByTestId('form-modal-thu-hoi/form'))
    await user.click(await screen.findByRole('button', { name: /Chắc chắn thu hồi/ }))
    await waitFor(() => expect(daXoa).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(screen.queryByTestId('page-public-link-form')).toBeNull())
    await user.click(screen.getByTestId('nut-menu-them'))
    // Menu thật sự mở (mục Form còn đó) — không thì phép so "Phản hồi biến mất" rỗng ruột.
    expect(await screen.findByTestId('open-form-button')).toBeInTheDocument()
    expect(screen.queryByTestId('nut-phan-hoi')).toBeNull()
  })

  it('có khoá API → nút Form ở topbar; bấm mở panel, nạp GET /api/form', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:abc' })
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url.startsWith('/api/me')) return { ok: true, json: async () => ({ id: 'u1', email: 'u@x.vn', role: 'user', tran: {}, daDung: {} }) }
      if (url === '/api/public') return { ok: true, json: async () => ({ links: [] }) }
      if (url === '/api/form') return { ok: true, json: async () => ({ forms: [] }) }
      return { ok: true, json: async () => ({}) }
    }))
    const user = userEvent.setup()
    render(<App />)
    await waitForEmptyWorkspace()
    // Mục nằm trong menu ⋯ ở topbar của Main → chỉ có khi đang mở một trang.
    await user.click(screen.getByTestId('create-page-button'))
    await screen.findByTestId('page-title-input')
    await user.click(await screen.findByTestId('nut-menu-them'))
    await user.click(await screen.findByTestId('open-form-button'))
    expect(await screen.findByTestId('form-panel')).toBeInTheDocument()
    await waitFor(() => expect(vi.mocked(fetch).mock.calls.some((c) => c[0] === '/api/form')).toBe(true))
  })

  it('không có khoá API → không có nút Form dù đang mở trang', async () => {
    const user = userEvent.setup()
    render(<App />)
    await waitForEmptyWorkspace()
    await user.click(screen.getByTestId('create-page-button'))
    await screen.findByTestId('page-title-input')
    await user.click(await screen.findByTestId('nut-menu-them'))
    expect(screen.queryByTestId('open-form-button')).toBeNull()
  })

  // Công thức `lan: (y?.lan ?? 0) + 1` ở
  // `onXemPhanHoi` chưa có test tầng App — Main.test chỉ tự khai `lan` qua
  // prop. Mutant `lan: 1` cố định: lần bấm thứ hai trên CÙNG trang (sau khi
  // đã đóng panel tay) bị `lanDaXuLy` coi là đã xử lý → panel không mở lại.
  it('Xem phản hồi hai lần trên cùng trang (đóng panel tay ở giữa) → panel mở lại cả hai lần', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:abc' })
    let pageId = ''
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url.startsWith('/api/me')) return { ok: true, json: async () => ({ id: 'u1', email: 'u@x.vn', role: 'user', tran: {}, daDung: {} }) }
      if (url === '/api/public') return { ok: true, json: async () => ({ links: [] }) }
      if (url === '/api/form') return { ok: true, json: async () => ({ forms: [{ pageId, slug: null, title: '', icon: null, yeuCauDanhTinh: false, dongNhan: false, soPhanHoi: 1, taoLuc: null, trangThai: 'khong-con-form' }] }) }
      if (url.startsWith('/api/form/')) return { ok: true, json: async () => ({ phanHoi: [], tong: 0, tiep: null }) }
      return { ok: true, json: async () => ({}) }
    }))
    const user = userEvent.setup()
    render(<App />)
    await waitForEmptyWorkspace()
    await user.click(screen.getByTestId('create-page-button'))
    await screen.findByTestId('page-title-input')
    pageId = (document.querySelector('[data-testid^="page-toggle-"]') as HTMLElement).dataset.testid!.replace('page-toggle-', '')
    for (let lan = 1; lan <= 2; lan += 1) {
      await user.click(screen.getByTestId('nut-menu-them'))
      await user.click(await screen.findByTestId('open-form-button'))
      await user.click(await screen.findByTestId(`form-modal-xem/${pageId}`))
      await waitFor(() => expect(screen.queryByTestId('form-panel')).toBeNull())
      expect(await screen.findByTestId('phan-hoi-panel')).toBeInTheDocument()
      await user.click(within(screen.getByTestId('phan-hoi-panel')).getByRole('button', { name: 'Đóng' }))
      await waitFor(() => expect(screen.queryByTestId('phan-hoi-panel')).toBeNull())
    }
  })
})

// SSO — pre-check trần trang ở TẦNG UI trong `handleCreatePage`, khác
// hẳn nhóm "toast đã chạm trần" ngay trên: nhóm đó là đường PHẢN ỨNG sau khi
// server đã TỪ CHỐI một trang (`onQuaTran`/`layTranTrang`), còn đây là
// đường CHẶN TRƯỚC bằng cache đồng bộ `docNguoiDung()` — không tạo trang, không
// ghi gì vào doc, không cần vòng round-trip nào.
describe('SSO — chặn trước trần trang bằng cache người dùng', () => {
  afterEach(() => {
    // `xoaCacheNguoiDung` xoá CẢ cache module lẫn localStorage — cache người
    // dùng là biến cấp module, `localStorage.clear()` ở beforeEach chung của
    // file KHÔNG đụng tới nó, rò sang test sau nếu không dọn tay ở đây.
    xoaCacheNguoiDung()
  })

  function nguoiDungMau(tranTrang: number): string {
    return JSON.stringify({
      id: 'u1',
      email: 'u@x.vn',
      role: 'user',
      tran: { tepMb: 200, trang: tranTrang, linkCongKhai: 100 },
      daDung: { tepMb: 0, trang: 1, linkCongKhai: 0 },
    })
  }

  it('role user, tran.trang=1, đã có 1 trang → bấm tạo trang KHÔNG thêm trang, có toast báo trần', async () => {
    const user = userEvent.setup()
    render(<App />)
    await waitForEmptyWorkspace()
    await user.click(screen.getByTestId('create-page-button'))
    await screen.findByTestId('page-title-input')

    localStorage.setItem(NGUOI_DUNG_KEY, nguoiDungMau(1))

    await user.click(screen.getByTestId('create-page-button'))

    expect(
      await screen.findByText(
        'Đã chạm trần 1 trang của tài khoản miễn phí — hãy xoá hẳn bớt trang cũ trong Thùng rác.',
      ),
    ).toBeInTheDocument()

    const h = openDoc('workspace')
    try {
      expect(listPages(h.doc)).toHaveLength(1)
    } finally {
      h.release()
    }
  })

  // Server đếm trần trang qua `demTrangSong`
  // (server/src/tran.ts): mọi key trong map `pages` của workspace, kể cả đã
  // xoá mềm (Thùng rác chỉ đặt deletedAt). Nếu pre-check ở đây đếm
  // `pages` SỐNG (lọc `deletedAt === undefined`) thì lệch hẳn với con số server
  // dùng để enforce. Một user đã đủ trần nhưng vừa xoá mềm một trang sẽ được
  // pre-check cho tạo thêm trong khi server vẫn từ chối — vô hiệu hoá lớp
  // "báo sớm", không phải hỏng nặng (server vẫn chặn) nhưng ca xấu
  // nhất là ghi-vào-doc-rồi-bị-từ-chối-detach mà pre-check này vốn sinh ra để
  // tránh. Vì vậy phải dùng thẳng `nd.daDung.trang` (server đã đếm sẵn, trả
  // qua GET /api/me) thay vì tự đếm lại từ `pages`.
  it('đã trần theo daDung.trang (server đếm cả thùng rác) dù pages SỐNG chưa chạm trần → vẫn chặn', async () => {
    const user = userEvent.setup()
    render(<App />)
    await waitForEmptyWorkspace()
    await user.click(screen.getByTestId('create-page-button'))
    await screen.findByTestId('page-title-input')

    const h = openDoc('workspace')
    const id = listPages(h.doc)[0].id
    act(() => {
      softDeletePageTree(h.doc, id, new Date().toISOString())
    })
    h.release()

    // Trang SỐNG hiện tại = 0 (vừa xoá mềm trang duy nhất), nhưng server đã
    // đếm daDung.trang = 1 (gồm trang trong thùng rác) — bằng trần.
    localStorage.setItem(NGUOI_DUNG_KEY, nguoiDungMau(1))

    await user.click(screen.getByTestId('create-page-button'))

    expect(
      await screen.findByText(
        'Đã chạm trần 1 trang của tài khoản miễn phí — hãy xoá hẳn bớt trang cũ trong Thùng rác.',
      ),
    ).toBeInTheDocument()

    const h2 = openDoc('workspace')
    try {
      // Không có trang MỚI nào được tạo thêm — vẫn chỉ đúng trang đã xoá mềm.
      expect(listPages(h2.doc)).toHaveLength(1)
    } finally {
      h2.release()
    }
  })

  // Server LUÔN là nguồn sự thật cuối cùng (đã chặn ở tầng
  // route) — pre-check ở đây chỉ là lớp báo sớm, KHÔNG được phép chặn khi
  // chưa chắc chắn (chưa tải xong `/api/me`, `docNguoiDung()` còn null).
  it('chưa có cache người dùng (docNguoiDung() === null) → KHÔNG chặn, tạo trang bình thường dù đã đủ trang', async () => {
    const user = userEvent.setup()
    render(<App />)
    await waitForEmptyWorkspace()
    await user.click(screen.getByTestId('create-page-button'))
    await screen.findByTestId('page-title-input')

    // Cố ý KHÔNG set cache — mô phỏng App chưa tải xong /api/me.
    await user.click(screen.getByTestId('create-page-button'))

    const h = openDoc('workspace')
    try {
      expect(listPages(h.doc)).toHaveLength(2)
    } finally {
      h.release()
    }
  })
})

describe('device-login approval (?thietBi=CODE) — eager bundle discipline', () => {
  // The shared file-level `beforeEach` already clears sessionStorage and
  // resets the URL before every test; this is the explicit counterpart so
  // the next describe block added after this one (if any) does not have to
  // rely on that being true — same defensive pattern as the SSO
  // block's `afterEach` above.
  afterEach(() => {
    sessionStorage.clear()
    history.replaceState(null, '', '/')
  })

  // `DuyetThietBi` is lazy-loaded from appShell/duyetThietBi.ts behind a cheap presence check
  // (see the comment above `coMaThietBiCho` in appShell/duyetThietBi.ts, bundleEntrySize.test.ts
  // gate). This proves the chunk is genuinely never fetched on an ordinary
  // page load — the DOM-only half of this claim ("no dialog renders") is
  // implied by every other App test never seeing a `thiet-bi-dialog` node,
  // but that alone wouldn't catch a regression where the chunk loads and then
  // correctly renders nothing.
  it('no ?thietBi= param and no sessionStorage record → never imports the DuyetThietBi chunk', async () => {
    render(<App />)
    await waitForEmptyWorkspace()
    expect(screen.queryByTestId('thiet-bi-dialog')).toBeNull()
    expect(taiThietBiSpy).not.toHaveBeenCalled()
  })

  // The two literals `coMaThietBiCho()` in appShell/duyetThietBi.ts checks against
  // (`'thietBi='`, `'notion-test:thiet-bi-cho'`) have no import
  // linking them to their canonical constants (`THAM_SO_THIET_BI`,
  // `KHOA_THIET_BI_CHO` in share/thietBiCho.ts) — that's the whole point of
  // inlining them (see the comment above `coMaThietBiCho`). A drift would
  // make the presence check permanently return `false` for that branch,
  // silently killing the flow while every suite stays green — these two
  // tests build the seed/URL from the REAL constants so a drift in the appShell/duyetThietBi.ts
  // literal is what makes them fail.
  //
  // Do NOT assert an exact `taiThietBiSpy` call count here: `DuyetThietBi` is
  // a MODULE-SCOPE `lazy()` reference in appShell/duyetThietBi.ts (one instance for this whole
  // test file), and React only ever calls a given `lazy()` factory once ever
  // — once either positive test below resolves the chunk, later renders in
  // this file reuse the cached module without a new `import()` call. So the
  // dialog DOM assertion (gated exclusively by `coMaThietBiCho()`, cache or
  // not) is the real proof each literal is correct; `toHaveBeenCalled()`
  // (not a specific count) is only a sanity check that the mock is wired up.
  it('sessionStorage has a pending device-login record → requests the chunk and shows the dialog', async () => {
    sessionStorage.setItem(KHOA_THIET_BI_CHO, JSON.stringify({ code: 'ABCD-2345', luc: Date.now() }))
    render(<App />)
    await waitForEmptyWorkspace()
    expect(await screen.findByTestId('thiet-bi-dialog')).toHaveTextContent('ABCD-2345')
    expect(taiThietBiSpy).toHaveBeenCalled()
  })

  it('?thietBi=CODE in the URL → requests the chunk and shows the dialog', async () => {
    history.replaceState(null, '', `/?${THAM_SO_THIET_BI}=ABCD-2345`)
    render(<App />)
    await waitForEmptyWorkspace()
    expect(await screen.findByTestId('thiet-bi-dialog')).toHaveTextContent('ABCD-2345')
    expect(taiThietBiSpy).toHaveBeenCalled()
  })
})
