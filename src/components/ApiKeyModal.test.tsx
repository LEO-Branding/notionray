import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as Tooltip from '@radix-ui/react-tooltip'
import { AppStoreProvider } from '../store/AppStoreProvider'
import { readSyncSettings, updateSyncSettings } from '../sync/syncStore'
import { reloadApp } from '../sync/reloadApp'
import { NGUOI_DUNG_KEY } from '../sync/nguoiDungStore'
import ToastHost from './ToastHost'
import ApiKeyModal from './ApiKeyModal'
import { dungNgonNgu } from '../test/ngonNgu'
import { khangDinhKhongConViet } from '../test/khangDinhEn'

vi.mock('../sync/reloadApp', () => ({ reloadApp: vi.fn() }))

function setup(onClose = () => {}) {
  return render(
    <Tooltip.Provider delayDuration={0}>
      <AppStoreProvider>
        <ApiKeyModal open onClose={onClose} />
        <ToastHost onUndoDelete={() => {}} />
      </AppStoreProvider>
    </Tooltip.Provider>,
  )
}

/** `fetch` giả định tuyến theo (method, url) — cùng khuôn các test route khác. */
function fetchGia(handlers: Record<string, () => unknown>) {
  return vi.fn(async (url: string, init?: { method?: string }) => {
    const khoa = `${init?.method ?? 'GET'} ${url}`
    const handler = handlers[khoa]
    if (handler === undefined) throw new Error(`fetch không mong đợi: ${khoa}`)
    return handler()
  })
}

const HAI_KEY = {
  keys: [
    { id: 'k1', label: 'Máy A', createdAt: '2026-08-01T00:00:00.000Z' },
    { id: 'k2', label: 'CLI agent', createdAt: '2026-08-20T00:00:00.000Z' },
  ],
}
const ok = (body: unknown) => ({ ok: true, json: async () => body })

beforeEach(() => {
  localStorage.clear()
  vi.mocked(reloadApp).mockClear()
})
afterEach(() => vi.unstubAllGlobals())

describe('ApiKeyModal — danh sách', () => {
  it('liệt kê nhãn + ngày tạo của mọi key', async () => {
    vi.stubGlobal('fetch', fetchGia({ 'GET /api/keys': () => ok(HAI_KEY) }))
    setup()
    expect(await screen.findByText('Máy A')).not.toBeNull()
    expect(screen.getByText('CLI agent')).not.toBeNull()
  })

  it('đánh dấu ĐÚNG key của máy này theo apiKeyId', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:x', apiKeyId: 'k2' })
    const fetchMock = fetchGia({ 'GET /api/keys': () => ok(HAI_KEY) })
    vi.stubGlobal('fetch', fetchMock)
    setup()
    const dongK2 = await screen.findByTestId('api-key-row-k2')
    expect(dongK2).toHaveTextContent('máy này')
    expect(screen.getByTestId('api-key-row-k1')).not.toHaveTextContent('máy này')
    // SSO — sau SSO không còn cookie phiên, mọi lượt gọi `/api/keys*`
    // phải đi kèm Bearer của chính key máy này (`fetchCoKey`), không phải chỉ
    // đúng URL/method mà thiếu xác thực.
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(new Headers(init.headers).get('authorization')).toBe('Bearer nk:leo:x')
  })

  it('chưa có key nào → hiện trạng thái rỗng, không phải bảng trắng', async () => {
    vi.stubGlobal('fetch', fetchGia({ 'GET /api/keys': () => ok({ keys: [] }) }))
    setup()
    expect(await screen.findByTestId('api-key-empty')).not.toBeNull()
  })

  it('GET lỗi → toast lỗi, không im lặng hiện danh sách rỗng', async () => {
    vi.stubGlobal('fetch', fetchGia({ 'GET /api/keys': () => ({ ok: false, status: 500 }) }))
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      setup()
      await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Không tải được danh sách key'))
      expect(screen.queryByTestId('api-key-empty')).toBeNull()
    } finally {
      errorSpy.mockRestore()
    }
  })

  // 401 khác hẳn 500 về mặt hành động: "thử mở lại" là lời khuyên vô ích khi
  // cookie phiên đã hết hạn — mở lại bao nhiêu lần cũng vẫn 401. Đo được trên
  // production: sync vẫn chạy bằng apiKey trong localStorage nên người dùng
  // không hề biết phiên đã chết.
  it('GET 401 → bảo đăng nhập lại, KHÔNG bảo "thử mở lại"', async () => {
    vi.stubGlobal('fetch', fetchGia({ 'GET /api/keys': () => ({ ok: false, status: 401 }) }))
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      setup()
      await waitFor(() =>
        expect(screen.getByRole('alert')).toHaveTextContent(
          'Key của máy này không còn hiệu lực — hãy đăng nhập lại để bật sync.',
        ),
      )
      expect(screen.getByRole('alert')).not.toHaveTextContent('thử mở lại')
    } finally {
      errorSpy.mockRestore()
    }
  })
})

