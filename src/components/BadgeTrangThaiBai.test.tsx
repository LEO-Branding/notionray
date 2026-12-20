import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import BadgeTrangThaiBai, { nhanTrangThai } from './BadgeTrangThaiBai'

describe('BadgeTrangThaiBai', () => {
  it('trang thường: hiện nút "Đưa vào luồng blog", bấm → set y_tuong', async () => {
    const user = userEvent.setup()
    const onSet = vi.fn()
    render(<BadgeTrangThaiBai pageId="p1" trangThai={undefined} onSetTrangThai={onSet} />)
    await user.click(screen.getByTestId('nut-vao-luong-blog'))
    expect(onSet).toHaveBeenCalledWith('p1', 'y_tuong')
  })

  it('trang trong luồng: badge hiện nhãn, mở menu chọn được trạng thái khác', async () => {
    const user = userEvent.setup()
    const onSet = vi.fn()
    render(<BadgeTrangThaiBai pageId="p1" trangThai="y_tuong" onSetTrangThai={onSet} />)
    const badge = screen.getByTestId('badge-trang-thai-bai')
    expect(badge).toHaveTextContent(nhanTrangThai('y_tuong'))
    await user.click(badge)
    await user.click(screen.getByTestId('chon-trang-thai-san_sang'))
    expect(onSet).toHaveBeenCalledWith('p1', 'san_sang')
    // menu đóng sau khi chọn
    expect(screen.queryByTestId('chon-trang-thai-san_sang')).not.toBeInTheDocument()
  })

  it('mục "Gỡ khỏi luồng blog" gọi với null', async () => {
    const user = userEvent.setup()
    const onSet = vi.fn()
    render(<BadgeTrangThaiBai pageId="p1" trangThai="da_dang" onSetTrangThai={onSet} />)
    await user.click(screen.getByTestId('badge-trang-thai-bai'))
    await user.click(screen.getByTestId('go-khoi-luong-blog'))
    expect(onSet).toHaveBeenCalledWith('p1', null)
  })

  // Ca này phủ chỗ ca Escape KHÔNG với tới: nhánh mousedown của
  // `useDongKhiBamNgoai` là nhánh DUY NHẤT đọc `goc.current`, nên gỡ hoặc gắn
  // nhầm `ref={goc}` ở component chỉ vỡ ở đây — ca Escape vẫn xanh vì nó gọi
  // `dong()` vô điều kiện, còn test của chính hook thì tự dựng `goc` riêng
  // nên phủ hook chứ không phủ phần NỐI DÂY này.
  it('bấm ra ngoài đóng menu', async () => {
    const user = userEvent.setup()
    render(<BadgeTrangThaiBai pageId="p1" trangThai="y_tuong" onSetTrangThai={vi.fn()} />)
    await user.click(screen.getByTestId('badge-trang-thai-bai'))
    expect(screen.getByRole('listbox')).toBeInTheDocument()
    await user.click(document.body)
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })

  it('Escape đóng menu', async () => {
    const user = userEvent.setup()
    render(<BadgeTrangThaiBai pageId="p1" trangThai="y_tuong" onSetTrangThai={vi.fn()} />)
    await user.click(screen.getByTestId('badge-trang-thai-bai'))
    expect(screen.getByRole('listbox')).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })

  it('menu có mục Đang đăng (dang_dang) đúng vị trí sau san_sang, mọi mục có chấm màu không emoji, chọn được', async () => {
    const user = userEvent.setup()
    const onSet = vi.fn()
    render(<BadgeTrangThaiBai pageId="p1" trangThai="san_sang" onSetTrangThai={onSet} />)
    await user.click(screen.getByTestId('badge-trang-thai-bai'))
    const muc = screen.getAllByRole('option').map((o) => o.textContent)
    expect(muc.indexOf(nhanTrangThai('dang_dang'))).toBe(muc.indexOf(nhanTrangThai('san_sang')) + 1)
    for (const o of screen.getAllByRole('option')) {
      expect(o.textContent).not.toMatch(/\p{Extended_Pictographic}/u)
      expect(o.querySelector('.page-status-dot')).toHaveAttribute('data-trang-thai', o.dataset.testid?.replace('chon-trang-thai-', ''))
    }
    await user.click(screen.getByTestId('chon-trang-thai-dang_dang'))
    expect(onSet).toHaveBeenCalledWith('p1', 'dang_dang')
  })

  it('badge dang_dang mang nhãn Đang đăng + chấm màu (không emoji) và data-trang-thai (nguồn màu)', () => {
    render(<BadgeTrangThaiBai pageId="p1" trangThai="dang_dang" onSetTrangThai={vi.fn()} />)
    const badge = screen.getByTestId('badge-trang-thai-bai')
    expect(badge).toHaveTextContent('Đang đăng')
    // Không dùng emoji (quyết định của chủ dự án): trạng thái nói bằng CHẤM MÀU cùng khuôn
    // sidebar (.page-status-dot[data-trang-thai]) — trong badge lẫn trong menu.
    expect(badge.textContent).not.toMatch(/\p{Extended_Pictographic}/u)
    expect(badge.querySelector('.page-status-dot')).toHaveAttribute('data-trang-thai', 'dang_dang')
    expect(badge).toHaveAttribute('data-trang-thai', 'dang_dang')
  })

  it('menu có "Gỡ đăng" và "Đã gỡ"; chọn "Gỡ đăng" gọi onSetTrangThai với go_dang', async () => {
    const user = userEvent.setup()
    const onSet = vi.fn()
    render(<BadgeTrangThaiBai pageId="p1" trangThai="da_dang" onSetTrangThai={onSet} />)
    await user.click(screen.getByTestId('badge-trang-thai-bai'))
    expect(screen.getByTestId('chon-trang-thai-go_dang')).toHaveTextContent('Gỡ đăng')
    expect(screen.getByTestId('chon-trang-thai-da_go')).toHaveTextContent('Đã gỡ')
    await user.click(screen.getByTestId('chon-trang-thai-go_dang'))
    expect(onSet).toHaveBeenCalledWith('p1', 'go_dang')
  })

  it('badge da_go mang data-trang-thai="da_go" để CSS tô màu', () => {
    render(<BadgeTrangThaiBai pageId="p1" trangThai="da_go" onSetTrangThai={vi.fn()} />)
    expect(screen.getByTestId('badge-trang-thai-bai')).toHaveAttribute('data-trang-thai', 'da_go')
  })
})
