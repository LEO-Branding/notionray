import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { ComponentProps } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import * as Tooltip from '@radix-ui/react-tooltip'
import Sidebar from './Sidebar'
import type { PageMeta } from '../collab/workspace'

function page(id: string, title: string, order = 0): PageMeta {
  return { id, title, order, createdAt: '' }
}

function renderSidebar(pages: PageMeta[], overrides: Partial<Parameters<typeof Sidebar>[0]> = {}) {
  return render(
    <Tooltip.Provider delayDuration={0}>
      <Sidebar
        pages={pages}
        activePageId={null}
        onSelectPage={vi.fn()}
        onCreatePage={vi.fn()}
        onDeletePage={vi.fn()}
        onMovePage={vi.fn()}
        publicHrefs={new Map<string, string>()}
        riengHrefs={new Map<string, string>()}
        onOpenSearch={vi.fn()}
        onCreateChildPage={vi.fn()}
        onOpenTrash={vi.fn()}
        trashCount={0}
        mobileOpen={false}
        onCloseMobile={vi.fn()}
        categories={[]}
        selectedCategoryId={null}
        onSelectCategory={vi.fn()}
        onCreateCategory={vi.fn()}
        onRenameCategory={vi.fn()}
        onDeleteCategory={vi.fn()}
        onSetPageCategory={vi.fn()}
        danhSachNhan={[]}
        nhanDangLoc={null}
        onLocNhan={vi.fn()}
        {...overrides}
      />
    </Tooltip.Provider>,
  )
}

describe('Sidebar - kéo thả reorder trang', () => {
  it('mỗi trang có drag handle riêng để kéo thả', () => {
    const pages = [page('p1', 'Trang A', 0), page('p2', 'Trang B', 1), page('p3', 'Trang C', 2)]

    renderSidebar(pages)

    expect(screen.getByTestId('page-drag-handle-p1')).toBeInTheDocument()
    expect(screen.getByTestId('page-drag-handle-p2')).toBeInTheDocument()
    expect(screen.getByTestId('page-drag-handle-p3')).toBeInTheDocument()
  })

  it('vẫn hiển thị đúng title và active state khi có drag handle', () => {
    const pages = [page('p1', 'Trang A', 0), page('p2', 'Trang B', 1)]

    renderSidebar(pages, { activePageId: 'p2' })

    const activeButton = screen.getByRole('button', { name: 'Trang B' })
    expect(activeButton.className).toContain('active')
  })
})

function treeProps(pages: PageMeta[], over: Partial<ComponentProps<typeof Sidebar>> = {}) {
  return {
    pages,
    activePageId: null,
    onSelectPage: vi.fn(),
    onCreatePage: vi.fn(),
    onDeletePage: vi.fn(),
    onMovePage: vi.fn(),
    publicHrefs: new Map<string, string>(),
    riengHrefs: new Map<string, string>(),
    onOpenSearch: vi.fn(),
    onCreateChildPage: vi.fn(),
    onOpenTrash: vi.fn(),
    trashCount: 0,
    mobileOpen: false,
    onCloseMobile: vi.fn(),
    categories: [],
    selectedCategoryId: null,
    onSelectCategory: vi.fn(),
    onCreateCategory: vi.fn(),
    onRenameCategory: vi.fn(),
    onDeleteCategory: vi.fn(),
    onSetPageCategory: vi.fn(),
    danhSachNhan: [],
    nhanDangLoc: null,
    onLocNhan: vi.fn(),
    ...over,
  }
}
const meta = (id: string, extra: Partial<PageMeta> = {}): PageMeta =>
  ({ id, title: `Trang ${id}`, order: 0, createdAt: '2026-08-02T00:00:00.000Z', ...extra })

