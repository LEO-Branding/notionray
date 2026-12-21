import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import * as Tooltip from '@radix-ui/react-tooltip'
import { AppStoreProvider } from '../store/AppStoreProvider'
import SyncSection from '../components/SyncSection'
import DuyetThietBi from '../components/DuyetThietBi'
import ManDangNhapDub from '../components/dubbing/ManDangNhapDub'
import ThanhDub from '../components/dubbing/ThanhDub'
import { nhomGiongDub } from '../components/dubbing/giongDub'
import { layDangNhap, layTenDangNhap } from './dangKy'
import type { CachDangNhap } from './kieu'

const pluginGia: CachDangNhap = { kieu: 'chuyen-huong', ten: 'id.example.com', url: () => 'https://id.example.com/go' }

vi.mock('./chonPluginBat', async (goc) => ({
  ...(await goc<typeof import('./chonPluginBat')>()),
  chonDangNhap: () => pluginGia,
}))
vi.mock('../sync/reloadApp', () => ({ reloadApp: vi.fn() }))

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  localStorage.clear()
  sessionStorage.clear()
  history.replaceState(null, '', '/')
})

const khacOrigin = () => vi.stubEnv('VITE_SERVER_URL', 'https://api.example.com')
const cungOrigin = () => vi.stubEnv('VITE_SERVER_URL', '')

function dungThanh() {
  return render(
    <ThanhDub
      kieu="khach"
      man={{ man: 'nha' }}
      tieuDe="Tiêu đề"
      dienThoai={false}
      returnTo="/dubbing"
      onVeNha={vi.fn()}
      onQuayLai={vi.fn()}
      url=""
      onDoiUrl={vi.fn()}
      onGui={vi.fn()}
      linkHong={false}
      khoa={false}
      loi={null}
      nhomGiong={nhomGiongDub([{ id: 'local:an', ten: 'An' }], false)}
      giongChon="local:an"
      onChonGiong={vi.fn()}
    />,
  )
}

describe('đăng nhập chuyển hướng khi server khác origin', () => {
  it('cùng origin: layDangNhap trả plugin, SyncSection có link đăng nhập', () => {
    cungOrigin()
    expect(layDangNhap()).toBe(pluginGia)
    render(<Tooltip.Provider><AppStoreProvider><SyncSection onMoQuanLyKey={() => {}} onMoQuanLyAudio={() => {}} /></AppStoreProvider></Tooltip.Provider>)
    expect(screen.getByTestId('sync-login-link')).toBeInTheDocument()
  })

  it('khác origin: layDangNhap null, tên vẫn còn, SyncSection dùng ô dán key', () => {
    khacOrigin()
    expect(layDangNhap()).toBeNull()
    expect(layTenDangNhap()).toBe('id.example.com')
    render(<Tooltip.Provider><AppStoreProvider><SyncSection onMoQuanLyKey={() => {}} onMoQuanLyAudio={() => {}} /></AppStoreProvider></Tooltip.Provider>)
    expect(screen.getByTestId('dan-key')).toBeInTheDocument()
    expect(screen.queryByTestId('sync-login-link')).toBeNull()
  })

  it('vỏ app native, chưa đặt gốc server: không link chuyển hướng, SyncSection hiện ô gốc server', async () => {
    cungOrigin()
    vi.stubGlobal('Capacitor', { isNativePlatform: () => true, getPlatform: () => 'android' })
    expect(layDangNhap()).toBeNull()
    render(<Tooltip.Provider><AppStoreProvider><SyncSection onMoQuanLyKey={() => {}} onMoQuanLyAudio={() => {}} /></AppStoreProvider></Tooltip.Provider>)
    expect(await screen.findByTestId('goc-server')).toBeInTheDocument()
    expect(screen.queryByTestId('sync-login-link')).toBeNull()
  })

  it('khác origin: cổng /dubbing dùng ô dán key, không link tới dịch vụ', () => {
    khacOrigin()
    const { container } = render(<ManDangNhapDub returnTo="/dubbing" />)
    expect(screen.getByTestId('dan-key')).toBeInTheDocument()
    expect(container.querySelector('a[href*="id.example.com"]')).toBeNull()
  })

  it('ThanhDub của khách: có link khi cùng origin, không có khi khác origin', () => {
    cungOrigin()
    const a = dungThanh()
    expect(a.container.querySelector('a.dub-thanh-dang-nhap')).toHaveAttribute('href', 'https://id.example.com/go')
    a.unmount()
    khacOrigin()
    const b = dungThanh()
    expect(b.container.querySelector('a.dub-thanh-dang-nhap')).toBeNull()
  })

  it('khác origin: dialog duyệt thiết bị dùng ô dán key, vẫn hiện mã', () => {
    khacOrigin()
    history.replaceState(null, '', '/?thietBi=ABCD-2345')
    render(<Tooltip.Provider><AppStoreProvider><DuyetThietBi /></AppStoreProvider></Tooltip.Provider>)
    expect(screen.getByTestId('dan-key')).toBeInTheDocument()
    expect(screen.queryByTestId('thiet-bi-login-link')).toBeNull()
    expect(document.body.textContent).toContain('ABCD-2345')
  })
})
