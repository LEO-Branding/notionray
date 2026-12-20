import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import 'fake-indexeddb/auto'
import App from './App'
import { dong as dongPhatNen } from './blocknote/blocks/youtube/phatNen'
import { installBlocknotePolyfills, installDefaultMatchMedia } from './test/blocknoteJsdomPolyfills'

vi.mock('@hocuspocus/provider', () => ({
  HocuspocusProviderWebsocket: class { on() {} destroy() {} },
  HocuspocusProvider: class { attach() {} destroy() {} on() {} off() {} },
}))
vi.mock('./share/publicLinksApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./share/publicLinksApi')>()),
  listPublicLinks: vi.fn(async () => []),
}))
import { clearApiKey, updateSyncSettings } from './sync/syncStore'
import { xoaCacheNguoiDung } from './sync/nguoiDungStore'

installBlocknotePolyfills()
installDefaultMatchMedia()

function stubFetch() {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url.startsWith('/api/me'))
        return { ok: true, status: 200, json: async () => ({ id: 'u1', email: 'u@x.vn', role: 'user', dubbing: true, tran: { tepMb: 200, trang: 500, linkCongKhai: 50 }, daDung: { tepMb: 0, trang: 0, linkCongKhai: 0 } }) }
      if (url === '/api/files?loai=audio') return { ok: true, status: 200, json: async () => ({ files: [], dung: { daDung: 0, tran: 1 } }) }
      return { ok: true, status: 200, json: async () => ({}) }
    }),
  )
}

beforeEach(async () => {
  await new Promise<void>((r) => { const q = indexedDB.deleteDatabase('notion-test:workspace'); q.onsuccess = q.onerror = q.onblocked = () => r() })
  history.replaceState(null, '', '/dubbing')
  stubFetch()
})
afterEach(() => {
  dongPhatNen()
  vi.unstubAllGlobals()
  clearApiKey()
  xoaCacheNguoiDung()
  sessionStorage.clear()
  history.replaceState(null, '', '/')
})

describe('App — chế độ /dubbing', () => {
  it('cờ lồng tiếng tắt → /dubbing mở app thường, không có shell dubbing', async () => {
    vi.stubEnv('VITE_NOTIONRAY_DUBBING', '')
    render(<App />)
    expect(await screen.findByTestId('sidebar')).toBeInTheDocument()
    expect(screen.queryByTestId('dub-dang-nhap')).toBeNull()
    expect(screen.queryByTestId('dub-thanh')).toBeNull()
    expect(document.documentElement.hasAttribute('data-che-do')).toBe(false)
  })

  it('chưa có khoá → màn khách, không sidebar, không nút menu mobile', async () => {
    render(<App />)
    expect(await screen.findByTestId('dub-dang-nhap')).toBeInTheDocument()
    expect(screen.queryByTestId('sidebar')).toBeNull()
    expect(screen.queryByTestId('mobile-menu-button')).toBeNull()
  })

  it('có khoá → thanh dubbing + Video của tôi; không sidebar, không khung nội dung của app ghi chú', async () => {
    updateSyncSettings({ apiKey: 'nk:u1:abc' })
    render(<App />)
    expect(await screen.findByTestId('dub-thanh')).toBeInTheDocument()
    expect(await screen.findByTestId('dub-video-cua-toi')).toBeInTheDocument()
    expect(screen.queryByTestId('sidebar')).toBeNull()
    expect(screen.queryByTestId('main-content')).toBeNull()
    expect(screen.queryByTestId('mobile-menu-button')).toBeNull()
    expect(screen.queryByTestId('sidebar-expand-button')).toBeNull()
  })

  it('unmount gỡ data-che-do và trả data-theme; theme đã lưu không bị ghi đè', async () => {
    localStorage.setItem('notion-test:theme', 'light')
    updateSyncSettings({ apiKey: 'nk:u1:abc' })
    const { unmount } = render(<App />)
    await screen.findByTestId('dub-thanh')
    expect(document.documentElement.getAttribute('data-che-do')).toBe('dub')
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
    expect(localStorage.getItem('notion-test:theme')).toBe('light')
    unmount()
    expect(document.documentElement.hasAttribute('data-che-do')).toBe(false)
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false)
    localStorage.removeItem('notion-test:theme')
  })

  it('Ctrl+K không mở tìm kiếm trang — chế độ dub không lộ danh sách ghi chú', async () => {
    updateSyncSettings({ apiKey: 'nk:u1:abc' })
    render(<App />)
    await screen.findByTestId('dub-video-cua-toi')
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
    await new Promise((r) => setTimeout(r, 50))
    expect(screen.queryByRole('dialog', { name: 'Tìm kiếm trang' })).toBeNull()
  })

  it('?page=p1 → URL chuẩn hoá thành ?v=p1', async () => {
    updateSyncSettings({ apiKey: 'nk:u1:abc' })
    history.replaceState(null, '', '/dubbing?page=p1')
    render(<App />)
    await screen.findByTestId('dub-thanh')
    expect(window.location.search).toBe('?v=p1')
    expect(window.location.pathname).toBe('/dubbing')
  })
})
