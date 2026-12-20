import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import * as Tooltip from '@radix-ui/react-tooltip'
import { AppStoreProvider } from '../store/AppStoreProvider'
import { updateSyncSettings } from '../sync/syncStore'
import { thongDiepHetPhien } from '../sync/loiHttp'
import { KHOA_THIET_BI_CHO } from '../share/thietBiCho'
import { dungNgonNgu } from '../test/ngonNgu'
import SyncSection from './SyncSection'
import DuyetThietBi from './DuyetThietBi'
import ToastHost from './ToastHost'

vi.mock('../sync/reloadApp', () => ({ reloadApp: vi.fn() }))

const KY_TU_VIET =
  /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i

const jsonRes = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

function dung(ui: React.ReactNode) {
  return render(
    <Tooltip.Provider delayDuration={0}>
      <AppStoreProvider>
        {ui}
        <ToastHost onUndoDelete={() => {}} />
      </AppStoreProvider>
    </Tooltip.Provider>,
  )
}

beforeEach(async () => {
  localStorage.clear()
  sessionStorage.clear()
  history.replaceState(null, '', '/')
  vi.stubEnv('VITE_NOTIONRAY_PLUGINS', '')
  await dungNgonNgu('en')
})
afterEach(async () => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  await dungNgonNgu('vi')
})

describe('khu Sync ở tiếng Anh', () => {
  it('chưa đăng nhập: form dán key bằng tiếng Anh, lỗi định dạng bằng tiếng Anh', async () => {
    const { container } = dung(<SyncSection onMoQuanLyKey={() => {}} onMoQuanLyAudio={() => {}} />)
    expect(screen.getByPlaceholderText('Paste API key (nk:…)')).toBeInTheDocument()
    expect(screen.getByLabelText('API key')).toBeInTheDocument()
    await userEvent.type(screen.getByTestId('dan-key'), 'khong-phai-key')
    await userEvent.click(screen.getByRole('button', { name: 'Use this key' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('The key is not in the right format')
    expect(container.textContent).not.toMatch(KY_TU_VIET)
  })

  it('đã bật sync: nút bằng tiếng Anh', () => {
    updateSyncSettings({ apiKey: 'nk:leo:abc', apiKeyId: 'id1' })
    const { container } = dung(<SyncSection onMoQuanLyKey={() => {}} onMoQuanLyAudio={() => {}} laAdmin />)
    expect(screen.getByText('Sync: on')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Turn off sync on this device' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Manage keys' })).toBeInTheDocument()
    expect(container.textContent).not.toMatch(KY_TU_VIET)
  })

  it('tắt sync bị 401: toast thongDiepHetPhien() bằng tiếng Anh', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:abc', apiKeyId: 'id1' })
    vi.stubGlobal('fetch', vi.fn(async () => jsonRes(401, {})))
    dung(<SyncSection onMoQuanLyKey={() => {}} onMoQuanLyAudio={() => {}} />)
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await userEvent.click(screen.getByRole('button', { name: 'Turn off sync on this device' }))
    await waitFor(() => expect(screen.getByText(thongDiepHetPhien())).toBeInTheDocument())
    expect(thongDiepHetPhien()).toMatch(/no longer valid/)
    expect(document.body.textContent).not.toMatch(KY_TU_VIET)
  })
})

describe('DuyetThietBi ở tiếng Anh', () => {
  async function moDuyet(status: number) {
    updateSyncSettings({ apiKey: 'nk:leo:abc' })
    sessionStorage.setItem(KHOA_THIET_BI_CHO, JSON.stringify({ code: 'ABCD-2345', luc: Date.now() }))
    vi.stubGlobal('fetch', vi.fn(async () => jsonRes(status, { error: 'x', message: 'server nói gì đó' })))
    dung(<DuyetThietBi />)
    await userEvent.type(screen.getByTestId('thiet-bi-xac-nhan'), '2345')
    await userEvent.click(screen.getByTestId('thiet-bi-cho-phep'))
  }

  it('409 hiện toast tiếng Anh', async () => {
    await moDuyet(409)
    expect(await screen.findByText(/already been approved/)).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(KY_TU_VIET)
  })

  it('401 hiện thongDiepHetPhien() bằng tiếng Anh', async () => {
    await moDuyet(401)
    expect(await screen.findByText(thongDiepHetPhien())).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(KY_TU_VIET)
  })

  it('hộp thoại và lỗi mở đầu bằng tiếng Anh', () => {
    sessionStorage.setItem(KHOA_THIET_BI_CHO, JSON.stringify({ code: 'ABCD-2345', luc: Date.now() }))
    updateSyncSettings({ apiKey: 'nk:leo:abc' })
    dung(<DuyetThietBi />)
    expect(screen.getByRole('heading', { name: 'Allow this machine to run the NotionRay MCP?' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Allow' })).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(KY_TU_VIET)
  })
})
