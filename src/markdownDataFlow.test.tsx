import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import 'fake-indexeddb/auto' // vá indexedDB toàn cục cho jsdom — xem docManager.test.ts
import App from './App'
import { resetConnectionForTest } from './collab/connection'
import { downloadBlob } from './utils/downloadBlob'
import { installBlocknotePolyfills, installDefaultMatchMedia } from './test/blocknoteJsdomPolyfills'

// Mock TOÀN BỘ module thay vì chỉ
// spy `HTMLAnchorElement.prototype.click` — cho phép bắt CHÍNH XÁC 3 tham số
// `downloadBlob` nhận được (filename, content, mimeType).
vi.mock('./utils/downloadBlob', () => ({ downloadBlob: vi.fn() }))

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

beforeEach(async () => {
  localStorage.clear()
  resetConnectionForTest()
  await resetWorkspaceIndexedDb()
})
afterEach(() => vi.restoreAllMocks())

/** Vùng soạn thảo THẬT (duy nhất) — chờ chunk Editor `lazy()` nạp xong. */
async function findEditable(): Promise<HTMLElement> {
  return await waitFor(
    () => {
      const editable = document.querySelector<HTMLElement>('[contenteditable="true"]')
      if (!editable) throw new Error('Chưa mount được vùng soạn thảo của BlockNote')
      return editable
    },
    { timeout: 5000 },
  )
}

describe('markdown import/export UI', () => {
  it('nhập file .md → tạo trang mới với title = tên file, hiện trong sidebar, có toast', async () => {
    const user = userEvent.setup()
    render(<App />)
    // Trạng thái rỗng gồm tiêu đề + mô tả — chờ tiêu đề là đủ tín hiệu đồng bộ.
    await screen.findByText('Chưa có trang nào')

    const file = new File(['# Tiêu đề\n\nnội dung đoạn văn'], 'Ghi chú họp.md', { type: 'text/markdown' })
    // DataSection giờ nằm trong popover icon ⇅ (đợt polish UI) — mở trước.
    await user.click(screen.getByTestId('sidebar-tool-data'))
    await user.upload(await screen.findByTestId('import-md-input'), file)

    // Scope vào toast-host: DndContext của Sidebar cũng dựng một live-region
    // role="status" riêng (a11y announcer của @dnd-kit).
    const toastHost = await screen.findByTestId('toast-host')
    expect(within(toastHost).getByRole('status')).toHaveTextContent('Đã tạo trang')
    const sidebar = screen.getByTestId('sidebar')
    expect(await within(sidebar).findByText('Ghi chú họp')).toBeInTheDocument()
    // Trang vừa nhập tự thành active — DataSection
    // báo id trang mới lên App qua prop `onImported`, App tự chọn.
    expect(screen.getByTestId('page-title-input')).toHaveValue('Ghi chú họp')
  })

  it('nhập file .html → tạo trang mới với title = tên file, hiện trong sidebar, có toast', async () => {
    const user = userEvent.setup()
    render(<App />)
    // Trạng thái rỗng gồm tiêu đề + mô tả — chờ tiêu đề là đủ tín hiệu đồng bộ.
    await screen.findByText('Chưa có trang nào')

    const file = new File(['<h1>Xin chào</h1><p>đoạn văn</p>'], 'Trang web.html', { type: 'text/html' })
    await user.click(screen.getByTestId('sidebar-tool-data'))
    await user.upload(await screen.findByTestId('import-html-input'), file)

    const toastHost = await screen.findByTestId('toast-host')
    expect(within(toastHost).getByRole('status')).toHaveTextContent('Đã tạo trang')
    const sidebar = screen.getByTestId('sidebar')
    expect(await within(sidebar).findByText('Trang web')).toBeInTheDocument()
    expect(screen.getByTestId('page-title-input')).toHaveValue('Trang web')
  })

  it('nút xuất MD tải file <title>.md với nội dung markdown của trang', async () => {
    const user = userEvent.setup()
    render(<App />)
    // Trạng thái rỗng gồm tiêu đề + mô tả — chờ tiêu đề là đủ tín hiệu đồng bộ.
    await screen.findByText('Chưa có trang nào')
    await user.click(screen.getByTestId('create-page-button'))

    const editable = await findEditable()
    await user.click(editable)
    await user.type(editable, 'Nội dung xuất Markdown')

    await user.click(screen.getByTestId('nut-menu-them'))
    await user.click(await screen.findByTestId('export-md-button'))
    // Handler export là async (dynamic import markdownExport) → chờ downloadBlob được gọi
    await waitFor(() => expect(downloadBlob).toHaveBeenCalledOnce())

    const [filename, content, mimeType] = vi.mocked(downloadBlob).mock.calls[0]
    // Trang mới tạo mang title mặc định 'Trang mới' (App.tsx) — siết đúng NGHĨA
    // `sanitizeFilename(page.title)`.
    expect(filename).toBe('Trang mới.md')
    expect(mimeType).toBe('text/markdown')
    expect(content).toContain('Nội dung xuất Markdown')
  })

  it('nút xuất PDF tải file <title>.pdf với Blob application/pdf', async () => {
    // Mock downloadBlob là module-mock dùng chung cả file — xoá lịch sử gọi
    // của test MD phía trên, nếu không toHaveBeenCalledOnce khớp NHẦM lần gọi cũ.
    vi.mocked(downloadBlob).mockClear()
    const user = userEvent.setup()
    render(<App />)
    // Trạng thái rỗng gồm tiêu đề + mô tả — chờ tiêu đề là đủ tín hiệu đồng bộ.
    await screen.findByText('Chưa có trang nào')
    await user.click(screen.getByTestId('create-page-button'))

    const editable = await findEditable()
    await user.click(editable)
    await user.type(editable, 'Nội dung xuất PDF')

    await user.click(screen.getByTestId('nut-menu-them'))
    await user.click(await screen.findByTestId('export-pdf-button'))
    // Render PDF thật (react-pdf) chậm hơn markdown — nới timeout chờ.
    await waitFor(() => expect(downloadBlob).toHaveBeenCalledOnce(), { timeout: 15000 })

    const [filename, content, mimeType] = vi.mocked(downloadBlob).mock.calls[0]
    expect(filename).toBe('Trang mới.pdf')
    expect(mimeType).toBe('application/pdf')
    expect(content).toBeInstanceOf(Blob)
    expect((content as Blob).size).toBeGreaterThan(0)
  }, 30_000)
})