describe('ApiKeyModal — tạo key', () => {
  it('tạo key có nhãn → POST đúng nhãn, key hiện MỘT LẦN kèm cảnh báo, danh sách nạp lại', async () => {
    const fetchMock = fetchGia({
      'GET /api/keys': () => ok(HAI_KEY),
      'POST /api/keys': () => ok({ key: 'nk:leo:moi', id: 'k3', label: 'Máy B' }),
    })
    vi.stubGlobal('fetch', fetchMock)
    setup()
    await screen.findByText('Máy A')

    await userEvent.type(screen.getByTestId('api-key-label-input'), 'Máy B')
    await userEvent.click(screen.getByTestId('api-key-create-button'))

    await waitFor(() => expect(screen.getByTestId('api-key-reveal')).toHaveTextContent('nk:leo:moi'))
    expect(screen.getByTestId('api-key-reveal')).toHaveTextContent('chỉ hiện một lần')
    // `fetchCoKey` bọc header qua `Headers` (để gắn Bearer khi có key) nên so
    // sánh từng phần thay vì `toHaveBeenCalledWith` nguyên khối — một instance
    // `Headers` không `toEqual` một object chữ dù nội dung giống hệt.
    const goiPost = fetchMock.mock.calls.find(([, init]) => (init as { method?: string })?.method === 'POST')
    expect(goiPost?.[0]).toBe('/api/keys')
    const initPost = goiPost?.[1] as RequestInit
    expect(new Headers(initPost.headers).get('content-type')).toBe('application/json')
    expect(initPost.body).toBe(JSON.stringify({ label: 'Máy B' }))
  })

  it('nhãn rỗng → KHÔNG gọi POST (server sẽ đặt "máy không tên", người dùng không chủ ý điều đó)', async () => {
    const fetchMock = fetchGia({ 'GET /api/keys': () => ok(HAI_KEY) })
    vi.stubGlobal('fetch', fetchMock)
    setup()
    await screen.findByText('Máy A')

    await userEvent.click(screen.getByTestId('api-key-create-button'))

    expect(fetchMock).toHaveBeenCalledTimes(1) // chỉ có GET lúc mở
  })

  it('key vừa tạo KHÔNG được ghi đè key sync của máy này', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:cu', apiKeyId: 'k1' })
    vi.stubGlobal('fetch', fetchGia({
      'GET /api/keys': () => ok(HAI_KEY),
      'POST /api/keys': () => ok({ key: 'nk:leo:moi', id: 'k3', label: 'CLI' }),
    }))
    setup()
    await screen.findByText('Máy A')

    await userEvent.type(screen.getByTestId('api-key-label-input'), 'CLI')
    await userEvent.click(screen.getByTestId('api-key-create-button'))

    await screen.findByTestId('api-key-reveal')
    expect(readSyncSettings().apiKey).toBe('nk:leo:cu')
    expect(readSyncSettings().apiKeyId).toBe('k1')
  })

  // 500 chứ không 401: ca 401 có thông điệp riêng, đã kiểm ở test ngay dưới.
  it('POST lỗi → toast lỗi, không hiện khung key giả', async () => {
    vi.stubGlobal('fetch', fetchGia({
      'GET /api/keys': () => ok(HAI_KEY),
      'POST /api/keys': () => ({ ok: false, status: 500 }),
    }))
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      setup()
      await screen.findByText('Máy A')
      await userEvent.type(screen.getByTestId('api-key-label-input'), 'X')
      await userEvent.click(screen.getByTestId('api-key-create-button'))

      await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Tạo key thất bại'))
      expect(screen.queryByTestId('api-key-reveal')).toBeNull()
    } finally {
      errorSpy.mockRestore()
    }
  })

  it('POST 401 → bảo đăng nhập lại thay vì "có thể đã hết hạn"', async () => {
    vi.stubGlobal('fetch', fetchGia({
      'GET /api/keys': () => ok(HAI_KEY),
      'POST /api/keys': () => ({ ok: false, status: 401 }),
    }))
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      setup()
      await screen.findByText('Máy A')
      await userEvent.type(screen.getByTestId('api-key-label-input'), 'X')
      await userEvent.click(screen.getByTestId('api-key-create-button'))

      await waitFor(() =>
        expect(screen.getByRole('alert')).toHaveTextContent(
          'Key của máy này không còn hiệu lực — hãy đăng nhập lại để bật sync.',
        ),
      )
    } finally {
      errorSpy.mockRestore()
    }
  })
})

