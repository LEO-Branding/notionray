import { StrictMode } from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as Tooltip from '@radix-ui/react-tooltip'
import { AppStoreProvider } from '../store/AppStoreProvider'
import { updateSyncSettings } from '../sync/syncStore'
import { t } from '../i18n'
import { KHOA_THIET_BI_CHO } from '../share/thietBiCho'
import ToastHost from './ToastHost'
import DuyetThietBi from './DuyetThietBi'

function setup() {
  return render(
    <Tooltip.Provider delayDuration={0}>
      <AppStoreProvider>
        <DuyetThietBi />
        <ToastHost onUndoDelete={() => {}} />
      </AppStoreProvider>
    </Tooltip.Provider>,
  )
}

/** fetch stub keyed by "METHOD url" — same shape as ApiKeyModal.test.tsx. */
function fetchGia(handlers: Record<string, () => unknown>) {
  return vi.fn(async (url: string, init?: { method?: string }) => {
    const khoa = `${init?.method ?? 'GET'} ${url}`
    const handler = handlers[khoa]
    if (handler === undefined) throw new Error(`fetch không mong đợi: ${khoa}`)
    return handler()
  })
}
const jsonRes = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  history.replaceState(null, '', '/')
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('DuyetThietBi', () => {
  it('renders nothing without a code', () => {
    setup()
    expect(screen.queryByTestId('thiet-bi-dialog')).toBeNull()
  })
  it('strips ?thietBi= from the URL immediately and keeps the code in sessionStorage', () => {
    history.replaceState(null, '', '/?thietBi=ABCD-2345&page=p1')
    setup()
    expect(window.location.search).toBe('?page=p1')
    expect(JSON.parse(sessionStorage.getItem(KHOA_THIET_BI_CHO) ?? '{}')).toMatchObject({ code: 'ABCD-2345' })
  })
  // React 18 StrictMode calls the `useState` initializer twice in dev. The
  // second call sees an already-stripped URL and must fall through to the
  // sessionStorage record the first call just wrote, so the code shows up
  // exactly once and `history.replaceState` only actually strips the param
  // once — the second invocation's `goThamSoThietBi()` is a no-op.
  it('StrictMode mount 2 fiber + ?thietBi= → URL stripped once, code shown exactly once, sessionStorage holds it', () => {
    history.replaceState(null, '', '/?thietBi=ABCD-2345&page=p1')
    const replaceStateSpy = vi.spyOn(history, 'replaceState')
    render(
      <StrictMode>
        <Tooltip.Provider delayDuration={0}>
          <AppStoreProvider>
            <DuyetThietBi />
            <ToastHost onUndoDelete={() => {}} />
          </AppStoreProvider>
        </Tooltip.Provider>
      </StrictMode>,
    )
    expect(window.location.search).toBe('?page=p1')
    expect(screen.getAllByTestId('thiet-bi-ma')).toHaveLength(1)
    expect(screen.getByTestId('thiet-bi-ma')).toHaveTextContent('ABCD-2345')
    expect(JSON.parse(sessionStorage.getItem(KHOA_THIET_BI_CHO) ?? '{}')).toMatchObject({ code: 'ABCD-2345' })
    expect(replaceStateSpy).toHaveBeenCalledTimes(1)
    replaceStateSpy.mockRestore()
  })
  it('not logged in, no auth plugin → shows the paste-key box and keeps the code', () => {
    vi.stubEnv('VITE_NOTIONRAY_PLUGINS', '')
    history.replaceState(null, '', '/?thietBi=ABCD-2345')
    setup()
    expect(screen.getByTestId('thiet-bi-dialog')).toHaveTextContent('ABCD-2345')
    expect(screen.getByTestId('dan-key')).toBeInTheDocument()
    expect(screen.queryByTestId('thiet-bi-login-link')).toBeNull()
    expect(sessionStorage.getItem(KHOA_THIET_BI_CHO)).not.toBeNull()
  })
  it('logged in, code from sessionStorage (after SSO reload) → Cho phép posts the code, toasts, clears the record', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:abc' })
    sessionStorage.setItem(KHOA_THIET_BI_CHO, JSON.stringify({ code: 'ABCD-2345', luc: Date.now() }))
    const fetchMock = fetchGia({ 'POST /api/device/approve': () => jsonRes(200, { ok: true, label: 'MCP LEO-PC 2026-09-19' }) })
    vi.stubGlobal('fetch', fetchMock)
    setup()
    await userEvent.type(screen.getByTestId('thiet-bi-xac-nhan'), '2345')
    await userEvent.click(screen.getByTestId('thiet-bi-cho-phep'))
    await waitFor(() => expect(screen.getByText(/MCP LEO-PC 2026-09-19/)).toBeInTheDocument())
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(JSON.parse(init.body as string)).toEqual({ userCode: 'ABCD-2345' })
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer nk:leo:abc')
    expect(sessionStorage.getItem(KHOA_THIET_BI_CHO)).toBeNull()
    expect(screen.queryByTestId('thiet-bi-dialog')).toBeNull()
  })
  it.each([
    [401, 'không còn hiệu lực'],
    [403, 'Không duyệt được'],
    [404, 'hết hạn'],
    [409, 'đã được duyệt'],
    [500, 'Không duyệt được'],
  ])('HTTP %s → toast contains "%s" and the dialog stays open', async (status, doan) => {
    updateSyncSettings({ apiKey: 'nk:leo:abc' })
    history.replaceState(null, '', '/?thietBi=ABCD-2345')
    vi.stubGlobal('fetch', fetchGia({ 'POST /api/device/approve': () => jsonRes(status, { error: 'x', message: 'server nói gì đó' }) }))
    setup()
    await userEvent.type(screen.getByTestId('thiet-bi-xac-nhan'), '2345')
    await userEvent.click(screen.getByTestId('thiet-bi-cho-phep'))
    await waitFor(() => expect(screen.getByText(new RegExp(doan))).toBeInTheDocument())
    expect(screen.getByTestId('thiet-bi-dialog')).toBeInTheDocument()
  })
  // 401 = the signed-in user's OWN key (the Bearer on this call) was revoked: the toast
  // must say "log in again", not the generic "Không duyệt được (HTTP 401)" —
  // unlike 404/409 in the it.each above.
  it('mất mạng (fetch reject) → toast "kiểm tra mạng", dialog vẫn mở', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:abc' })
    history.replaceState(null, '', '/?thietBi=ABCD-2345')
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('network down') }))
    setup()
    await userEvent.type(screen.getByTestId('thiet-bi-xac-nhan'), '2345')
    await userEvent.click(screen.getByTestId('thiet-bi-cho-phep'))
    await waitFor(() => expect(screen.getByText(/kiểm tra mạng/)).toBeInTheDocument())
    expect(screen.getByTestId('thiet-bi-dialog')).toBeInTheDocument()
  })
  // 2xx = the server HAS approved; a malformed body afterwards must not land
  // in the "check your network" branch.
  it('2xx nhưng thân JSON hỏng vẫn tính là thành công, đóng dialog', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:abc' })
    history.replaceState(null, '', '/?thietBi=ABCD-2345')
    vi.stubGlobal('fetch', fetchGia({ 'POST /api/device/approve': () => new Response('not json', { status: 200 }) }))
    setup()
    await userEvent.type(screen.getByTestId('thiet-bi-xac-nhan'), '2345')
    await userEvent.click(screen.getByTestId('thiet-bi-cho-phep'))
    await waitFor(() => expect(screen.getByText(/Đã cấp key cho máy/)).toBeInTheDocument())
    expect(screen.queryByTestId('thiet-bi-dialog')).toBeNull()
    expect(sessionStorage.getItem(KHOA_THIET_BI_CHO)).toBeNull()
  })
  describe('mở từ app điện thoại (tuApp=1)', () => {
    beforeEach(() => updateSyncSettings({ apiKey: 'nk:leo:abc' }))
    it('URL tuApp=1 → lời văn của app, không nhắc notionray-mcp login', () => {
      history.replaceState(null, '', '/?thietBi=ABCD-2345&tuApp=1')
      setup()
      expect(screen.getByRole('heading')).toHaveTextContent(t('dongBo.duyet.app.tieuDe'))
      expect(screen.getByText(t('dongBo.duyet.app.mayNhanKey'))).toBeInTheDocument()
      expect(screen.queryByText(t('dongBo.duyet.mayNhanKey'))).toBeNull()
      expect(screen.getByTestId('thiet-bi-dialog')).not.toHaveTextContent('notionray-mcp login')
      expect(window.location.search).toBe('')
    })
    it('duyệt xong (200) thì dialog mở, có link thiet-bi-mo-app về notionray://login', async () => {
      history.replaceState(null, '', '/?thietBi=ABCD-2345&tuApp=1')
      vi.stubGlobal('fetch', fetchGia({ 'POST /api/device/approve': () => jsonRes(200, { ok: true, label: 'NotionRay-Android' }) }))
      setup()
      await userEvent.type(screen.getByTestId('thiet-bi-xac-nhan'), '2345')
      await userEvent.click(screen.getByTestId('thiet-bi-cho-phep'))
      const link = await screen.findByTestId('thiet-bi-mo-app')
      expect(link).toHaveAttribute('href', 'notionray://login')
      expect(screen.getByTestId('thiet-bi-dialog')).toBeInTheDocument()
      // Câu "đã duyệt" hiện đúng một lần: trong dialog, không lặp lại thành toast.
      await new Promise((r) => setTimeout(r, 0))
      expect(screen.getAllByText(t('dongBo.duyet.app.daCapKey'))).toHaveLength(1)
      await userEvent.click(screen.getByTestId('thiet-bi-dong'))
      expect(screen.queryByTestId('thiet-bi-dialog')).toBeNull()
      expect(sessionStorage.getItem(KHOA_THIET_BI_CHO)).toBeNull()
    })
    it('bản ghi sessionStorage có tuApp: true (sau SSO) → cùng lời văn của app', () => {
      sessionStorage.setItem(KHOA_THIET_BI_CHO, JSON.stringify({ code: 'ABCD-2345', luc: Date.now(), tuApp: true }))
      setup()
      expect(screen.getByRole('heading')).toHaveTextContent(t('dongBo.duyet.app.tieuDe'))
    })
    it('không có tuApp → lời văn cũ và dialog đóng sau khi duyệt', async () => {
      history.replaceState(null, '', '/?thietBi=ABCD-2345')
      vi.stubGlobal('fetch', fetchGia({ 'POST /api/device/approve': () => jsonRes(200, { ok: true, label: 'MCP' }) }))
      setup()
      expect(screen.getByRole('heading')).toHaveTextContent(t('dongBo.duyet.tieuDe'))
      await userEvent.type(screen.getByTestId('thiet-bi-xac-nhan'), '2345')
      await userEvent.click(screen.getByTestId('thiet-bi-cho-phep'))
      await waitFor(() => expect(screen.queryByTestId('thiet-bi-dialog')).toBeNull())
      expect(screen.queryByTestId('thiet-bi-mo-app')).toBeNull()
    })
  })
  describe('gõ lại 4 ký tự cuối trước khi Cho phép', () => {
    beforeEach(() => {
      updateSyncSettings({ apiKey: 'nk:leo:abc' })
      history.replaceState(null, '', '/?thietBi=ABCD-2345')
    })
    it('bị khoá lúc mới mở và khi mới gõ 3 ký tự đúng', async () => {
      setup()
      expect(screen.getByTestId('thiet-bi-cho-phep')).toBeDisabled()
      await userEvent.type(screen.getByTestId('thiet-bi-xac-nhan'), '234')
      expect(screen.getByTestId('thiet-bi-cho-phep')).toBeDisabled()
    })
    it('gõ đủ 4 ký tự nhưng sai vẫn khoá', async () => {
      setup()
      await userEvent.type(screen.getByTestId('thiet-bi-xac-nhan'), '9999')
      expect(screen.getByTestId('thiet-bi-cho-phep')).toBeDisabled()
    })
    it('gõ đúng 4 ký tự cuối, chữ thường và có khoảng trắng thừa, vẫn mở khoá', () => {
      // Mã này toàn chữ A-H để phép so khớp chữ thường có ý nghĩa (mã gốc
      // không phân biệt hoa/thường, USER_CODE_RE chỉ chấp nhận chữ hoa).
      history.replaceState(null, '', '/?thietBi=ABCD-EFGH')
      setup()
      fireEvent.change(screen.getByTestId('thiet-bi-xac-nhan'), { target: { value: ' efgh ' } })
      expect(screen.getByTestId('thiet-bi-cho-phep')).not.toBeDisabled()
    })
  })
  it('Huỷ closes and forgets the code', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:abc' })
    history.replaceState(null, '', '/?thietBi=ABCD-2345')
    setup()
    await userEvent.click(screen.getByTestId('thiet-bi-huy'))
    expect(screen.queryByTestId('thiet-bi-dialog')).toBeNull()
    expect(sessionStorage.getItem(KHOA_THIET_BI_CHO)).toBeNull()
  })

  // Each of the three "nothing to show" paths must toast its own reason;
  // silence would leave the user wondering why `login` never completes.
  describe('ba đường "không có gì để hiện" nay có toast giải thích', () => {
    it('?thietBi= sai định dạng (chữ thường) → toast "không hợp lệ", không dialog, tham số vẫn bị gỡ khỏi URL', async () => {
      history.replaceState(null, '', '/?thietBi=abcd-2345&page=p1')
      setup()
      expect(window.location.search).toBe('?page=p1')
      expect(screen.queryByTestId('thiet-bi-dialog')).toBeNull()
      await waitFor(() => expect(screen.getByText(/không hợp lệ/)).toBeInTheDocument())
    })
    it('bản ghi sessionStorage đã hết hạn → toast "hết hạn", không dialog, bản ghi bị dọn', async () => {
      sessionStorage.setItem(KHOA_THIET_BI_CHO, JSON.stringify({ code: 'ABCD-2345', luc: Date.now() - 11 * 60 * 1000 }))
      setup()
      expect(screen.queryByTestId('thiet-bi-dialog')).toBeNull()
      await waitFor(() => expect(screen.getByText(/đã hết hạn/)).toBeInTheDocument())
      expect(sessionStorage.getItem(KHOA_THIET_BI_CHO)).toBeNull()
    })
    // Safari private mode: setItem throws. The dialog still opens THIS time
    // (code in memory) — the warning must fire before the user leaves for SSO,
    // because after the round-trip there is no record at all.
    it('Safari chế độ riêng tư (setItem ném) → dialog vẫn mở lần này, kèm toast cảnh báo', async () => {
      history.replaceState(null, '', '/?thietBi=ABCD-2345')
      const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new DOMException('vượt quota', 'QuotaExceededError')
      })
      try {
        setup()
        expect(screen.getByTestId('thiet-bi-dialog')).toHaveTextContent('ABCD-2345')
        await waitFor(() => expect(screen.getByText(/chế độ riêng tư/)).toBeInTheDocument())
      } finally {
        spy.mockRestore()
      }
    })
  })
})
