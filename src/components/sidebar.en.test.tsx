import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import * as Tooltip from '@radix-ui/react-tooltip'
import type { ComponentProps } from 'react'
import type { PageMeta } from '../collab/workspace'
import type { ConnectionStatus } from '../collab/connection'
import { TRAN_NHAN_MANG, TRAN_NHAN_MUC, kiemTraNhan } from '../collab/nhan'
import { THEME_STORAGE_KEY } from '../theme/themePreference'
import { ThemeProvider } from '../theme/ThemeProvider'
import { installDefaultMatchMedia } from '../test/blocknoteJsdomPolyfills'
import { DANH_SACH_TRANG_THAI_BAI } from '../collab/baiBlog'
import { dungNgonNgu } from '../test/ngonNgu'
import { khangDinhKhongConViet } from '../test/khangDinhEn'
import Sidebar from './Sidebar'
import Breadcrumb from './Breadcrumb'
import MenuNhan from './MenuNhan'
import NhanTrang from './NhanTrang'
import BadgeTrangThaiBai, { nhanTrangThai } from './BadgeTrangThaiBai'
import ThemeToggleButton from './ThemeToggleButton'
import ConnectionIndicator from './ConnectionIndicator'

installDefaultMatchMedia()

// Mock chỉ nguồn trạng thái kết nối (store websocket), không phải component đang kiểm.
let trangThaiKetNoi: ConnectionStatus = 'no-key'
vi.mock('../collab/hooks', () => ({ useConnectionStatus: () => trangThaiKetNoi }))

function trang(id: string, title: string, over: Partial<PageMeta> = {}): PageMeta {
  return { id, title, order: 0, createdAt: '', ...over }
}

function dungSidebar(over: Partial<ComponentProps<typeof Sidebar>> = {}) {
  return render(
    <Tooltip.Provider delayDuration={0}>
      <Sidebar
        pages={[
          trang('p1', 'Alpha', { trangThaiBai: 'y_tuong' }),
          trang('p2', 'Beta'),
          trang('p3', 'Gamma'),
        ]}
        activePageId={null}
        onSelectPage={vi.fn()}
        onCreatePage={vi.fn()}
        onCreateFromTemplate={vi.fn()}
        onDeletePage={vi.fn()}
        onMovePage={vi.fn()}
        publicHrefs={new Map([['p2', '/p/x']])}
        riengHrefs={new Map([['p3', '/p/y']])}
        onOpenSearch={vi.fn()}
        onCreateChildPage={vi.fn()}
        onOpenTrash={vi.fn()}
        trashCount={2}
        mobileOpen={false}
        onCloseMobile={vi.fn()}
        onCollapse={vi.fn()}
        categories={[{ id: 'c1', name: 'Work', order: 0 }]}
        selectedCategoryId={null}
        onSelectCategory={vi.fn()}
        onCreateCategory={vi.fn()}
        onRenameCategory={vi.fn()}
        onDeleteCategory={vi.fn()}
        onSetPageCategory={vi.fn()}
        danhSachNhan={[{ nhan: 'blog', soTrang: 2 }]}
        nhanDangLoc={null}
        onLocNhan={vi.fn()}
        {...over}
      />
    </Tooltip.Provider>,
  )
}

beforeEach(async () => {
  localStorage.clear()
  trangThaiKetNoi = 'no-key'
  await dungNgonNgu('en')
})
afterEach(async () => {
  await dungNgonNgu('vi')
})

