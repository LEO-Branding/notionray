import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { readSyncSettings } from '../sync/syncStore'
import { reloadApp } from '../sync/reloadApp'
import DangNhapBangKey from './DangNhapBangKey'

vi.mock('../sync/reloadApp', () => ({ reloadApp: vi.fn() }))

const KEY = 'nk:u1:' + 'a'.repeat(64)

describe('DangNhapBangKey', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.mocked(reloadApp).mockClear()
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  async function dan(giaTri: string) {
    await userEvent.type(screen.getByTestId('dan-key'), giaTri)
    await userEvent.click(screen.getByRole('button', { name: 'Dùng key này' }))
  }

  it('ô dán là type=password (key là bí mật)', () => {
    render(<DangNhapBangKey />)
    expect(screen.getByTestId('dan-key')).toHaveAttribute('type', 'password')
  })

  it('key sai định dạng → báo lỗi và không gọi mạng', async () => {
    const fetchGia = vi.fn()
    vi.stubGlobal('fetch', fetchGia)
    render(<DangNhapBangKey />)
    await dan('nk:u1:xyz')
    expect(screen.getByText('Key không đúng định dạng')).toBeInTheDocument()
    expect(fetchGia).not.toHaveBeenCalled()
    expect(readSyncSettings().apiKey).toBeNull()
  })

  it('server trả 401 → báo lỗi, không lưu key', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 401 })))
    render(<DangNhapBangKey />)
    await dan(KEY)
    expect(await screen.findByText('Key không hợp lệ hoặc đã bị thu hồi')).toBeInTheDocument()
    expect(readSyncSettings().apiKey).toBeNull()
    expect(reloadApp).not.toHaveBeenCalled()
  })

  it('server trả 200 → gọi /api/me với Bearer, lưu key (apiKeyId null), tải lại app, gọi onXong', async () => {
    const fetchGia = vi.fn().mockResolvedValue(new Response('{"id":"u1"}', { status: 200 }))
    vi.stubGlobal('fetch', fetchGia)
    const onXong = vi.fn()
    render(<DangNhapBangKey onXong={onXong} />)
    await dan('  ' + KEY + '\n')
    await waitFor(() => expect(readSyncSettings().apiKey).toBe(KEY))
    expect(readSyncSettings().apiKeyId).toBeNull()
    expect(fetchGia).toHaveBeenCalledTimes(1)
    const [url, init] = fetchGia.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('/api/me')
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer ' + KEY)
    expect(reloadApp).toHaveBeenCalledTimes(1)
    expect(vi.mocked(reloadApp).mock.calls[0][0]).toBeUndefined()
    expect(onXong).toHaveBeenCalledTimes(1)
  })

  it('VITE_SERVER_URL đặt → gọi /api/me ở server đó với Bearer', async () => {
    vi.stubEnv('VITE_SERVER_URL', 'https://api.example.com')
    try {
      const fetchGia = vi.fn().mockResolvedValue(new Response('{"id":"u1"}', { status: 200 }))
      vi.stubGlobal('fetch', fetchGia)
      render(<DangNhapBangKey onXong={vi.fn()} />)
      await dan(KEY)
      await waitFor(() => expect(fetchGia).toHaveBeenCalledTimes(1))
      const [url, init] = fetchGia.mock.calls[0] as [string, RequestInit]
      expect(url).toBe('https://api.example.com/api/me')
      expect(new Headers(init.headers).get('Authorization')).toBe('Bearer ' + KEY)
    } finally {
      vi.unstubAllEnvs()
    }
  })

  it('returnTo hợp lệ → tải lại app tại đó (cổng /dubbing không rơi về app ghi chú)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{"id":"u1"}', { status: 200 })))
    render(<DangNhapBangKey returnTo="/dubbing?v=abc123" />)
    await dan(KEY)
    await waitFor(() => expect(reloadApp).toHaveBeenCalledWith('/dubbing?v=abc123'))
  })

  it.each(['https://evil.example/', '//evil.example', '/dubbing?v=a b', '/dubbingx', '/p/slug'])(
    'returnTo không hợp lệ %s → về gốc',
    async (returnTo) => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{"id":"u1"}', { status: 200 })))
      render(<DangNhapBangKey returnTo={returnTo} />)
      await dan(KEY)
      await waitFor(() => expect(reloadApp).toHaveBeenCalledTimes(1))
      expect(vi.mocked(reloadApp).mock.calls[0][0]).toBeUndefined()
    },
  )

  it('lỗi mạng → báo không kết nối được, không lưu key', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    render(<DangNhapBangKey />)
    await dan(KEY)
    expect(await screen.findByText('Không kết nối được máy chủ — thử lại sau')).toBeInTheDocument()
    expect(readSyncSettings().apiKey).toBeNull()
  })
})
