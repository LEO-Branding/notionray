import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import 'fake-indexeddb/auto' // vá indexedDB toàn cục cho jsdom — xem docManager.test.ts
import App from './App'
import { resetConnectionForTest } from './collab/connection'
import { installBlocknotePolyfills, installDefaultMatchMedia } from './test/blocknoteJsdomPolyfills'

// Cùng kịch bản chunk-404 với pdfExportFailure.test.tsx nhưng cho ĐƯỜNG NHẬP:
// chunk htmlImport reject → handleImportFile (DataSection) phải toast lỗi chứ
// không unhandled rejection.
vi.mock('./blocknote/htmlImport', () => {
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

describe('nhập HTML khi chunk parser không nạp được', () => {
  it('chọn file .html mà chunk lỗi → toast "Nhập HTML thất bại", không tạo trang', async () => {
    const user = userEvent.setup()
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    render(<App />)
    // Trạng thái rỗng gồm tiêu đề + mô tả — chờ tiêu đề là đủ tín hiệu đồng bộ.
    await screen.findByText('Chưa có trang nào')

    const file = new File(['<h1>x</h1>'], 'Hỏng.html', { type: 'text/html' })
    await user.click(screen.getByTestId('sidebar-tool-data'))
    await user.upload(await screen.findByTestId('import-html-input'), file)

    const toastHost = await screen.findByTestId('toast-host')
    expect(within(toastHost).getByRole('alert')).toHaveTextContent('Nhập HTML thất bại')
    // Không có trang nào được tạo — empty state còn nguyên.
    expect(screen.getByText('Chưa có trang nào')).toBeInTheDocument()
    expect(screen.getByText('Tạo trang mới để bắt đầu.')).toBeInTheDocument()
    expect(consoleError).toHaveBeenCalled()

    consoleError.mockRestore()
  })
})
