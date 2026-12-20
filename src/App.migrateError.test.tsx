import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import 'fake-indexeddb/auto' // vá indexedDB toàn cục cho jsdom
import App from './App'
import { resetConnectionForTest } from './collab/connection'
import { installBlocknotePolyfills, installDefaultMatchMedia } from './test/blocknoteJsdomPolyfills'

// File RIÊNG, tách khỏi App.test.tsx: mock module toàn file này khiến
// migrateLegacyIfNeeded LUÔN throw — không phù hợp trộn vào App.test.tsx nơi
// các test khác không quan tâm hành vi migrate.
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
vi.mock('./collab/migrateLegacy', () => ({
  migrateLegacyIfNeeded: vi.fn().mockRejectedValue(new Error('lỗi giả lập migrate')),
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
  resetConnectionForTest()
  await resetWorkspaceIndexedDb()
})

describe('App — migrateLegacyIfNeeded throw (đường nuốt lỗi im lặng)', () => {
  it('lỗi migrate không làm sập app, hiện toast báo lỗi tiếng Việt thay vì trôi vào unhandled rejection', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    render(<App />)
    // Trạng thái rỗng gồm tiêu đề + mô tả — chờ tiêu đề là đủ tín hiệu
    // đồng bộ (không phải khẳng định nội dung, xem waitForEmptyWorkspace() ở
    // App.test.tsx cho cùng lý do).
    await screen.findByText('Chưa có trang nào')
    expect(
      await screen.findByText('Không chạy được bước chuyển dữ liệu cũ — tải lại trang để thử lại'),
    ).toBeInTheDocument()
    expect(errorSpy).toHaveBeenCalledWith('[App] Legacy data migration step failed.', expect.any(Error))
  })
})
