import { render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import 'fake-indexeddb/auto' // vá indexedDB toàn cục cho jsdom — xem docManager.test.ts
import App from './App'
import { resetConnectionForTest } from './collab/connection'
import { KHOA_THIET_BI_CHO } from './share/thietBiCho'
import { installBlocknotePolyfills, installDefaultMatchMedia } from './test/blocknoteJsdomPolyfills'

// The real case: a deploy changed the chunk hash while the tab was open (or
// the network flaked) → the dynamic `import()` of `DuyetThietBi` rejects.
// Separate file from App.test.tsx on purpose: `DuyetThietBi` is a module-scope
// `lazy()` in appShell/duyetThietBi.ts and React calls a `lazy()` factory exactly ONCE — sharing
// the module graph with App.test.tsx would let any earlier test resolve the
// real chunk and cache it, making the failing mock here a no-op (see the
// App.test.tsx docblock "device-login approval … eager bundle discipline").
vi.mock('./components/DuyetThietBi', () => {
  throw new Error('mô phỏng chunk DuyetThietBi tải hỏng')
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
  sessionStorage.clear()
  history.replaceState(null, '', '/')
  resetConnectionForTest()
  await resetWorkspaceIndexedDb()
})

describe('chunk DuyetThietBi tải hỏng → hỏng cục bộ, không sập app', () => {
  it('không dialog, dọn bản ghi sessionStorage, phần còn lại của app vẫn sống', async () => {
    sessionStorage.setItem(KHOA_THIET_BI_CHO, JSON.stringify({ code: 'ABCD-2345', luc: Date.now() }))
    // `.catch()` trong appShell/duyetThietBi.ts tự log lỗi thật — nuốt để giữ tiêu chí "suite
    // không console error" (cùng pattern lazyChunkFailure.test.tsx).
    vi.spyOn(console, 'error').mockImplementation(() => {})
    render(<App />)
    await screen.findByText('Chưa có trang nào')

    await waitFor(() => expect(sessionStorage.getItem(KHOA_THIET_BI_CHO)).toBeNull())
    expect(screen.queryByTestId('thiet-bi-dialog')).toBeNull()
    // App KHÔNG sập: màn hình đổ vỡ toàn cục của ErrorBoundary gốc không xuất
    // hiện, và các đường thao tác bình thường vẫn dùng được.
    expect(screen.queryByTestId('error-boundary-fallback')).toBeNull()
    expect(screen.getByTestId('create-page-button')).toBeInTheDocument()
  })
})