describe('ApiKeyModal — thu hồi', () => {
  it('cần ĐỦ HAI bước mới gọi DELETE', async () => {
    const fetchMock = fetchGia({
      'GET /api/keys': () => ok(HAI_KEY),
      'DELETE /api/keys/k1': () => ok({ ok: true }),
    })
    vi.stubGlobal('fetch', fetchMock)
    setup()
    await screen.findByText('Máy A')

    await userEvent.click(screen.getByTestId('api-key-revoke-k1'))
    // Bước 1 chỉ đổi nút sang trạng thái xác nhận — chưa được gọi DELETE.
    expect(fetchMock).toHaveBeenCalledTimes(1)

    await userEvent.click(screen.getByTestId('api-key-revoke-confirm-k1'))
    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([, init]) => (init as { method?: string })?.method === 'DELETE')).toBe(true),
    )
    const goiDelete = fetchMock.mock.calls.find(([, init]) => (init as { method?: string })?.method === 'DELETE')
    expect(goiDelete?.[0]).toBe('/api/keys/k1')
  })

  it('thu hồi key của MÁY NÀY → xoá luôn key cục bộ rồi reload', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:x', apiKeyId: 'k2' })
    // Cache role/trần của CHÍNH máy này (vd
    // role 'admin') gắn với khoá vừa bị thu hồi. `reloadApp` bị mock ở đây
    // (không có điều hướng thật) nên nếu `thuHoi` không tự dọn, key này sống
    // sót trong localStorage y như trên production thật (reload chỉ reset
    // biến JS, không xoá localStorage).
    localStorage.setItem(
      NGUOI_DUNG_KEY,
      JSON.stringify({
        id: 'u1', email: 'u@x.vn', role: 'admin',
        tran: { tepMb: 200, trang: 500, linkCongKhai: 100 },
        daDung: { tepMb: 0, trang: 1, linkCongKhai: 0 },
      }),
    )
    vi.stubGlobal('fetch', fetchGia({
      'GET /api/keys': () => ok(HAI_KEY),
      'DELETE /api/keys/k2': () => ok({ ok: true }),
    }))
    setup()
    await screen.findByText('CLI agent')

    await userEvent.click(screen.getByTestId('api-key-revoke-k2'))
    await userEvent.click(screen.getByTestId('api-key-revoke-confirm-k2'))

    await waitFor(() => expect(readSyncSettings().apiKey).toBeNull())
    expect(localStorage.getItem(NGUOI_DUNG_KEY)).toBeNull()
    expect(vi.mocked(reloadApp)).toHaveBeenCalledTimes(1)
  })

  it('thu hồi key của máy KHÁC → KHÔNG đụng key cục bộ, KHÔNG reload', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:x', apiKeyId: 'k2' })
    // Fake có TRẠNG THÁI: GET sau khi DELETE phải thấy k1 đã biến mất, nếu
    // không thì assertion "dòng key biến mất" chỉ đang đo cái fake, không đo
    // việc modal có nạp lại danh sách hay không.
    const conLai = [...HAI_KEY.keys]
    vi.stubGlobal('fetch', fetchGia({
      'GET /api/keys': () => ok({ keys: conLai }),
      'DELETE /api/keys/k1': () => {
        const i = conLai.findIndex((k) => k.id === 'k1')
        if (i >= 0) conLai.splice(i, 1)
        return ok({ ok: true })
      },
    }))
    setup()
    await screen.findByText('Máy A')

    await userEvent.click(screen.getByTestId('api-key-revoke-k1'))
    await userEvent.click(screen.getByTestId('api-key-revoke-confirm-k1'))

    await waitFor(() => expect(screen.queryByTestId('api-key-row-k1')).toBeNull())
    expect(readSyncSettings().apiKey).toBe('nk:leo:x')
    expect(vi.mocked(reloadApp)).not.toHaveBeenCalled()
  })

  it('DELETE lỗi → toast lỗi và dòng key VẪN còn (không xoá lạc quan)', async () => {
    vi.stubGlobal('fetch', fetchGia({
      'GET /api/keys': () => ok(HAI_KEY),
      'DELETE /api/keys/k1': () => ({ ok: false, status: 500 }),
    }))
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      setup()
      await screen.findByText('Máy A')
      await userEvent.click(screen.getByTestId('api-key-revoke-k1'))
      await userEvent.click(screen.getByTestId('api-key-revoke-confirm-k1'))

      await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Thu hồi key thất bại'))
      expect(screen.getByTestId('api-key-row-k1')).not.toBeNull()
    } finally {
      errorSpy.mockRestore()
    }
  })

  it('DELETE 401 → bảo đăng nhập lại, và KHÔNG bảo "thử lại"', async () => {
    vi.stubGlobal('fetch', fetchGia({
      'GET /api/keys': () => ok(HAI_KEY),
      'DELETE /api/keys/k1': () => ({ ok: false, status: 401 }),
    }))
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      setup()
      await screen.findByText('Máy A')
      await userEvent.click(screen.getByTestId('api-key-revoke-k1'))
      await userEvent.click(screen.getByTestId('api-key-revoke-confirm-k1'))

      await waitFor(() =>
        expect(screen.getByRole('alert')).toHaveTextContent(
          'Key của máy này không còn hiệu lực — hãy đăng nhập lại để bật sync.',
        ),
      )
      expect(screen.getByTestId('api-key-row-k1')).not.toBeNull()
    } finally {
      errorSpy.mockRestore()
    }
  })
})

