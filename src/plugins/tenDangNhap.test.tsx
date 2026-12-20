import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import * as Tooltip from '@radix-ui/react-tooltip'
import { AppStoreProvider } from '../store/AppStoreProvider'
import SyncSection from '../components/SyncSection'
import ManChiaSeRieng from '../public/ManChiaSeRieng'
import type { CachDangNhap } from './kieu'

// Plugin giả: tên dịch vụ đăng nhập phải đi từ plugin vào chữ, không có chữ nào
// của plugin riêng nằm cứng trong catalog.
const hien = vi.hoisted(() => ({ cach: null as CachDangNhap | null }))
vi.mock('./dangKy', () => ({ layDangNhap: () => hien.cach }))
vi.mock('./dangKyCongKhai', () => ({ layDangNhapCongKhai: () => hien.cach }))

const pluginGia: CachDangNhap = { kieu: 'chuyen-huong', ten: 'id.example.com', url: () => 'https://id.example.com/go' }

afterEach(() => { hien.cach = null; localStorage.clear() })

describe('tên dịch vụ đăng nhập lấy từ plugin', () => {
  it('SyncSection: nút đăng nhập mang tên plugin, không nhắc tên dịch vụ cố định', () => {
    hien.cach = pluginGia
    const { container } = render(
      <Tooltip.Provider><AppStoreProvider><SyncSection onMoQuanLyKey={() => {}} onMoQuanLyAudio={() => {}} /></AppStoreProvider></Tooltip.Provider>,
    )
    const link = screen.getByTestId('sync-login-link')
    expect(link).toHaveTextContent('Đăng nhập id.example.com để bật sync')
    expect(container.textContent).not.toMatch(/\{ten\}/)
  })

  it('ManChiaSeRieng: có plugin → câu mời đăng nhập mang tên plugin', () => {
    hien.cach = pluginGia
    const { container } = render(<ManChiaSeRieng kind="can-dang-nhap" email={null} />)
    expect(container.textContent).toContain('Đăng nhập id.example.com bằng email được mời để xem.')
    expect(container.textContent).not.toMatch(/\{ten\}/)
  })

  it('ManChiaSeRieng: không có plugin → biến thể không tên, không còn "{ten}" sót lại', () => {
    const { container } = render(<ManChiaSeRieng kind="can-dang-nhap" email={null} />)
    expect(container.textContent).toContain('Đăng nhập bằng email được mời để xem.')
    expect(container.textContent).not.toMatch(/\{ten\}|id\.example\.com/i)
  })
})