describe('sidebar cây', () => {
  beforeEach(() => localStorage.clear())

  // Dấu 🌐 là cách DUY NHẤT nhìn ra trang nào đang lộ qua link công khai —
  // quyền suy từ cây ở server nên trang con không có "trạng thái" riêng nào
  // khác để đọc.
  it('dấu 🌐 chỉ hiện ở trang nằm trong cây đang chia sẻ công khai', () => {
    render(
      <Tooltip.Provider delayDuration={0}>
        <Sidebar {...treeProps([meta('a'), meta('b')], { publicHrefs: new Map([['a', '/p/s']]) })} />
      </Tooltip.Provider>,
    )
    expect(screen.getAllByLabelText(/Đang chia sẻ công khai/)).toHaveLength(1)
    // Và emoji KHÔNG được lọt vào tên nút điều hướng: nút là đường đi tới
    // trang, không phải chỗ khai trạng thái chia sẻ.
    expect(screen.getByRole('button', { name: 'Trang a' })).toBeInTheDocument()
  })

  // Cây chia sẻ đích danh có badge RIÊNG (ổ khoá), không
  // phải 🌐: "ai có link" và "chỉ người được mời" là hai mức lộ khác nhau. Trang
  // nằm ở cả hai bản đồ (gốc công khai dưới cây riêng) thì 🌐 thắng.
  it('badge riêng (🔒) hiện ở cây chia sẻ đích danh, aria-label nói "người được mời"; 🌐 thắng khi có cả hai', () => {
    render(
      <Tooltip.Provider delayDuration={0}>
        <Sidebar {...treeProps([meta('a'), meta('b'), meta('c')], {
          publicHrefs: new Map([['a', '/p/s']]),
          riengHrefs: new Map([['a', '/p/r/a'], ['b', '/p/r']]),
        })} />
      </Tooltip.Provider>,
    )
    expect(screen.getAllByLabelText(/Đang chia sẻ công khai/)).toHaveLength(1)
    const rieng = screen.getAllByLabelText(/Đang chia sẻ riêng cho người được mời/)
    expect(rieng).toHaveLength(1)
    expect(rieng[0]).toHaveAttribute('href', '/p/r')
    expect(screen.queryByTestId('page-rieng-link-a')).toBeNull()
    expect(screen.queryByTestId('page-rieng-link-c')).toBeNull()
  })

  // Dấu 🌐 vừa báo trạng thái vừa là đường TẮT sang bản công khai — không có nó
  // thì muốn xem trang khách nhìn thấy phải mở bảng chia sẻ rồi chép URL.
  it('dấu 🌐 là link mở trang đã chia sẻ ở tab mới', () => {
    render(
      <Tooltip.Provider delayDuration={0}>
        <Sidebar
          {...treeProps([meta('a'), meta('a1', { parentId: 'a' })], {
            publicHrefs: new Map([['a', '/p/so-tay']]),
          })}
        />
      </Tooltip.Provider>,
    )
    const link = screen.getByTestId('page-public-link-a')
    expect(link).toHaveAttribute('href', '/p/so-tay')
    expect(link).toHaveAttribute('target', '_blank')
    // Thiếu rel thì tab mới giữ được `window.opener` trỏ về app.
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
  })

  it('con chỉ hiện khi cha được mở; hàng con mang depth 1', async () => {
    const user = userEvent.setup()
    render(
      <Tooltip.Provider delayDuration={0}>
        <Sidebar {...treeProps([meta('a'), meta('a1', { parentId: 'a', title: 'Trang con' })])} />
      </Tooltip.Provider>,
    )
    expect(screen.queryByText('Trang con')).toBeNull()
    await user.click(screen.getByTestId('page-toggle-a'))
    const row = screen.getByText('Trang con').closest('li')
    expect(row).not.toBeNull()
    expect(row).toHaveAttribute('data-depth', '1')
  })

  it('nút + gọi onCreateChildPage với id của cha (nút luôn trong DOM, chỉ ẩn bằng CSS)', async () => {
    const user = userEvent.setup()
    const props = treeProps([meta('a')])
    render(
      <Tooltip.Provider delayDuration={0}>
        <Sidebar {...props} />
      </Tooltip.Provider>,
    )
    await user.click(screen.getByTestId('create-child-button-a'))
    expect(props.onCreateChildPage).toHaveBeenCalledWith('a')
  })

  it('hiện icon emoji trước tiêu đề khi meta.icon có mặt', () => {
    render(
      <Tooltip.Provider delayDuration={0}>
        <Sidebar {...treeProps([meta('a', { icon: '🚀' })])} />
      </Tooltip.Provider>,
    )
    expect(screen.getByText('🚀')).toBeInTheDocument()
  })

  // Nút Form / Được chia sẻ đã rời sidebar sang topbar của Main (side panel) —
  // các ca tương ứng nằm ở Main.test.tsx.
  it('nút thùng rác hiện số trang và gọi onOpenTrash', async () => {
    const user = userEvent.setup()
    const props = treeProps([meta('a')], { trashCount: 2 })
    render(
      <Tooltip.Provider delayDuration={0}>
        <Sidebar {...props} />
      </Tooltip.Provider>,
    )
    await user.click(screen.getByTestId('open-trash-button'))
    expect(props.onOpenTrash).toHaveBeenCalled()
    expect(screen.getByTestId('open-trash-button')).toHaveTextContent('Thùng rác (2)')
  })

  it('nút đóng menu mobile gọi onCloseMobile (vùng chạm ≥44px, ẩn desktop bằng CSS)', async () => {
    const user = userEvent.setup()
    const props = treeProps([meta('a')])
    render(
      <Tooltip.Provider delayDuration={0}>
        <Sidebar {...props} />
      </Tooltip.Provider>,
    )
    await user.click(screen.getByTestId('mobile-close-button'))
    expect(props.onCloseMobile).toHaveBeenCalled()
  })
})

