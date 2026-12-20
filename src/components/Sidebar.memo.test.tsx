import { describe, expect, it, vi } from 'vitest'
import { render } from '@testing-library/react'
import * as Tooltip from '@radix-ui/react-tooltip'
import Sidebar from './Sidebar'
import type { PageMeta } from '../collab/workspace'
import { buildPageTree, filterPagesByCategory } from '../utils/pageTree'

// Lọc + dựng cây nằm THẲNG trong thân Sidebar, mà
// Sidebar setState theo mỗi pointermove khi kéo trang (handleDragMove) ⇒ toàn
// bộ vòng lọc chạy lại mỗi frame. Bọc useMemo thì render lại với cùng đầu vào
// không được tính lại nữa. Mock giữ nguyên phần thực thi thật, chỉ đếm lượt gọi.
vi.mock('../utils/pageTree', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../utils/pageTree')>()
  return {
    ...actual,
    filterPagesByCategory: vi.fn(actual.filterPagesByCategory),
    buildPageTree: vi.fn(actual.buildPageTree),
  }
})

function page(id: string, order: number, extra: Partial<PageMeta> = {}): PageMeta {
  return { id, title: id, order, createdAt: '2026-08-05T00:00:00.000Z', ...extra }
}

function props(pages: PageMeta[], selectedCategoryId: string | null) {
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
    categories: [{ id: 'c1', name: 'Công việc', order: 0 }],
    selectedCategoryId,
    onSelectCategory: vi.fn(),
    onCreateCategory: vi.fn(),
    onRenameCategory: vi.fn(),
    onDeleteCategory: vi.fn(),
    onSetPageCategory: vi.fn(),
    danhSachNhan: [],
    nhanDangLoc: null,
    onLocNhan: vi.fn(),
  }
}

describe('Sidebar — memo hoá cây trang', () => {
  it('render lại với cùng pages/nhóm KHÔNG lọc và dựng cây lại lần nữa', () => {
    const pages = [page('a', 0, { categoryId: 'c1' }), page('b', 1)]
    const p = props(pages, 'c1')
    const { rerender } = render(
      <Tooltip.Provider delayDuration={0}>
        <Sidebar {...p} />
      </Tooltip.Provider>,
    )
    const filterCallsAfterFirst = vi.mocked(filterPagesByCategory).mock.calls.length
    const buildCallsAfterFirst = vi.mocked(buildPageTree).mock.calls.length
    expect(filterCallsAfterFirst).toBeGreaterThan(0)

    rerender(
      <Tooltip.Provider delayDuration={0}>
        <Sidebar {...p} />
      </Tooltip.Provider>,
    )

    expect(vi.mocked(filterPagesByCategory).mock.calls.length).toBe(filterCallsAfterFirst)
    expect(vi.mocked(buildPageTree).mock.calls.length).toBe(buildCallsAfterFirst)
  })

  it('đổi tab nhóm thì lọc lại (memo không được giữ kết quả cũ)', () => {
    const pages = [page('a', 0, { categoryId: 'c1' }), page('b', 1)]
    const { rerender } = render(
      <Tooltip.Provider delayDuration={0}>
        <Sidebar {...props(pages, 'c1')} />
      </Tooltip.Provider>,
    )
    const truoc = vi.mocked(filterPagesByCategory).mock.calls.length

    rerender(
      <Tooltip.Provider delayDuration={0}>
        <Sidebar {...props(pages, null)} />
      </Tooltip.Provider>,
    )

    expect(vi.mocked(filterPagesByCategory).mock.calls.length).toBeGreaterThan(truoc)
  })
})