describe('sidebar ở tiếng Anh', () => {
  it('khối chính: không chữ Việt, không tên khoá; nhãn không dấu đúng giá trị', () => {
    const { container } = dungSidebar()
    khangDinhKhongConViet(container)
    expect(screen.getByRole('heading', { name: 'Pages' })).toBeInTheDocument()
    expect(screen.getByTestId('create-page-button')).toHaveTextContent('+ New page')
    expect(screen.getByTestId('create-from-template-button')).toHaveTextContent('From template')
    expect(screen.getByTestId('open-trash-button')).toHaveTextContent('Trash (2)')
    expect(screen.getByLabelText('Drag to move Alpha')).toBeInTheDocument()
    expect(screen.getByLabelText('Create a subpage in Beta')).toBeInTheDocument()
    expect(screen.getByLabelText('Delete page Beta')).toBeInTheDocument()
    expect(screen.getByLabelText('Shared publicly — open Beta in a new tab')).toHaveAttribute(
      'title',
      'Open the shared page in a new tab',
    )
    expect(screen.getByLabelText('Shared privately with invited people — open Gamma in a new tab')).toBeInTheDocument()
    expect(screen.getByTestId('page-status-dot-p1')).toHaveAttribute('aria-label', 'Idea')
    expect(screen.getByTestId('sidebar-resize-handle')).toHaveAttribute('aria-label', 'Resize sidebar')
    expect(screen.getByTestId('mobile-close-button')).toHaveAttribute('aria-label', 'Close menu')
  })

  it('hàng công cụ: tìm kiếm, thu gọn, nhãn', () => {
    dungSidebar()
    expect(screen.getByTestId('open-search-button')).toHaveAttribute('aria-label', 'Search (Ctrl+K)')
    expect(screen.getByTestId('sidebar-collapse-button')).toHaveAttribute('aria-label', 'Collapse sidebar')
    expect(screen.getByTestId('menu-nhan-button')).toHaveAttribute('aria-label', 'Filter by tag')
    expect(screen.getByTestId('menu-nhan-button')).toHaveTextContent('Tags')
  })

  it('tab nhóm: "All" và id null vẫn là sentinel, droplist và menu bằng tiếng Anh', async () => {
    const user = userEvent.setup()
    const onSelectCategory = vi.fn()
    const { container } = dungSidebar({ onSelectCategory })
    expect(screen.getByTestId('category-tab-all')).toHaveTextContent('All')
    expect(screen.getByRole('tablist', { name: 'Page groups' })).toBeInTheDocument()
    await user.click(screen.getByTestId('category-tab-all'))
    expect(onSelectCategory).toHaveBeenCalledWith(null)

    await user.click(screen.getByTestId('category-picker-button'))
    expect(screen.getByLabelText('Search groups')).toHaveAttribute('placeholder', 'Search groups…')
    await user.type(screen.getByLabelText('Search groups'), 'zzz')
    expect(screen.getByText('No group matches')).toBeInTheDocument()
    await user.clear(screen.getByLabelText('Search groups'))
    expect(screen.getByTestId('category-picker-item-all')).toHaveTextContent('All')
    await user.keyboard('{Escape}')

    await user.click(screen.getByTestId('category-menu-button-c1'))
    expect(screen.getByRole('menuitem', { name: 'Rename' })).toBeInTheDocument()
    await user.click(screen.getByTestId('category-delete-button'))
    expect(screen.getByText('Pages are not deleted — they just lose their grouping.')).toBeInTheDocument()
    expect(screen.getByTestId('category-delete-confirm')).toHaveTextContent('Delete group')
    khangDinhKhongConViet(container)
    khangDinhKhongConViet(screen.getByTestId('category-tab-menu'))
    expect(screen.getByLabelText('Options for group Work')).toBeInTheDocument()
    expect(screen.getByLabelText('Add group')).toBeInTheDocument()
    expect(screen.getByLabelText('Search and pick a group')).toBeInTheDocument()
  })

  it('đang lọc theo nhãn: số ít và số nhiều', () => {
    const { container, unmount } = dungSidebar({
      pages: [trang('p1', 'Alpha', { nhan: ['blog'] })],
      nhanDangLoc: 'blog',
    })
    const dong = screen.getByTestId('loc-nhan-bar')
    expect(dong).toHaveTextContent('Filtering by #blog · 1 page')
    expect(dong).not.toHaveTextContent('pages')
    expect(screen.getByLabelText('Clear tag filter')).toBeInTheDocument()
    khangDinhKhongConViet(container)
    unmount()
    dungSidebar({
      pages: [trang('p1', 'Alpha', { nhan: ['blog'] }), trang('p2', 'Beta', { nhan: ['blog'] })],
      nhanDangLoc: 'blog',
    })
    expect(screen.getByTestId('loc-nhan-bar')).toHaveTextContent('Filtering by #blog · 2 pages')
  })
})

