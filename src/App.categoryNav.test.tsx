import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import 'fake-indexeddb/auto'
import App from './App'
import { resetConnectionForTest } from './collab/connection'
import { installBlocknotePolyfills, installDefaultMatchMedia } from './test/blocknoteJsdomPolyfills'

// Cùng mock tối thiểu App.test.tsx: không có apiKey nên không provider nào được dựng.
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

// SearchModal nạp nội dung từng trang qua `getPageText` (import ĐỘNG trong App)
// — mock để test không phải mở Y.Doc thật của từng trang (như App.searchStable).
vi.mock('./collab/exportImport', () => ({
  getPageText: vi.fn(async () => 'nội dung trang'),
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

/** Tạo một trang trong tab đang chọn rồi đặt tiêu đề cho nó. */
async function makePage(user: ReturnType<typeof userEvent.setup>, title: string) {
  await user.click(screen.getByTestId('create-page-button'))
  const titleInput = await screen.findByTestId('page-title-input')
  fireEvent.change(titleInput, { target: { value: title } })
  await within(screen.getByTestId('sidebar')).findByText(title)
}

/** Tạo nhóm mới qua nút [+] của dải tab. */
async function makeCategory(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.click(screen.getByTestId('category-add-button'))
  await user.keyboard(`${name}{Enter}`)
  return screen.findByRole('tab', { name: name })
}

// Tìm kiếm cố ý KHÔNG lọc theo tab, nên kết quả
// có thể là trang thuộc nhóm khác tab đang đứng. Mở nó mà không chuyển tab thì
// editor hiện đúng trang còn cây sidebar không chứa nó và không hàng nào sáng —
// đúng cảm giác "trang đã mất" cần tránh, chỉ lùi một bước.
describe('mở trang thuộc nhóm khác tab hiện hành', () => {
  it('chọn từ tìm kiếm một trang chưa phân loại khi đang ở tab nhóm → tự về "Tất cả" và trang hiện trong sidebar', async () => {
    const user = userEvent.setup()
    render(<App />)
    await screen.findByText('Chưa có trang nào')

    // Trang chưa phân loại (tạo ở "Tất cả")
    await makePage(user, 'Ghi chú chung')
    // Nhóm riêng + một trang thuộc nhóm đó
    const workTab = await makeCategory(user, 'Công việc')
    await user.click(workTab)
    await makePage(user, 'Việc gấp')

    const sidebar = screen.getByTestId('sidebar')
    expect(within(sidebar).queryByText('Ghi chú chung')).toBeNull() // đang ở tab Công việc

    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
    const dialog = await screen.findByRole('dialog', { name: 'Tìm kiếm trang' })
    await user.type(within(dialog).getByPlaceholderText('Tìm trong mọi trang…'), 'Ghi chú chung')
    await user.click(await within(dialog).findByRole('button', { name: /Ghi chú chung/ }))

    expect(screen.getByRole('tab', { name: 'Tất cả' })).toHaveAttribute('aria-selected', 'true')
    expect(within(sidebar).getByText('Ghi chú chung')).toBeInTheDocument()
    expect(screen.getByTestId('page-title-input')).toHaveValue('Ghi chú chung')
  })

  // N-1 (re-review): tab "Tất cả" KHÔNG giấu trang nào, nên mở một trang thuộc
  // nhóm từ đây không có lý do gì để đổi tab. Chuyển đi là tự lọc cây theo nhóm
  // của trang vừa mở và làm mọi trang khác biến mất — người dùng chỉ muốn mở
  // trang chứ không yêu cầu đổi tab.
  it('từ "Tất cả" mở một trang thuộc nhóm → VẪN ở "Tất cả", không tự lọc cây', async () => {
    const user = userEvent.setup()
    render(<App />)
    await screen.findByText('Chưa có trang nào')

    const workTab = await makeCategory(user, 'Công việc')
    await user.click(workTab)
    await makePage(user, 'Việc gấp')
    await user.click(screen.getByRole('tab', { name: 'Tất cả' }))
    await makePage(user, 'Ghi chú chung')

    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
    const dialog = await screen.findByRole('dialog', { name: 'Tìm kiếm trang' })
    await user.type(within(dialog).getByPlaceholderText('Tìm trong mọi trang…'), 'Việc gấp')
    await user.click(await within(dialog).findByRole('button', { name: /Việc gấp/ }))

    const sidebar = screen.getByTestId('sidebar')
    expect(screen.getByRole('tab', { name: 'Tất cả' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByTestId('page-title-input')).toHaveValue('Việc gấp')
    // Cả hai trang vẫn nằm trong cây — "Tất cả" không bị thu hẹp về một nhóm
    expect(within(sidebar).getByText('Việc gấp')).toBeInTheDocument()
    expect(within(sidebar).getByText('Ghi chú chung')).toBeInTheDocument()
  })

  it('ở "Tất cả" click một hàng trong cây sidebar: mở trang, không bị đẩy sang tab nhóm', async () => {
    const user = userEvent.setup()
    render(<App />)
    await screen.findByText('Chưa có trang nào')

    const workTab = await makeCategory(user, 'Công việc')
    await user.click(workTab)
    await makePage(user, 'Việc gấp')
    await user.click(screen.getByRole('tab', { name: 'Tất cả' }))
    await makePage(user, 'Ghi chú chung')

    const sidebar = screen.getByTestId('sidebar')
    await user.click(within(sidebar).getByRole('button', { name: 'Việc gấp' }))

    expect(screen.getByRole('tab', { name: 'Tất cả' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByTestId('page-title-input')).toHaveValue('Việc gấp')
    expect(within(sidebar).getByText('Ghi chú chung')).toBeInTheDocument()
  })
})
