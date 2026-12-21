import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as Tooltip from '@radix-ui/react-tooltip'
import { AppStoreProvider } from '../store/AppStoreProvider'
import { readSyncSettings, updateSyncSettings } from '../sync/syncStore'
import { reloadApp } from '../sync/reloadApp'
import ToastHost from './ToastHost'
import SyncSection from './SyncSection'

// `reloadApp` bọc `window.location.replace` ở module riêng (xem comment trong
// file đó) CHÍNH ĐỂ mock được ở đây — jsdom ném nếu gọi navigate thật.
vi.mock('../sync/reloadApp', () => ({ reloadApp: vi.fn() }))

function setup() {
  return render(
    <Tooltip.Provider delayDuration={0}>
      <AppStoreProvider>
        <SyncSection onMoQuanLyKey={() => {}} onMoQuanLyAudio={() => {}} />
        <ToastHost onUndoDelete={() => {}} />
      </AppStoreProvider>
    </Tooltip.Provider>,
  )
}

describe('SyncSection', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    vi.mocked(reloadApp).mockClear()
    history.replaceState(null, '', '/')
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  })

  describe('khi không có plugin đăng nhập', () => {
    beforeEach(() => {
      vi.stubEnv('VITE_NOTIONRAY_PLUGINS', '')
    })

    it('chưa có apiKey → hiện ô dán key, không có link đăng nhập', () => {
      setup()
      expect(screen.getByTestId('dan-key')).toBeInTheDocument()
      expect(screen.queryByTestId('sync-login-link')).toBeNull()
      expect(screen.queryByTestId('sync-disable-button')).toBeNull()
    })

    it('dán key hợp lệ → lưu key (apiKeyId null) rồi hiện trạng thái đã bật khi tải lại', async () => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{"id":"u1"}', { status: 200 })))
      setup()
      await userEvent.type(screen.getByTestId('dan-key'), 'nk:u1:' + 'a'.repeat(64))
      await userEvent.click(screen.getByRole('button', { name: 'Dùng key này' }))
      await waitFor(() => expect(readSyncSettings().apiKey).toBe('nk:u1:' + 'a'.repeat(64)))
      expect(readSyncSettings().apiKeyId).toBeNull()
      expect(vi.mocked(reloadApp)).toHaveBeenCalledTimes(1)
    })

    it('key đã dán (apiKeyId null) → Tắt sync chỉ xoá key cục bộ, không gọi DELETE /api/keys/:id', async () => {
      updateSyncSettings({ apiKey: 'nk:u1:' + 'a'.repeat(64), apiKeyId: null })
      const fetchMock = vi.fn()
      vi.stubGlobal('fetch', fetchMock)
      setup()
      await userEvent.click(screen.getByTestId('sync-disable-button'))
      await waitFor(() => expect(readSyncSettings().apiKey).toBeNull())
      expect(fetchMock).not.toHaveBeenCalled()
      expect(await screen.findByTestId('dan-key')).toBeInTheDocument()
    })
  })

  it('b. đã có apiKey → hiện "Sync: đã bật" + nút tắt sync, không có link đăng nhập', () => {
    updateSyncSettings({ apiKey: 'nk:leo:x' })
    setup()
    expect(screen.getByText('Sync: đã bật')).not.toBeNull()
    expect(screen.getByTestId('sync-disable-button')).not.toBeNull()
    expect(screen.queryByTestId('sync-login-link')).toBeNull()
  })

  // Server chỉ đòi bearer hợp lệ ở `/api/keys*` và gói mọi thao tác trong key của chính
  // người gọi: người dùng thường cũng cần thu hồi key của điện thoại/máy khác.
  it('b2. mọi người dùng đã đăng nhập (không cần admin) đều có nút "Quản lý key"', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:x' })
    const onMoQuanLyKey = vi.fn()
    render(
      <Tooltip.Provider delayDuration={0}>
        <AppStoreProvider>
          <SyncSection onMoQuanLyKey={onMoQuanLyKey} onMoQuanLyAudio={() => {}} />
        </AppStoreProvider>
      </Tooltip.Provider>,
    )
    await userEvent.click(screen.getByTestId('sync-manage-keys-button'))
    expect(onMoQuanLyKey).toHaveBeenCalledTimes(1)
  })

  it('b3. chưa đăng nhập → không có nút "Quản lý key"', () => {
    vi.stubEnv('VITE_NOTIONRAY_PLUGINS', '')
    setup()
    expect(screen.queryByTestId('sync-manage-keys-button')).toBeNull()
  })
})

describe('SyncSection — vỏ app native', () => {
  beforeEach(() => {
    localStorage.clear()
    history.replaceState(null, '', '/')
    vi.stubEnv('VITE_NOTIONRAY_PLUGINS', '')
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  })

  it('native, chưa có key → ô gốc server và ô dán key', async () => {
    vi.stubGlobal('Capacitor', { isNativePlatform: () => true, getPlatform: () => 'android' })
    setup()
    expect(await screen.findByTestId('goc-server')).toBeInTheDocument()
    expect(screen.getByTestId('dan-key')).toBeInTheDocument()
  })

  it('không native → đúng nhánh cũ, không có ô gốc server', () => {
    setup()
    expect(screen.getByTestId('dan-key')).toBeInTheDocument()
    expect(screen.queryByTestId('goc-server')).toBeNull()
  })
})

