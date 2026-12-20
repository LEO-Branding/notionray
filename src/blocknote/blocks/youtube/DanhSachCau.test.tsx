import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { DanhSachCau } from './DanhSachCau'
import { dinhDangMs } from './duyetChung'
import type { CauDuyet } from './canhBaoLongTieng'

function cau(p: Partial<CauDuyet> & { batDauMs: number }): CauDuyet {
  return {
    ketThucMs: p.batDauMs + 1000,
    goc: `goc ${p.batDauMs}`,
    viet: `viet ${p.batDauMs}`,
    segment: null,
    heSo: null,
    lui: null,
    loai: [],
    manh: false,
    viTriMs: p.batDauMs,
    ...p,
  }
}

const CAU: CauDuyet[] = [
  cau({ batDauMs: 1000, heSo: 1.317, lui: 800, loai: ['tang_toc', 'day_lui'], viTriMs: 1800 }),
  cau({ batDauMs: 5000, heSo: 1.5, loai: ['tang_toc'], manh: true }),
  cau({ batDauMs: 9000, heSo: 1.0 }),
]

const scrollIntoView = vi.fn()
Element.prototype.scrollIntoView = scrollIntoView

type Props = React.ComponentProps<typeof DanhSachCau>

function dung(over: Partial<Props> = {}) {
  const props: Props = {
    cau: CAU,
    canSua: new Set<number>(),
    dangDoc: null,
    loc: 'tat_ca',
    onLoc: vi.fn(),
    onTua: vi.fn(),
    onBatTatCanSua: vi.fn(),
    ...over,
  }
  const r = render(<DanhSachCau {...props} />)
  return { props, ...r }
}

describe('dinhDangMs', () => {
  it('m:ss và h:mm:ss', () => {
    expect(dinhDangMs(0)).toBe('0:00')
    expect(dinhDangMs(65_900)).toBe('1:05')
    expect(dinhDangMs(3_725_000)).toBe('1:02:05')
  })
})

describe('DanhSachCau', () => {
  it('huy hiệu hệ số và lùi chỉ hiện khi hàng có cảnh báo tương ứng', () => {
    dung()
    expect(screen.getAllByTestId('nhan-he-so').map((e) => e.textContent)).toEqual(['×1.32', '×1.50'])
    expect(screen.getAllByTestId('nhan-lui').map((e) => e.textContent)).toEqual(['+0.8 s'])
  })

  it('lọc cảnh báo chỉ giữ hàng có loai; lọc cần sửa chỉ giữ hàng đã đánh dấu', () => {
    const a = dung({ loc: 'canh_bao' })
    expect(screen.getAllByTestId('duyet-cau')).toHaveLength(2)
    a.unmount()
    dung({ loc: 'can_sua', canSua: new Set([9000, 777]) })
    expect(screen.getAllByTestId('duyet-cau')).toHaveLength(1)
  })

  it('nút lọc dùng đúng chữ và gọi onLoc', () => {
    const { props } = dung()
    fireEvent.click(screen.getByRole('button', { name: 'Cảnh báo' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cần sửa' }))
    fireEvent.click(screen.getByRole('button', { name: 'Tất cả' }))
    expect((props.onLoc as ReturnType<typeof vi.fn>).mock.calls.map((c) => c[0])).toEqual(['canh_bao', 'can_sua', 'tat_ca'])
  })

  it('bấm hàng gọi onTua(viTriMs); đổi ô cần sửa gọi onBatTatCanSua và không onTua', () => {
    const { props } = dung({ canSua: new Set([5000]) })
    fireEvent.click(screen.getAllByTestId('duyet-cau')[0])
    expect(props.onTua).toHaveBeenCalledWith(1800)
    ;(props.onTua as ReturnType<typeof vi.fn>).mockClear()
    const o = screen.getAllByTestId('o-can-sua')
    expect(o[1]).toBeChecked()
    expect(o[0]).not.toBeChecked()
    fireEvent.click(o[1])
    expect(props.onBatTatCanSua).toHaveBeenCalledWith(5000)
    expect(props.onTua).not.toHaveBeenCalled()
  })

  it('hàng dangDoc có data-dang-doc=true và được cuộn vào tầm nhìn khi đổi', () => {
    const { props, rerender } = dung({ dangDoc: 0 })
    expect(screen.getAllByTestId('duyet-cau').map((e) => e.getAttribute('data-dang-doc'))).toEqual(['true', 'false', 'false'])
    scrollIntoView.mockClear()
    rerender(<DanhSachCau {...props} dangDoc={1} />)
    expect(scrollIntoView).toHaveBeenCalled()
    expect(screen.getAllByTestId('duyet-cau')[1]).toHaveAttribute('data-dang-doc', 'true')
  })

  it('bọc memo: không vẽ lại khi props giữ nguyên danh tính', () => {
    // React.memo components expose $$typeof Symbol(react.memo).
    expect((DanhSachCau as unknown as { $$typeof: symbol }).$$typeof.toString()).toBe('Symbol(react.memo)')
  })

  it('độ mạnh huy hiệu tính riêng từng loại', () => {
    dung({ cau: [cau({ batDauMs: 1000, heSo: 1.5, lui: 800, loai: ['tang_toc', 'day_lui'], manh: true })] })
    expect(screen.getByTestId('nhan-he-so')).toHaveAttribute('data-manh', 'true')
    expect(screen.getByTestId('nhan-lui')).toHaveAttribute('data-manh', 'false')
  })

  it('mỗi ô cần sửa có aria-label riêng theo thời điểm', () => {
    dung()
    expect(screen.getAllByTestId('o-can-sua').map((e) => e.getAttribute('aria-label'))).toEqual(['Cần sửa 0:01', 'Cần sửa 0:05', 'Cần sửa 0:09'])
  })
})