describe('Breadcrumb ở tiếng Anh', () => {
  it('aria-label bằng tiếng Anh', () => {
    const { container } = render(
      <Breadcrumb trail={[trang('a', 'A'), trang('b', 'B')]} onSelectPage={vi.fn()} />,
    )
    expect(screen.getByTestId('breadcrumb')).toHaveAttribute('aria-label', 'Page path')
    khangDinhKhongConViet(container)
  })
})

describe('MenuNhan ở tiếng Anh', () => {
  it('danh sách rỗng và có nhãn', async () => {
    const user = userEvent.setup()
    const { unmount } = render(
      <Tooltip.Provider>
        <MenuNhan danhSach={[]} nhanDangLoc={null} onChon={vi.fn()} />
      </Tooltip.Provider>,
    )
    await user.click(screen.getByTestId('menu-nhan-button'))
    expect(screen.getByTestId('menu-nhan-trong')).toHaveTextContent(
      'No tags yet — add one in the "+ Tag" box under the page title.',
    )
    khangDinhKhongConViet(screen.getByTestId('menu-nhan-popover'))
    unmount()
    render(
      <Tooltip.Provider>
        <MenuNhan danhSach={[{ nhan: 'blog', soTrang: 2 }]} nhanDangLoc="blog" onChon={vi.fn()} />
      </Tooltip.Provider>,
    )
    await user.click(screen.getByTestId('menu-nhan-button'))
    expect(screen.getByTestId('menu-nhan-bo')).toHaveTextContent('Clear filter')
    khangDinhKhongConViet(screen.getByTestId('menu-nhan-popover'))
  })
})

describe('NhanTrang ở tiếng Anh', () => {
  function dung(over: Partial<ComponentProps<typeof NhanTrang>> = {}) {
    const onLoi = vi.fn()
    const r = render(
      <NhanTrang
        pageId="p1"
        nhan={['Plan', 'Blog']}
        goiY={[]}
        onSetNhan={vi.fn()}
        onLocNhan={vi.fn()}
        onLoi={onLoi}
        {...over}
      />,
    )
    return { ...r, onLoi }
  }

  it('nhãn không dấu và thuộc tính bằng tiếng Anh', () => {
    const { container } = dung()
    expect(screen.getByTestId('nhan-nhap')).toHaveAttribute('placeholder', '+ Tag')
    expect(screen.getByLabelText('Add tag')).toBeInTheDocument()
    expect(screen.getByLabelText('Remove tag Plan')).toBeInTheDocument()
    expect(screen.getByTestId('nhan-chip-0')).toHaveAttribute('title', 'Filter pages by tag Plan')
    khangDinhKhongConViet(container)
  })

  it('nhãn trùng → câu tiếng Anh', async () => {
    const { onLoi } = dung()
    await userEvent.type(screen.getByTestId('nhan-nhap'), 'BLOG{Enter}')
    expect(onLoi).toHaveBeenCalledWith('Page already has the tag "Blog".')
  })

  it('quá trần nhãn → câu tiếng Anh có số trần', async () => {
    const { onLoi } = dung({ nhan: Array.from({ length: TRAN_NHAN_MANG }, (_, i) => `n${i}`) })
    await userEvent.type(screen.getByTestId('nhan-nhap'), 'one more{Enter}')
    expect(onLoi).toHaveBeenCalledWith(`At most ${TRAN_NHAN_MANG} tags per page.`)
    khangDinhKhongConViet(onLoi.mock.calls[0][0] as string)
  })

  it('nhãn quá dài → câu tiếng Anh có số trần', async () => {
    const { onLoi } = dung({ nhan: [] })
    await userEvent.type(screen.getByTestId('nhan-nhap'), 'x'.repeat(TRAN_NHAN_MUC + 1) + '{Enter}')
    expect(onLoi).toHaveBeenCalledWith(`Each tag can be at most ${TRAN_NHAN_MUC} characters.`)
  })
})