describe('SyncSection — sao chép key của máy này', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.mocked(reloadApp).mockClear()
    history.replaceState(null, '', '/')
  })
  afterEach(() => vi.unstubAllGlobals())

  it('chưa có key → không có nút sao chép', () => {
    setup()
    expect(screen.queryByTestId('sync-copy-key-button')).toBeNull()
  })

  it('bấm sao chép → đẩy ĐÚNG key vào clipboard, có toast xác nhận, KHÔNG hiện key ra màn hình', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:bimat', apiKeyId: 'k1' })
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } })
    setup()

    await userEvent.click(screen.getByTestId('sync-copy-key-button'))

    expect(writeText).toHaveBeenCalledWith('nk:leo:bimat')
    // Toast thành công là `role="status"` chứ không phải `alert`: ToastHost cố
    // ý chỉ dùng `alert` cho tone 'error' (xem role ở ToastHost) — chỉ lỗi mới
    // đáng ngắt lời screen reader.
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Đã sao chép'))
    // Cả nhu cầu bảo mật lẫn lý do tồn tại của nút: key không bao giờ lên màn hình.
    expect(document.body.textContent).not.toContain('nk:leo:bimat')
  })

  it('clipboard bị từ chối → toast LỖI, không báo thành công giả', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:bimat', apiKeyId: 'k1' })
    vi.stubGlobal('navigator', {
      ...navigator,
      clipboard: { writeText: vi.fn().mockRejectedValue(new Error('NotAllowedError')) },
    })
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      setup()
      await userEvent.click(screen.getByTestId('sync-copy-key-button'))
      await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Không sao chép được'))
    } finally {
      errorSpy.mockRestore()
    }
  })
})

describe('SyncSection — quản lý audio lồng tiếng', () => {
  beforeEach(() => {
    localStorage.clear()
    history.replaceState(null, '', '/')
  })
  afterEach(() => vi.unstubAllGlobals())

  it('nút "Quản lý audio lồng tiếng" hiện cho mọi người dùng đã đăng nhập, gọi onMoQuanLyAudio', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:x', apiKeyId: 'k1' })
    const onMoQuanLyAudio = vi.fn()
    render(
      <Tooltip.Provider delayDuration={0}>
        <AppStoreProvider>
          <SyncSection onMoQuanLyKey={() => {}} onMoQuanLyAudio={onMoQuanLyAudio} />
          <ToastHost onUndoDelete={() => {}} />
        </AppStoreProvider>
      </Tooltip.Provider>,
    )

    await userEvent.click(screen.getByTestId('sync-manage-audio-button'))
    expect(onMoQuanLyAudio).toHaveBeenCalledTimes(1)
  })

  it('cờ lồng tiếng tắt → không có nút quản lý audio', () => {
    vi.stubEnv('VITE_NOTIONRAY_DUBBING', '')
    updateSyncSettings({ apiKey: 'nk:leo:x', apiKeyId: 'k1' })
    setup()
    expect(screen.getByTestId('sync-copy-key-button')).toBeInTheDocument()
    expect(screen.queryByTestId('sync-manage-audio-button')).toBeNull()
  })
})

describe('SyncSection — tắt sync thu hồi key trên server', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.mocked(reloadApp).mockClear()
    history.replaceState(null, '', '/')
  })
  afterEach(() => vi.unstubAllGlobals())

  it('có apiKeyId → DELETE /api/keys/:id kèm Bearer rồi mới xoá cục bộ và reload', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:x', apiKeyId: 'k1' })
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true }) })
    vi.stubGlobal('fetch', fetchMock)
    setup()

    await userEvent.click(screen.getByTestId('sync-disable-button'))

    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('/api/keys/k1')
    expect(init.method).toBe('DELETE')
    expect(new Headers(init.headers).get('authorization')).toBe('Bearer nk:leo:x')
    await waitFor(() => expect(readSyncSettings().apiKey).toBeNull())
    expect(vi.mocked(reloadApp)).toHaveBeenCalledTimes(1)
  })

  // Máy bật sync từ bản cũ không biết id của mình. Xoá cục bộ là tất cả những
  // gì làm được — nhưng phải NÓI RA, vì key vẫn dùng được trên server.
  it('KHÔNG có apiKeyId → không gọi DELETE, vẫn xoá cục bộ, và toast cảnh báo key còn sống', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:x' })
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    setup()

    await userEvent.click(screen.getByTestId('sync-disable-button'))

    expect(fetchMock).not.toHaveBeenCalled()
    await waitFor(() => expect(readSyncSettings().apiKey).toBeNull())
    expect(screen.getByRole('alert')).toHaveTextContent('vẫn còn trên server')
  })

  it('DELETE thất bại → KHÔNG xoá cục bộ, KHÔNG reload, có toast lỗi', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:x', apiKeyId: 'k1' })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 500 }))
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      setup()
      await userEvent.click(screen.getByTestId('sync-disable-button'))

      await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Thu hồi key thất bại'))
      // Xoá cục bộ khi server chưa thu hồi là tệ nhất: key sống mãi mà không
      // còn máy nào biết id để thu hồi nữa.
      expect(readSyncSettings().apiKey).toBe('nk:leo:x')
      expect(vi.mocked(reloadApp)).not.toHaveBeenCalled()
    } finally {
      errorSpy.mockRestore()
    }
  })

  it('DELETE 401 → bảo key không còn hiệu lực, vẫn KHÔNG xoá cục bộ', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:x', apiKeyId: 'k1' })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 401 }))
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      setup()
      await userEvent.click(screen.getByTestId('sync-disable-button'))

      await waitFor(() =>
        expect(screen.getByRole('alert')).toHaveTextContent(
          'Key của máy này không còn hiệu lực — hãy đăng nhập lại để bật sync.',
        ),
      )
      expect(readSyncSettings().apiKey).toBe('nk:leo:x')
      expect(vi.mocked(reloadApp)).not.toHaveBeenCalled()
    } finally {
      errorSpy.mockRestore()
    }
  })
})
