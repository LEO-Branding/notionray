import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { act } from '@testing-library/react'
import React from 'react'
import * as Y from 'yjs'
import 'fake-indexeddb/auto' // vá indexedDB toàn cục cho jsdom

vi.mock('@hocuspocus/provider', () => ({
  HocuspocusProviderWebsocket: class {
    on() {}
    destroy() {}
  },
  HocuspocusProvider: class {
    opts: Record<string, unknown>
    attached = false
    destroyed = false
    constructor(opts: Record<string, unknown>) {
      this.opts = opts
    }
    attach() {
      this.attached = true
    }
    destroy() {
      this.destroyed = true
    }
  },
}))

import { useWorkspace, useWorkspacePages, useWorkspaceCategories } from './hooks'
import { upsertPageMeta, createCategory } from './workspace'
import { openedDocCountForTest } from './docManager'
import { resetConnectionForTest } from './connection'

beforeEach(() => {
  localStorage.clear()
  resetConnectionForTest()
})

describe('hooks — StrictMode', () => {
  it('useWorkspace kỳ vọng: doc không bị destroy dưới React 18 StrictMode', async () => {
    // Component dùng useWorkspace + useWorkspacePages, sẽ mount thêm lần trong StrictMode.
    // useWorkspace() trả null cho tới khi effect mở doc xong (xem hooks.ts) — component
    // phải tự xử lý trạng thái "đang mở" trước khi có handle thật.
    function TestComponent() {
      const handle = useWorkspace()
      const pages = useWorkspacePages(handle?.doc ?? null)
      if (handle === null) return <div data-testid="loading">đang mở...</div>
      return <div data-testid="page-count">{pages.length} trang</div>
    }

    const { unmount } = render(
      <React.StrictMode>
        <TestComponent />
      </React.StrictMode>,
    )

    // Chờ effect mở doc xong (handle non-null → render "page-count")
    await waitFor(() => {
      expect(screen.getByTestId('page-count')).toBeInTheDocument()
    })

    // Assert doc không bị destroy (core assertion — doc vẫn sống dù StrictMode)
    let h = openDoc('workspace')
    expect(h.doc.isDestroyed).toBe(false)
    h.release()

    // Thao tác lên doc phải thành công (chứng tỏ doc vẫn sống)
    h = openDoc('workspace')
    expect(() => {
      upsertPageMeta(h.doc, {
        id: 'test-page',
        title: 'Trang test',
        order: 0,
        createdAt: '2026-08-01T00:00:00Z',
      })
    }).not.toThrow()
    h.release()

    // Cleanup: unmount component + assert doc được close hết (refs=0, không leak)
    unmount()
    expect(openedDocCountForTest()).toBe(0)
  })
})

// Helper import để tái sử dụng
import { openDoc } from './docManager'

describe('useWorkspaceCategories', () => {
  it('trả danh sách nhóm, cập nhật khi CRDT đổi, doc null → mảng rỗng', () => {
    const doc = new Y.Doc()
    function TestComponent({ target }: { target: Y.Doc | null }) {
      const categories = useWorkspaceCategories(target)
      return <div data-testid="cat-names">{categories.map((c) => c.name).join(',')}</div>
    }
    const { rerender } = render(<TestComponent target={doc} />)
    expect(screen.getByTestId('cat-names').textContent).toBe('')
    act(() => {
      createCategory(doc, 'Công việc')
    })
    expect(screen.getByTestId('cat-names').textContent).toBe('Công việc')
    rerender(<TestComponent target={null} />)
    expect(screen.getByTestId('cat-names').textContent).toBe('')
  })
})
