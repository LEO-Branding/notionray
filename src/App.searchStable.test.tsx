import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import 'fake-indexeddb/auto'
import App from './App'
import { getPageText } from './collab/exportImport'
import { resetConnectionForTest } from './collab/connection'
import { installBlocknotePolyfills, installDefaultMatchMedia } from './test/blocknoteJsdomPolyfills'

// Mock cùng kiểu App.test.tsx: không có apiKey nên không provider nào được dựng.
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

// SearchModal nạp nội dung từng trang qua `getPageText` (import ĐỘNG trong
// App). Mock ở đây vừa để đếm số lần nạp, vừa để test không phải mở Y.Doc thật
// của từng trang.
vi.mock('./collab/exportImport', () => ({
  getPageText: vi.fn(async () => 'nội dung trang để tìm kiếm'),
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
  vi.mocked(getPageText).mockClear()
  await resetWorkspaceIndexedDb()
})

describe('SearchModal không nạp lại nội dung khi App re-render vì lý do khác', () => {
  it('re-render App trong lúc modal đang mở KHÔNG kéo theo lượt nạp nội dung thứ hai', async () => {
    const user = userEvent.setup()
    const { rerender } = render(<App />)
    // Trạng thái rỗng gồm tiêu đề + mô tả — chờ tiêu đề là đủ tín hiệu đồng bộ.
    await screen.findByText('Chưa có trang nào')
    await user.click(screen.getByTestId('create-page-button'))
    await within(screen.getByTestId('sidebar')).findByText('Trang mới')

    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
    await screen.findByRole('dialog', { name: 'Tìm kiếm trang' })
    // Lượt nạp đầu tiên: đúng một lời gọi cho trang duy nhất đang có.
    await waitFor(() => expect(vi.mocked(getPageText)).toHaveBeenCalledTimes(1))

    // Re-render App với danh sách trang Y NGUYÊN. `rerender` (thay vì click một
    // nút cụ thể) là cách trung lập nhất để dựng lại đúng tình huống thật: App
    // re-render vì bất kỳ lý do gì — toast, đổi trang đang xem, cập nhật
    // presence. Trước khi bọc useCallback, mỗi lượt như vậy sinh một
    // `getPageTextLazy` mới, làm effect [pages, getPageText] của SearchModal
    // chạy lại và mở lại Y.Doc của MỌI trang.
    rerender(<App />)
    await screen.findByRole('dialog', { name: 'Tìm kiếm trang' })

    expect(vi.mocked(getPageText)).toHaveBeenCalledTimes(1)
  })
})