// WHY: thu gọn/kéo giãn là hành vi MỚI (đợt polish UI) — không có test thì
// refactor sau này có thể lặng lẽ làm rơi persist hoặc kẹp biên.
describe('Sidebar - thu gọn và kéo giãn (desktop)', () => {
  beforeEach(() => {
    localStorage.removeItem('notion-test:sidebar-width')
    localStorage.removeItem('notion-test:sidebar-collapsed')
  })

  it('có onCollapse → hiện nút thu gọn, bấm gọi callback; không có → không render', async () => {
    const user = userEvent.setup()
    const onCollapse = vi.fn()
    const { unmount } = render(
      <Tooltip.Provider delayDuration={0}>
        <Sidebar {...treeProps([meta('a')], { onCollapse })} />
      </Tooltip.Provider>,
    )
    await user.click(screen.getByTestId('sidebar-collapse-button'))
    expect(onCollapse).toHaveBeenCalled()
    unmount()
    render(
      <Tooltip.Provider delayDuration={0}>
        <Sidebar {...treeProps([meta('a')])} />
      </Tooltip.Provider>,
    )
    expect(screen.queryByTestId('sidebar-collapse-button')).toBeNull()
  })

  it('collapsed=true thêm class collapsed (CSS desktop ẩn; drawer mobile không dùng class này)', () => {
    render(
      <Tooltip.Provider delayDuration={0}>
        <Sidebar {...treeProps([meta('a')], { collapsed: true })} />
      </Tooltip.Provider>,
    )
    expect(screen.getByTestId('sidebar').className).toContain('collapsed')
  })

  it('tay kéo: phím → / ← chỉnh 16px một nấc, cập nhật aria-valuenow và persist', async () => {
    const user = userEvent.setup()
    render(
      <Tooltip.Provider delayDuration={0}>
        <Sidebar {...treeProps([meta('a')])} />
      </Tooltip.Provider>,
    )
    const handle = screen.getByTestId('sidebar-resize-handle')
    expect(handle).toHaveAttribute('aria-valuenow', '240')
    handle.focus()
    await user.keyboard('{ArrowRight}')
    expect(handle).toHaveAttribute('aria-valuenow', '256')
    expect(localStorage.getItem('notion-test:sidebar-width')).toBe('256')
    await user.keyboard('{ArrowLeft}{ArrowLeft}')
    expect(handle).toHaveAttribute('aria-valuenow', '224')
  })

  it('bề rộng đọc từ localStorage bị kẹp về trần 45% viewport khi mount', () => {
    localStorage.setItem('notion-test:sidebar-width', '9999')
    render(
      <Tooltip.Provider delayDuration={0}>
        <Sidebar {...treeProps([meta('a')])} />
      </Tooltip.Provider>,
    )
    // jsdom mặc định innerWidth=1024 → trần hiệu dụng = round(1024×0.45) = 461.
    expect(screen.getByTestId('sidebar-resize-handle')).toHaveAttribute('aria-valuenow', '461')
    expect(screen.getByTestId('sidebar-resize-handle')).toHaveAttribute('aria-valuemax', '461')
  })
})

