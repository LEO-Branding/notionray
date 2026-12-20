import { render } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import * as Tooltip from '@radix-ui/react-tooltip'
import Sidebar from './Sidebar'

// Đường `.page-item.dragging` phải được test chạm isDragging:
// jsdom không giả lập được thao tác kéo thật của dnd-kit, nên stub useSortable
// trả isDragging=true và khoá (1) className gắn đúng, (2) rule CSS dùng thang
// bóng THEO THEME (--shadow-2) — sidebar đổi theme, thang on-dark ở light
// sẽ là bóng đen 45% chói gắt trên nền #f7f6f3.
vi.mock('@dnd-kit/sortable', async (importOriginal) => {
  const orig = await importOriginal<typeof import('@dnd-kit/sortable')>()
  return {
    ...orig,
    useSortable: () => ({
      attributes: {},
      listeners: {},
      setNodeRef: () => {},
      transform: null,
      transition: undefined,
      isDragging: true,
    }),
  }
})

const props = {
  pages: [{ id: 'p1', title: 'Trang 1', order: 0, createdAt: '2026-01-01T00:00:00.000Z' }],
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
}

describe('.page-item.dragging', () => {
  it('isDragging=true thì <li> mang class dragging', () => {
    const { container } = render(
      <Tooltip.Provider delayDuration={0}>
        <Sidebar {...props} />
      </Tooltip.Provider>,
    )
    const item = container.querySelector('li.page-item')
    expect(item?.classList.contains('dragging')).toBe(true)
  })

  it('rule CSS dùng --shadow-2 (thang theo theme, khớp sidebar theo theme)', () => {
    const appCss = readFileSync(
      path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'App.css'),
      'utf8',
    )
    const rule = /\.page-item\.dragging\s*\{([^}]*)\}/.exec(appCss)
    expect(rule, 'rule .page-item.dragging phải tồn tại').not.toBeNull()
    expect(rule![1]).toMatch(/box-shadow:\s*var\(--shadow-2\)/)
  })
})
