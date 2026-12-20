import { describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import NhanTrang from './NhanTrang'

function dung(over: Partial<Parameters<typeof NhanTrang>[0]> = {}) {
  const props = {
    pageId: 'p1', nhan: ['Kế hoạch', 'Blog'], goiY: ['Kế hoạch', 'Blog', 'Ý tưởng'],
    onSetNhan: vi.fn(), onLocNhan: vi.fn(), onLoi: vi.fn(), ...over,
  }
  render(<NhanTrang {...props} />)
  return props
}

describe('NhanTrang', () => {
  it('hiện mỗi nhãn một chip; bấm chip → lọc theo nhãn đó', async () => {
    const p = dung()
    expect(screen.getByTestId('nhan-chip-0')).toHaveTextContent('Kế hoạch')
    await userEvent.click(screen.getByTestId('nhan-chip-1'))
    expect(p.onLocNhan).toHaveBeenCalledWith('Blog')
  })

  it('nút ✕ gỡ đúng nhãn, giữ các nhãn còn lại; gỡ nhãn cuối → null', async () => {
    const p = dung()
    await userEvent.click(screen.getByRole('button', { name: 'Gỡ nhãn Kế hoạch' }))
    expect(p.onSetNhan).toHaveBeenCalledWith('p1', ['Blog'])
    const q = dung({ nhan: ['Một'] })
    await userEvent.click(screen.getByRole('button', { name: 'Gỡ nhãn Một' }))
    expect(q.onSetNhan).toHaveBeenCalledWith('p1', null)
  })

  it('gõ + Enter thêm nhãn đã chuẩn hoá vào CUỐI, ô nhập trống lại', async () => {
    const p = dung()
    const o = screen.getByTestId('nhan-nhap')
    await userEvent.type(o, '  ý   tưởng {Enter}')
    expect(p.onSetNhan).toHaveBeenCalledWith('p1', ['Kế hoạch', 'Blog', 'ý tưởng'])
    expect(o).toHaveValue('')
  })

  it('Enter với ô trống không gọi gì; Esc xoá nháp', async () => {
    const p = dung()
    const o = screen.getByTestId('nhan-nhap')
    await userEvent.type(o, '{Enter}')
    expect(p.onSetNhan).not.toHaveBeenCalled()
    await userEvent.type(o, 'nháp{Escape}')
    expect(o).toHaveValue('')
    expect(p.onSetNhan).not.toHaveBeenCalled()
  })

  it('nhãn trùng (không phân biệt hoa/thường) → báo lỗi, không ghi', async () => {
    const p = dung()
    await userEvent.type(screen.getByTestId('nhan-nhap'), 'BLOG{Enter}')
    expect(p.onSetNhan).not.toHaveBeenCalled()
    expect(p.onLoi).toHaveBeenCalledWith('Trang đã có nhãn "Blog".')
  })

  it('vượt trần → thông điệp của kiemTraNhan, không ghi', async () => {
    const p = dung({ nhan: Array.from({ length: 20 }, (_, i) => `n${i}`) })
    await userEvent.type(screen.getByTestId('nhan-nhap'), 'thứ 21{Enter}')
    expect(p.onSetNhan).not.toHaveBeenCalled()
    expect(p.onLoi).toHaveBeenCalledWith('Chỉ được tối đa 20 nhãn mỗi trang.')
    // `cleanup()` là bắt buộc: gọi `dung()` lần hai trong CÙNG
    // `it()` mà không dọn lần một khiến hai <NhanTrang> cùng tồn tại trong
    // DOM, cả hai đều có `data-testid="nhan-nhap"` → getByTestId ném lỗi
    // "multiple elements" dù implementation đúng. Đây là lỗi cách ly test,
    // không phải hành vi cần kiểm; dọn trước khi dựng lại là đủ, không đổi ý
    // nghĩa ca test.
    cleanup()
    const q = dung({ nhan: [] })
    await userEvent.type(screen.getByTestId('nhan-nhap'), `${'x'.repeat(41)}{Enter}`)
    expect(q.onSetNhan).not.toHaveBeenCalled()
    expect(q.onLoi).toHaveBeenCalledWith('Mỗi nhãn tối đa 40 ký tự.')
  })

  it('datalist gợi ý CHỈ những nhãn trang chưa có', () => {
    dung()
    // id datalist sinh bằng useId (duy nhất theo instance) — đọc qua thuộc
    // tính `list` của ô nhập thay vì hardcode id.
    const o = screen.getByTestId('nhan-nhap')
    const ds = document.getElementById(o.getAttribute('list')!) as HTMLDataListElement
    expect([...ds.options].map((opt) => opt.value)).toEqual(['Ý tưởng'])
  })

  it('không nhãn: vẫn hiện ô "+ Nhãn", không chip nào', () => {
    dung({ nhan: undefined })
    expect(screen.queryByTestId('nhan-chip-0')).not.toBeInTheDocument()
    expect(screen.getByTestId('nhan-nhap')).toBeInTheDocument()
  })

  it('readOnly: chip vẫn bấm lọc được, không có ✕ và không có ô nhập', async () => {
    const p = dung({ readOnly: true })
    await userEvent.click(screen.getByTestId('nhan-chip-1'))
    expect(p.onLocNhan).toHaveBeenCalledWith('Blog')
    expect(screen.queryByRole('button', { name: 'Gỡ nhãn Blog' })).not.toBeInTheDocument()
    expect(screen.queryByTestId('nhan-nhap')).not.toBeInTheDocument()
  })
})
