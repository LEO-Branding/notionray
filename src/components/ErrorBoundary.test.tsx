import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import 'fake-indexeddb/auto'
import * as Y from 'yjs'
import { IndexeddbPersistence } from 'y-indexeddb'
import ErrorBoundary from './ErrorBoundary'

function Bomb(): never {
  throw new Error('nổ có chủ đích')
}

/**
 * Render một cây đã hỏng, nuốt hai kênh log lỗi: React tự gọi console.error khi
 * boundary bắt được, còn jsdom bắn lỗi render qua window 'error' (kênh riêng,
 * không đi qua console.error). Nuốt CÓ CHỦ ĐÍCH để giữ tiêu chí "suite không
 * console error".
 */
function renderCrashed(): () => void {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const suppressJsdomError = (event: Event) => event.preventDefault()
  window.addEventListener('error', suppressJsdomError)
  render(
    <ErrorBoundary>
      <Bomb />
    </ErrorBoundary>,
  )
  return () => window.removeEventListener('error', suppressJsdomError)
}

async function deleteDb(name: string): Promise<void> {
  await new Promise<void>((resolve) => {
    const req = indexedDB.deleteDatabase(name)
    req.onsuccess = () => resolve()
    req.onerror = () => resolve()
    req.onblocked = () => resolve()
  })
}

describe('ErrorBoundary', () => {
  beforeEach(async () => {
    await deleteDb('notion-test:workspace')
    await deleteDb('notion-test:page:p1')
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('con render bình thường → hiển thị nguyên vẹn, không có fallback', () => {
    render(
      <ErrorBoundary>
        <p>nội dung lành</p>
      </ErrorBoundary>,
    )
    expect(screen.getByText('nội dung lành')).toBeInTheDocument()
    expect(screen.queryByTestId('error-boundary-fallback')).not.toBeInTheDocument()
  })

  it('con ném lỗi → fallback hiện, có nút tải lại trang và nút cứu dữ liệu', () => {
    const cleanup = renderCrashed()
    try {
      expect(screen.getByTestId('error-boundary-fallback')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Tải lại trang' })).toBeInTheDocument()
      // Không có nút "Tải xuống dữ liệu" (một <a> xuất localStorage): nó chết
      // cùng nền CRDT; nút cứu hộ đọc thẳng IndexedDB.
      expect(screen.queryByRole('link', { name: 'Tải xuống dữ liệu' })).not.toBeInTheDocument()
      expect(screen.getByTestId('rescue-download-button')).toBeInTheDocument()
      expect(screen.getByText(/IndexedDB/)).toBeInTheDocument()
    } finally {
      cleanup()
    }
  })

  it('bấm cứu dữ liệu khi IndexedDB có nội dung → tải file xuống và báo số bản ghi', async () => {
    // Dựng dữ liệu thật bằng chính IndexeddbPersistence (lý do ở rescue.test.ts).
    const doc = new Y.Doc()
    const persistence = new IndexeddbPersistence('notion-test:page:p1', doc)
    await persistence.whenSynced
    const stored = new Promise<void>((resolve) => doc.once('update', () => setTimeout(resolve, 20)))
    const text = new Y.XmlText()
    text.insert(0, 'chữ cần cứu')
    doc.getXmlFragment('document-store').insert(0, [text])
    await stored
    await persistence.destroy()
    doc.destroy()

    let downloadedName = ''
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      downloadedName = this.download
    })

    const cleanup = renderCrashed()
    try {
      await userEvent.setup().click(screen.getByTestId('rescue-download-button'))
      expect(await screen.findByText(/Đã tải xuống 1 bản ghi/)).toBeInTheDocument()
      expect(downloadedName).toMatch(/^notionray-cuu-du-lieu-.*\.json$/)
    } finally {
      cleanup()
    }
  })

  it('bấm cứu dữ liệu khi máy không có dữ liệu cục bộ → nói rõ là không có, không tải file rỗng', async () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const cleanup = renderCrashed()
    try {
      await userEvent.setup().click(screen.getByTestId('rescue-download-button'))
      expect(await screen.findByText(/Không thấy dữ liệu nào lưu trong trình duyệt này/)).toBeInTheDocument()
      expect(click).not.toHaveBeenCalled()
    } finally {
      cleanup()
    }
  })
})
