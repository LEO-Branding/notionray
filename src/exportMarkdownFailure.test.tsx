import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import 'fake-indexeddb/auto' // vá indexedDB toàn cục cho jsdom — xem docManager.test.ts
import App from './App'
import { resetConnectionForTest } from './collab/connection'
import { installBlocknotePolyfills, installDefaultMatchMedia } from './test/blocknoteJsdomPolyfills'

// ---------------------------------------------------------------------------
// `handleExportMarkdown` (Main.tsx) phải bắt lỗi như `handleImportMarkdown` ngay
// bên cạnh (DataSection.tsx).
//
// Kịch bản THẬT, không giả định: Main.tsx đưa `markdownExport`/`conversion` ra
// chunk riêng nạp bằng dynamic import (bắt buộc cho mục tiêu bundle-size, xem
// bundleEntrySize.test.ts). Một lần deploy đổi hash file trong khi tab người dùng
// đang mở làm chunk cũ 404 → lời gọi `import()` reject. Không bắt thì: unhandled
// rejection, người dùng bấm "⬇ MD" và KHÔNG CÓ GÌ xảy ra.
//
// Module factory NÉM ở đây mô phỏng đúng nhánh đó.
// ---------------------------------------------------------------------------
vi.mock('./blocknote/markdownExport', () => {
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

describe('xuất Markdown khi chunk không nạp được', () => {
  it('bấm "⬇ MD" mà chunk lỗi → toast báo lỗi, không im lặng', async () => {
    const user = userEvent.setup()
    // Nhánh catch log console.error có chủ đích — nuốt để giữ tiêu chí "suite
    // không console error" (cùng pattern ErrorBoundary.test.tsx).
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    render(<App />)
    // Trạng thái rỗng gồm tiêu đề + mô tả — chờ tiêu đề là đủ tín hiệu đồng bộ.
    await screen.findByText('Chưa có trang nào')
    await user.click(screen.getByTestId('create-page-button'))
    // Mục "Xuất Markdown" nằm trong menu ⋯ NGOÀI Suspense/LazyChunkBoundary
    // của Editor (xem Main.tsx) — không cần chờ chunk Editor nạp xong mới bấm.
    await user.click(await screen.findByTestId('nut-menu-them'))
    await screen.findByTestId('export-md-button')

    await user.click(screen.getByTestId('export-md-button'))

    // Scope vào toast-host: DndContext của Sidebar cũng dựng một live-region
    // role="status" riêng (a11y announcer của @dnd-kit).
    const toastHost = await screen.findByTestId('toast-host')
    expect(within(toastHost).getByRole('alert')).toHaveTextContent('Xuất Markdown thất bại')
    // App vẫn sống — thất bại nạp chunk KHÔNG được kéo cả cây vào ErrorBoundary gốc.
    expect(screen.getByTestId('page-title-input')).toBeInTheDocument()
    expect(consoleError).toHaveBeenCalled()

    consoleError.mockRestore()
  })
})
