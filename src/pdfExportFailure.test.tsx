import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import 'fake-indexeddb/auto' // vá indexedDB toàn cục cho jsdom — xem docManager.test.ts
import App from './App'
import { resetConnectionForTest } from './collab/connection'
import { installBlocknotePolyfills, installDefaultMatchMedia } from './test/blocknoteJsdomPolyfills'

// Anh em của exportMarkdownFailure.test.tsx cho định dạng xuất thứ hai — cùng
// kịch bản thật: deploy đổi hash chunk trong khi tab đang mở → `import()` của
// chunk pdfExport (nặng nhất app, react-pdf ~nửa MB gzip) reject. Trước khi có
// lưới catch trong useXuatTrang.chay: unhandled rejection, bấm
// "⬇ PDF" và KHÔNG CÓ GÌ xảy ra.
vi.mock('./blocknote/pdfExport', () => {
  throw new Error('Failed to fetch dynamically imported module (mô phỏng chunk 404)')
})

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

describe('xuất PDF khi chunk không nạp được', () => {
  it('bấm "⬇ PDF" mà chunk lỗi → toast báo lỗi, nút mở khoá lại, không im lặng', async () => {
    const user = userEvent.setup()
    // Nhánh catch log console.error có chủ đích — nuốt để giữ tiêu chí "suite
    // không console error" (cùng pattern ErrorBoundary.test.tsx).
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    render(<App />)
    // Trạng thái rỗng gồm tiêu đề + mô tả — chờ tiêu đề là đủ tín hiệu đồng bộ.
    await screen.findByText('Chưa có trang nào')
    await user.click(screen.getByTestId('create-page-button'))
    await user.click(await screen.findByTestId('nut-menu-them'))
    await screen.findByTestId('export-pdf-button')

    await user.click(screen.getByTestId('export-pdf-button'))

    const toastHost = await screen.findByTestId('toast-host')
    expect(within(toastHost).getByRole('alert')).toHaveTextContent('Xuất PDF thất bại')
    // finally của useXuatTrang.chay phải reset busy — không thì cả hai mục
    // xuất bị khoá vĩnh viễn sau MỘT lần lỗi. Menu đã đóng khi chọn mục → mở lại.
    await user.click(screen.getByTestId('nut-menu-them'))
    await waitFor(() => expect(screen.getByTestId('export-pdf-button')).toBeEnabled())
    expect(screen.getByTestId('export-md-button')).toBeEnabled()
    expect(screen.getByTestId('page-title-input')).toBeInTheDocument()
    expect(consoleError).toHaveBeenCalled()

    consoleError.mockRestore()
  })
})