describe('chấm trạng thái bài trong sidebar', () => {
  it('trang thuộc luồng blog có chấm trạng thái kèm nhãn; trang thường không có', () => {
    renderSidebar([
      { ...page('a', 'Bài blog'), trangThaiBai: 'san_sang' },
      page('b', 'Trang thường', 1),
    ])
    expect(screen.getByTestId('page-status-dot-a')).toHaveAccessibleName('Sẵn sàng đăng')
    expect(screen.queryByTestId('page-status-dot-b')).not.toBeInTheDocument()
  })

  // `toHaveAccessibleName` ở trên chỉ đo `aria-label`. MÀU của chấm đến từ
  // `data-trang-thai` qua attribute selector trong App.css (không phải class
  // modifier — xem comment trong BadgeTrangThaiBai.tsx), nên xoá
  // thuộc tính đó đi thì chấm mất sạch màu mà ca trên vẫn xanh.
  it('chấm mang data-trang-thai — nguồn màu của chấm', () => {
    renderSidebar([{ ...page('a', 'Bài blog'), trangThaiBai: 'loi_dang' }])
    expect(screen.getByTestId('page-status-dot-a'))
      .toHaveAttribute('data-trang-thai', 'loi_dang')
  })

  it('chấm dang_dang có nhãn Đang đăng', () => {
    renderSidebar([{ ...page('a', 'Bài blog'), trangThaiBai: 'dang_dang' }])
    expect(screen.getByTestId('page-status-dot-a')).toHaveAccessibleName('Đang đăng')
    expect(screen.getByTestId('page-status-dot-a')).toHaveAttribute('data-trang-thai', 'dang_dang')
  })

  // Hai trạng thái gỡ. Chấm sidebar là nơi duy nhất KHÔNG đi qua
  // BadgeTrangThaiBai nên phải khoá riêng nhãn + data-trang-thai ở đây.
  it('chấm go_dang / da_go có nhãn gỡ và data-trang-thai để CSS tô màu', () => {
    renderSidebar([
      { ...page('a', 'Đang gỡ'), trangThaiBai: 'go_dang' },
      { ...page('b', 'Đã gỡ', 1), trangThaiBai: 'da_go' },
    ])
    expect(screen.getByTestId('page-status-dot-a')).toHaveAccessibleName('Gỡ đăng')
    expect(screen.getByTestId('page-status-dot-a')).toHaveAttribute('data-trang-thai', 'go_dang')
    expect(screen.getByTestId('page-status-dot-b')).toHaveAccessibleName('Đã gỡ')
    expect(screen.getByTestId('page-status-dot-b')).toHaveAttribute('data-trang-thai', 'da_go')
  })
})

