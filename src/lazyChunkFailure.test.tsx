import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import 'fake-indexeddb/auto' // vá indexedDB toàn cục cho jsdom — xem docManager.test.ts
import App from './App'
import { resetConnectionForTest } from './collab/connection'
import { installBlocknotePolyfills, installDefaultMatchMedia } from './test/blocknoteJsdomPolyfills'

// Mô phỏng đúng ca thật: deploy đổi hash chunk trong khi tab đang mở, hoặc mạng
// chập chờn → `import()` động reject. `<Suspense>` KHÔNG bắt lỗi (nó chỉ chờ),
// nên nếu không có error boundary cục bộ thì lỗi trôi lên ErrorBoundary gốc ở
// main.tsx và sập TOÀN BỘ app — mất cả sidebar, cả các đường thoát dữ liệu.
vi.mock('./components/Editor', () => {
  throw new Error('mô phỏng chunk Editor tải hỏng')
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

describe('chunk lazy tải hỏng → hỏng cục bộ, không sập app', () => {
  it('Editor không tải được → báo lỗi tại chỗ, phần còn lại của app vẫn sống', async () => {
    // Boundary log có chủ đích; React cũng log lỗi bị bắt. Nuốt để giữ tiêu chí
    // "suite không console error" (cùng pattern ErrorBoundary.test.tsx).
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const user = userEvent.setup()
    render(<App />)
    // Trạng thái rỗng gồm tiêu đề + mô tả — chờ tiêu đề là đủ tín hiệu đồng bộ.
    await screen.findByText('Chưa có trang nào')

    await user.click(screen.getByTestId('create-page-button'))

    expect(await screen.findByTestId('editor-load-failed')).toBeInTheDocument()
    // App KHÔNG sập: màn hình đổ vỡ toàn cục của ErrorBoundary gốc không xuất hiện,
    // và các đường thoát dữ liệu vẫn bấm được.
    expect(screen.queryByTestId('error-boundary-fallback')).toBeNull()
    // Đường thoát dữ liệu giờ nằm trong popover icon ⇅ (đợt polish UI) —
    // vẫn phải MỞ ĐƯỢC và bấm được sau khi editor chết.
    await user.click(screen.getByTestId('sidebar-tool-data'))
    expect(await screen.findByTestId('export-json-button')).toBeInTheDocument()
    expect(screen.getByTestId('create-page-button')).toBeInTheDocument()
  })
})