describe('kiemTraNhan trả mã lỗi, không câu chữ', () => {
  it('mã và tham số', () => {
    expect(kiemTraNhan(Array.from({ length: TRAN_NHAN_MANG + 1 }, (_, i) => `n${i}`))).toEqual({
      ma: 'quaTranMang',
      tran: TRAN_NHAN_MANG,
    })
    expect(kiemTraNhan(['a', ' '])).toEqual({ ma: 'rong' })
    expect(kiemTraNhan(['a', 'A'])).toEqual({ ma: 'trung' })
  })
})

describe('BadgeTrangThaiBai ở tiếng Anh', () => {
  it('nhanTrangThai: khác chuỗi Việt, không phải tên khoá', () => {
    expect(nhanTrangThai('y_tuong')).toBe('Idea')
    for (const tt of DANH_SACH_TRANG_THAI_BAI) khangDinhKhongConViet(nhanTrangThai(tt))
  })

  it('nút vào luồng và menu mọi trạng thái', async () => {
    const user = userEvent.setup()
    const { container, unmount } = render(
      <BadgeTrangThaiBai pageId="p1" trangThai={undefined} onSetTrangThai={vi.fn()} />,
    )
    expect(screen.getByTestId('nut-vao-luong-blog')).toHaveTextContent('Add to blog flow')
    khangDinhKhongConViet(container)
    unmount()
    const r = render(<BadgeTrangThaiBai pageId="p1" trangThai="dang_dang" onSetTrangThai={vi.fn()} />)
    expect(screen.getByTestId('badge-trang-thai-bai')).toHaveTextContent('Publishing')
    await user.click(screen.getByTestId('badge-trang-thai-bai'))
    const menu = screen.getByRole('listbox', { name: 'Post status' })
    for (const tt of DANH_SACH_TRANG_THAI_BAI) expect(within(menu).getByTestId(`chon-trang-thai-${tt}`)).toHaveTextContent(nhanTrangThai(tt))
    expect(screen.getByTestId('go-khoi-luong-blog')).toHaveTextContent('Remove from blog flow')
    khangDinhKhongConViet(r.container)
  })
})

describe('ThemeToggleButton ở tiếng Anh', () => {
  it.each([
    ['light', 'Light'],
    ['dark', 'Dark'],
    [null, 'System'],
  ])('pref %s → %s', (pref, ten) => {
    if (pref !== null) localStorage.setItem(THEME_STORAGE_KEY, pref)
    const { container } = render(
      <Tooltip.Provider>
        <ThemeProvider>
          <ThemeToggleButton />
        </ThemeProvider>
      </Tooltip.Provider>,
    )
    const nut = screen.getByTestId('theme-toggle-button')
    expect(nut).toHaveAttribute('aria-label', `Change theme — now: ${ten}`)
    expect(nut).toHaveTextContent('Theme')
    khangDinhKhongConViet(container)
  })
})

describe('ConnectionIndicator ở tiếng Anh', () => {
  it.each([
    ['no-key', 'Saved on this device only'],
    ['connecting', 'Connecting…'],
    ['connected', 'Synced in real time'],
    ['disconnected', 'Disconnected — still saved on this device'],
    ['unauthorized', 'Key rejected — saved on this device only'],
  ] as const)('%s', (status, chu) => {
    trangThaiKetNoi = status
    const { container } = render(<ConnectionIndicator />)
    expect(screen.getByTestId('connection-indicator')).toHaveTextContent(chu)
    khangDinhKhongConViet(container)
  })
})