describe('tab nhóm trong sidebar', () => {
  beforeEach(() => localStorage.clear())
  const cats = [{ id: 'c1', name: 'Công việc', order: 0 }]

  it('tab nhóm lọc cây: chỉ nhánh có gốc thuộc nhóm hiển thị', () => {
    const pages = [
      meta('a', { categoryId: 'c1' }),
      meta('a1', { parentId: 'a' }),
      meta('b'), // chưa phân loại → chỉ hiện ở "Tất cả"
    ]
    render(
      <Tooltip.Provider delayDuration={0}>
        <Sidebar {...treeProps(pages, { categories: cats, selectedCategoryId: 'c1' })} />
      </Tooltip.Provider>,
    )
    expect(screen.getByText('Trang a')).toBeInTheDocument()
    expect(screen.queryByText('Trang b')).toBeNull()
  })

  it('"Tất cả" hiện mọi trang, kể cả trang trỏ nhóm đã mất (dangling categoryId)', () => {
    const pages = [meta('a', { categoryId: 'da-xoa' }), meta('b')]
    render(
      <Tooltip.Provider delayDuration={0}>
        <Sidebar {...treeProps(pages, { categories: cats, selectedCategoryId: null })} />
      </Tooltip.Provider>,
    )
    expect(screen.getByText('Trang a')).toBeInTheDocument()
    expect(screen.getByText('Trang b')).toBeInTheDocument()
  })

  it('click tab gọi onSelectCategory đúng id; "Tất cả" gọi với null', async () => {
    const user = userEvent.setup()
    const props = treeProps([meta('a')], { categories: cats, selectedCategoryId: null })
    render(
      <Tooltip.Provider delayDuration={0}>
        <Sidebar {...props} />
      </Tooltip.Provider>,
    )
    await user.click(screen.getByRole('tab', { name: 'Công việc' }))
    expect(props.onSelectCategory).toHaveBeenCalledWith('c1')
    await user.click(screen.getByRole('tab', { name: 'Tất cả' }))
    expect(props.onSelectCategory).toHaveBeenCalledWith(null)
  })
})

// WHY: categoryCounts (useMemo ở Sidebar.tsx ~215-222) KHÔNG có test nào khác
// nào khoá con số — thay nó bằng `new Map()` thì mọi test cũ vẫn xanh, vì
// CategoryTabs đọc `counts.get(id) ?? 0` nên Map rỗng chỉ khiến mọi ô hiện 0,
// không văng lỗi. CategoryTabs.test.tsx không lộ lỗ hổng này vì nó mock hẳn
// prop `counts`, không đụng tới useMemo thật của Sidebar. Test dưới đây dựng
// Sidebar thật (không mock counts) rồi đọc số qua droplist.
describe('categoryCounts trong droplist (Sidebar) — số nhánh gốc mỗi tab', () => {
  beforeEach(() => localStorage.clear())

  const cats2 = [
    { id: 'c1', name: 'Công việc', order: 0 },
    { id: 'c2', name: 'Cá nhân', order: 1 },
  ]
  // Số cố ý KHÔNG trùng nhau (c1=2, c2=1, Tất cả=4) — trùng số là kẽ hở khiến
  // test có thể xanh giả dù đọc nhầm cột.
  const pages = [
    meta('a', { categoryId: 'c1' }),
    meta('a1', { parentId: 'a' }), // con của a — KHÔNG tính là nhánh gốc riêng
    meta('b', { categoryId: 'c1' }),
    meta('c', { categoryId: 'c2' }),
    meta('d'), // chưa phân loại — chỉ cộng vào "Tất cả"
  ]

  /** Đọc đúng ô số trong ĐÚNG dòng của droplist — không getByText('N') chung
   *  chung trên toàn document, vì nhiều dòng có thể trùng số hiển thị. */
  function countInRow(rowTestid: string): string | null {
    const row = screen.getByTestId(rowTestid)
    return row.querySelector('.category-picker-count')?.textContent ?? null
  }

  it('mỗi nhóm hiện đúng số nhánh gốc của nhóm đó; "Tất cả" hiện tổng nhánh gốc', async () => {
    const user = userEvent.setup()
    render(
      <Tooltip.Provider delayDuration={0}>
        <Sidebar {...treeProps(pages, { categories: cats2, selectedCategoryId: null })} />
      </Tooltip.Provider>,
    )
    await user.click(screen.getByTestId('category-picker-button'))
    // c1 = {a, b} (a1 là con của a, không tự là gốc) → 2 nhánh gốc.
    expect(countInRow('category-picker-item-c1')).toBe('2')
    // c2 = {c} → 1 nhánh gốc.
    expect(countInRow('category-picker-item-c2')).toBe('1')
    // Tất cả = {a, b, c, d} (a1 là con) → 4 nhánh gốc.
    expect(countInRow('category-picker-item-all')).toBe('4')
  })
})

