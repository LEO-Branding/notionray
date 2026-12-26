import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { layChiTietDemo, layDanhSachDemo } from './demoApi'
import KhachDub from './KhachDub'

vi.mock('./demoApi', () => ({ layDanhSachDemo: vi.fn(), layChiTietDemo: vi.fn() }))

afterEach(cleanup)

const DEMO = { id: 'd1', videoId: 'dQw4w9WgXcQ', tieuDe: 'Video một', cacGiong: ['alloy'] }

describe('KhachDub — one <main> per screen', () => {
  it('home: the sign-in block and the demo grid share it', async () => {
    vi.mocked(layDanhSachDemo).mockResolvedValue({ items: [DEMO], giongLocal: [] })
    render(<KhachDub man={{ man: 'nha' }} dienThoai={false} dieuHuong={vi.fn()} />)
    const luoi = await screen.findByTestId('dub-demo-luoi')
    const main = screen.getByRole('main')
    expect(main).toContainElement(luoi)
    expect(main).toContainElement(screen.getByTestId('dub-dang-nhap'))
  })

  it('demo screen: the error state is inside it too', async () => {
    vi.mocked(layChiTietDemo).mockResolvedValue({ ok: false, ma: 'khong_con' })
    render(<KhachDub man={{ man: 'demo', id: 'd1' }} dienThoai={false} dieuHuong={vi.fn()} />)
    await waitFor(() => expect(screen.getByTestId('dub-demo-loi')).toBeInTheDocument())
    expect(screen.getByRole('main')).toContainElement(screen.getByTestId('dub-demo-loi'))
  })
})
