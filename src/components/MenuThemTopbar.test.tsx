import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import * as Tooltip from '@radix-ui/react-tooltip'
import MenuThemTopbar from './MenuThemTopbar'

function dung(props: Partial<React.ComponentProps<typeof MenuThemTopbar>> = {}) {
  const goc = {
    onXuatMarkdown: vi.fn(),
    onXuatPdf: vi.fn(),
    xuatKhoa: false,
    formChuaXem: 0,
  }
  render(
    <Tooltip.Provider delayDuration={0}>
      <MenuThemTopbar {...goc} {...props} />
    </Tooltip.Provider>,
  )
  return goc
}

describe('MenuThemTopbar — nút ⋯ gom Xuất / Lịch sử / Form / Phản hồi', () => {
  it('nút có tên "Thêm", đóng sẵn; bấm mở menu có hai mục xuất', async () => {
    dung()
    const nut = screen.getByTestId('nut-menu-them')
    expect(nut).toHaveAccessibleName('Thêm')
    expect(nut).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByTestId('export-md-button')).not.toBeInTheDocument()
    await userEvent.click(nut)
    expect(nut).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByTestId('export-md-button')).toHaveTextContent('Xuất Markdown')
    expect(screen.getByTestId('export-pdf-button')).toHaveTextContent('Xuất PDF')
  })

  it('chọn mục xuất → gọi handler rồi menu đóng', async () => {
    const goc = dung()
    await userEvent.click(screen.getByTestId('nut-menu-them'))
    await userEvent.click(screen.getByTestId('export-md-button'))
    expect(goc.onXuatMarkdown).toHaveBeenCalledTimes(1)
    expect(screen.queryByTestId('export-md-button')).not.toBeInTheDocument()
  })

  it('đang xuất → cả hai mục xuất bị khoá', async () => {
    dung({ xuatKhoa: true })
    await userEvent.click(screen.getByTestId('nut-menu-them'))
    expect(screen.getByTestId('export-md-button')).toBeDisabled()
    expect(screen.getByTestId('export-pdf-button')).toBeDisabled()
  })

  it('không truyền onLichSu/onForm/onPhanHoi → không có ba mục đó', async () => {
    dung()
    await userEvent.click(screen.getByTestId('nut-menu-them'))
    expect(screen.queryByTestId('nut-lich-su')).not.toBeInTheDocument()
    expect(screen.queryByTestId('open-form-button')).not.toBeInTheDocument()
    expect(screen.queryByTestId('nut-phan-hoi')).not.toBeInTheDocument()
  })

  it('mục panel là menuitemcheckbox, aria-checked theo panel đang mở; chọn → gọi handler', async () => {
    const onLichSu = vi.fn()
    const onPhanHoi = vi.fn()
    dung({ onLichSu, lichSuMo: true, onPhanHoi, phanHoiMo: false })
    await userEvent.click(screen.getByTestId('nut-menu-them'))
    const lichSu = screen.getByTestId('nut-lich-su')
    expect(lichSu).toHaveAttribute('role', 'menuitemcheckbox')
    expect(lichSu).toHaveAttribute('aria-checked', 'true')
    expect(lichSu).toHaveTextContent('Lịch sử phiên bản')
    expect(screen.getByTestId('nut-phan-hoi')).toHaveAttribute('aria-checked', 'false')
    await userEvent.click(screen.getByTestId('nut-phan-hoi'))
    expect(onPhanHoi).toHaveBeenCalledTimes(1)
    expect(onLichSu).not.toHaveBeenCalled()
  })

  it('formChuaXem > 0 → mục "Form (3)" kèm sr-only, nút ⋯ có chấm báo và tên đọc số chưa xem', async () => {
    dung({ onForm: vi.fn(), formChuaXem: 3 })
    const nut = screen.getByTestId('nut-menu-them')
    expect(screen.getByTestId('menu-them-cham')).toBeInTheDocument()
    expect(nut).toHaveAccessibleName('Thêm — 3 phản hồi chưa xem')
    await userEvent.click(nut)
    const form = screen.getByTestId('open-form-button')
    expect(form).toHaveTextContent('Form (3)')
    expect(form).toHaveAccessibleName('Form (3) phản hồi chưa xem')
  })

  it('formChuaXem = 0 → không có chấm, mục chỉ ghi "Form"', async () => {
    dung({ onForm: vi.fn() })
    expect(screen.queryByTestId('menu-them-cham')).not.toBeInTheDocument()
    await userEvent.click(screen.getByTestId('nut-menu-them'))
    expect(screen.getByTestId('open-form-button')).toHaveTextContent(/^Form$/)
  })

  it('Esc đóng menu và trả focus về nút ⋯', async () => {
    dung()
    const nut = screen.getByTestId('nut-menu-them')
    await userEvent.click(nut)
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByTestId('export-md-button')).not.toBeInTheDocument()
    expect(nut).toHaveFocus()
  })

  // Chunk lazy của panel Lịch sử tải lần đầu — menu đã đóng ngay
  // khi chọn mục nên nút ⋯ phải mang `aria-busy`; mở lại menu thì mục khoá.
  it('lichSuDangTai → nút ⋯ aria-busy, mục Lịch sử disabled + aria-busy; mục Form không dính', async () => {
    dung({ onLichSu: vi.fn(), onForm: vi.fn(), lichSuDangTai: true })
    const nut = screen.getByTestId('nut-menu-them')
    expect(nut).toHaveAttribute('aria-busy', 'true')
    await userEvent.click(nut)
    const muc = screen.getByTestId('nut-lich-su')
    expect(muc).toBeDisabled()
    expect(muc).toHaveAttribute('aria-busy', 'true')
    expect(screen.getByTestId('open-form-button')).toBeEnabled()
  })

  it('không dangTai → nút ⋯ và mục không có aria-busy, mục bấm được', async () => {
    dung({ onLichSu: vi.fn() })
    const nut = screen.getByTestId('nut-menu-them')
    expect(nut).not.toHaveAttribute('aria-busy', 'true')
    await userEvent.click(nut)
    const muc = screen.getByTestId('nut-lich-su')
    expect(muc).toBeEnabled()
    expect(muc).not.toHaveAttribute('aria-busy', 'true')
  })

  it('chọn mục mở panel → KHÔNG trả focus về nút ⋯ (panel sẽ tự nhận focus)', async () => {
    const onLichSu = vi.fn()
    dung({ onLichSu })
    const nut = screen.getByTestId('nut-menu-them')
    await userEvent.click(nut)
    await userEvent.click(screen.getByTestId('nut-lich-su'))
    expect(nut).not.toHaveFocus()
  })
})