describe('lọc theo nhãn trong sidebar', () => {
  const pages = [
    { ...page('p1', 'Gốc A', 0), nhan: ['Kế hoạch'] },
    { ...page('p2', 'Con của A', 1), parentId: 'p1', nhan: ['kế hoạch', 'Blog'] },
    page('p3', 'Gốc B', 2),
  ]
  const danhSach = [{ nhan: 'Kế hoạch', soTrang: 2 }, { nhan: 'Blog', soTrang: 1 }]

  it('menu Nhãn liệt kê nhãn kèm số trang; chọn → onLocNhan(nhãn) và menu đóng', async () => {
    const onLocNhan = vi.fn()
    renderSidebar(pages, { danhSachNhan: danhSach, onLocNhan })
    await userEvent.click(screen.getByTestId('menu-nhan-button'))
    expect(screen.getByTestId('menu-nhan-item-0')).toHaveTextContent('Kế hoạch')
    expect(screen.getByTestId('menu-nhan-item-0')).toHaveTextContent('2')
    await userEvent.click(screen.getByTestId('menu-nhan-item-1'))
    expect(onLocNhan).toHaveBeenCalledWith('Blog')
    expect(screen.queryByTestId('menu-nhan-popover')).not.toBeInTheDocument()
  })

  it('mục active so theo khoá không phân biệt hoa/thường (nhanDangLoc khác dạng viết canonical)', async () => {
    renderSidebar(pages, { danhSachNhan: danhSach, nhanDangLoc: 'kế hoạch' })
    await userEvent.click(screen.getByTestId('menu-nhan-button'))
    expect(screen.getByTestId('menu-nhan-item-0').className).toContain('active')
    expect(screen.getByTestId('menu-nhan-item-1').className).not.toContain('active')
  })

  it('kho chưa có nhãn: menu hiện dòng trống, không mục nào', async () => {
    renderSidebar(pages, { danhSachNhan: [] })
    await userEvent.click(screen.getByTestId('menu-nhan-button'))
    expect(screen.getByTestId('menu-nhan-trong')).toHaveTextContent('Chưa có nhãn nào')
  })

  it('đang lọc: thanh "Đang lọc #x · n trang" thay tab nhóm; cây thay bằng danh sách PHẲNG mọi cấp', () => {
    renderSidebar(pages, { danhSachNhan: danhSach, nhanDangLoc: 'kế hoạch' })
    expect(screen.getByTestId('loc-nhan-bar')).toHaveTextContent('Đang lọc #kế hoạch · 2 trang')
    expect(screen.queryByTestId('category-picker-button')).not.toBeInTheDocument()
    // Trang con hiện ở cấp 0 và không cần mở rộng cha
    const items = screen.getAllByRole('listitem')
    expect(items.map((li) => li.getAttribute('data-depth'))).toEqual(['0', '0'])
    expect(screen.getByRole('button', { name: 'Con của A' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Gốc B' })).not.toBeInTheDocument()
  })

  it('nút ✕ trên thanh lọc → onLocNhan(null)', async () => {
    const onLocNhan = vi.fn()
    renderSidebar(pages, { danhSachNhan: danhSach, nhanDangLoc: 'Blog', onLocNhan })
    await userEvent.click(screen.getByTestId('loc-nhan-bo'))
    expect(onLocNhan).toHaveBeenCalledWith(null)
  })

  it('đang lọc: handle kéo bị disabled (danh sách phẳng không phải cây)', () => {
    // Đường kéo thả thật đi qua dnd-kit; ở đây chốt ở API: handle kéo bị disabled.
    renderSidebar(pages, { danhSachNhan: danhSach, nhanDangLoc: 'Blog' })
    expect(screen.getByTestId('page-drag-handle-p2')).toBeDisabled()
  })

  it('đang lọc mà nhãn không còn trang nào: thanh vẫn hiện 0 trang, danh sách rỗng', () => {
    renderSidebar([page('p3', 'Gốc B', 2)], { danhSachNhan: [], nhanDangLoc: 'Blog' })
    expect(screen.getByTestId('loc-nhan-bar')).toHaveTextContent('0 trang')
    expect(screen.queryAllByRole('listitem')).toHaveLength(0)
  })
})
