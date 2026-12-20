import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { ThanhThoiGian } from './ThanhThoiGian'
import type { CauDuyet } from './canhBaoLongTieng'

function cau(p: Partial<CauDuyet> & { batDauMs: number }): CauDuyet {
  return {
    ketThucMs: p.batDauMs + 1000,
    goc: 'g',
    viet: 'v',
    segment: null,
    heSo: null,
    lui: null,
    loai: [],
    manh: false,
    viTriMs: p.batDauMs,
    ...p,
  }
}

const SEG = { i: 0, file: 0, offset: 0, dur: 1000, playStart: 0, playDur: 1000 }

const CAU: CauDuyet[] = [
  cau({ batDauMs: 10_000, heSo: 1.32, lui: 800, loai: ['tang_toc', 'day_lui'], manh: false, viTriMs: 10_000, segment: SEG }),
  cau({ batDauMs: 50_000, heSo: 1.5, loai: ['tang_toc'], manh: true, viTriMs: 50_000, segment: SEG }),
  cau({ batDauMs: 80_000, loai: ['khong_long_tieng'] }),
]

function dung(over: Partial<React.ComponentProps<typeof ThanhThoiGian>> = {}) {
  const onTua = vi.fn()
  render(<ThanhThoiGian cau={CAU} canSua={new Set()} tongMs={100_000} hienTaiMs={25_000} onTua={onTua} {...over} />)
  return { onTua }
}

describe('ThanhThoiGian', () => {
  it('đặt vạch theo phần trăm viTriMs / tongMs, mỗi loại cảnh báo một vạch', () => {
    dung()
    const canhBao = screen.getAllByTestId('vach-canh-bao')
    // Row 0 has two warnings, row 1 one; the no-dub row is a line mark, not a warning mark.
    expect(canhBao).toHaveLength(3)
    expect(canhBao.map((e) => e.getAttribute('data-loai'))).toEqual(['tang_toc', 'day_lui', 'tang_toc'])
    expect(canhBao[0].style.left).toBe('10%')
    expect(canhBao[2].style.left).toBe('50%')
    expect(canhBao[0]).toHaveAttribute('title', '×1.32 · +0.8 s')
    expect(canhBao[2]).toHaveAttribute('title', '×1.50')
    expect(canhBao[0]).toHaveAttribute('data-manh', 'false')
    expect(canhBao[2]).toHaveAttribute('data-manh', 'true')
  })

  it('vạch câu: một vạch mỗi hàng, data-loai theo việc có lồng tiếng hay không', () => {
    dung()
    const vach = screen.getAllByTestId('vach-cau')
    expect(vach.map((e) => e.getAttribute('data-loai'))).toEqual(['long_tieng', 'long_tieng', 'khong_long_tieng'])
    expect(vach[2].style.left).toBe('80%')
  })

  it('cờ cần sửa chỉ vẽ cho hàng có batDauMs trong canSua; dấu mồ côi bị bỏ', () => {
    dung({ canSua: new Set([50_000, 123_456]) })
    const co = screen.getAllByTestId('vach-can-sua')
    expect(co).toHaveLength(1)
    expect(co[0].style.left).toBe('50%')
  })

  it('đầu đọc nằm tại hienTaiMs / tongMs', () => {
    dung()
    expect(screen.getByTestId('duyet-dau-doc').style.left).toBe('25%')
  })

  it('phần đã phát tô từ đầu thanh tới hienTaiMs', () => {
    dung()
    expect(screen.getByTestId('duyet-da-phat').style.width).toBe('25%')
  })

  it('bấm thanh tại 25% chiều rộng gọi onTua(0.25 * tongMs)', () => {
    const { onTua } = dung()
    const thanh = screen.getByTestId('duyet-thanh')
    thanh.getBoundingClientRect = () => ({ left: 100, width: 400, top: 0, right: 500, bottom: 44, height: 44, x: 100, y: 0, toJSON() {} })
    fireEvent.click(thanh, { clientX: 200 })
    expect(onTua).toHaveBeenCalledWith(25_000)
  })

  it('tongMs = 0 không chia cho 0 và không gọi onTua', () => {
    const { onTua } = dung({ tongMs: 0 })
    const thanh = screen.getByTestId('duyet-thanh')
    fireEvent.click(thanh, { clientX: 5 })
    expect(onTua).not.toHaveBeenCalled()
    expect(within(thanh).getByTestId('duyet-dau-doc').style.left).toBe('0%')
  })

  it('độ mạnh tính riêng từng loại: hàng ×1.50 + 0.8 s chỉ có tăng tốc mạnh', () => {
    render(
      <ThanhThoiGian
        cau={[cau({ batDauMs: 1000, heSo: 1.5, lui: 800, loai: ['tang_toc', 'day_lui'], manh: true, segment: SEG })]}
        canSua={new Set()}
        tongMs={10_000}
        hienTaiMs={0}
        onTua={vi.fn()}
      />,
    )
    const [tangToc, dayLui] = screen.getAllByTestId('vach-canh-bao')
    expect(tangToc).toHaveAttribute('data-manh', 'true')
    expect(dayLui).toHaveAttribute('data-manh', 'false')
  })

  it('vạch câu và cờ cần sửa có tooltip', () => {
    dung({ canSua: new Set([50_000]) })
    expect(screen.getAllByTestId('vach-cau').map((e) => e.getAttribute('title'))).toEqual([
      '0:10 · đã lồng tiếng',
      '0:50 · đã lồng tiếng',
      '1:20 · chưa lồng tiếng',
    ])
    expect(screen.getByTestId('vach-can-sua')).toHaveAttribute('title', 'Cần sửa')
  })

  it('chú giải dưới thanh liệt kê năm màu', () => {
    dung()
    const cg = screen.getByTestId('duyet-chu-giai')
    for (const t of ['Tăng tốc', 'Đẩy lùi', 'Đã lồng tiếng', 'Chưa lồng tiếng', 'Cần sửa']) expect(cg).toHaveTextContent(t)
  })
})