describe('ApiKeyModal — lỗi tạo key theo mã server (en)', () => {
  beforeEach(() => dungNgonNgu('en'))
  afterEach(() => dungNgonNgu('vi'))

  async function taoKeyLoi(post: () => unknown): Promise<HTMLElement> {
    vi.stubGlobal('fetch', fetchGia({ 'GET /api/keys': () => ok(HAI_KEY), 'POST /api/keys': post }))
    setup()
    await screen.findByText('Máy A')
    await userEvent.type(screen.getByTestId('api-key-label-input'), 'X')
    await userEvent.click(screen.getByTestId('api-key-create-button'))
    return screen.findByRole('alert')
  }

  it('409 qua-tran-key {tran: 5} → câu trần bằng tiếng Anh, không phải toast chung', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const toast = await taoKeyLoi(() => ({
        ok: false,
        status: 409,
        json: async () => ({ error: 'qua-tran-key', message: 'Mỗi tài khoản tối đa 5 key.', tran: 5 }),
      }))
      expect(toast).toHaveTextContent('Each account can have at most 5 keys. Revoke an old key first.')
      khangDinhKhongConViet(toast)
    } finally {
      errorSpy.mockRestore()
    }
  })

  it('lỗi không có body đọc được → toast chung khung.duLieu.key.taoLoi', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const toast = await taoKeyLoi(() => ({ ok: false, status: 500 }))
      expect(toast).toHaveTextContent('Could not create the key — try again.')
    } finally {
      errorSpy.mockRestore()
    }
  })
})
