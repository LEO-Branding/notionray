import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import * as Tooltip from '@radix-ui/react-tooltip'
import { afterEach, describe, expect, it, vi } from 'vitest'
import ThanhCongCuDoThi from './ThanhCongCuDoThi'
import { hoTroWebGL } from './hoTroWebGL'
import { phatResize } from '../../test/resizeObserverGia'
import { TUY_CHON_MAC_DINH, type TuyChonDoThi } from './tuyChonDoThi'

vi.mock('./hoTroWebGL', () => ({ hoTroWebGL: vi.fn(() => true) }))
// Reset here, not at the end of a test: a failing assertion would skip it and leak "no
// WebGL" into every later test.
afterEach(() => { vi.mocked(hoTroWebGL).mockReturnValue(true) })

function dung(over: Partial<TuyChonDoThi> = {}, coTheCucBo = true) {
  const setTuyChon = vi.fn()
  const tuyChon = { ...TUY_CHON_MAC_DINH, ...over }
  render(
    <Tooltip.Provider delayDuration={0}>
      <ThanhCongCuDoThi tuyChon={tuyChon} setTuyChon={setTuyChon} coTheCucBo={coTheCucBo} />
    </Tooltip.Provider>,
  )
  return { setTuyChon, tuyChon }
}

describe('ThanhCongCuDoThi', () => {
  it('không thăm dò trong lần render đầu: chờ lúc rảnh', () => {
    vi.useFakeTimers()
    try {
      vi.mocked(hoTroWebGL).mockClear()
      dung()
      expect(hoTroWebGL).not.toHaveBeenCalled()
      act(() => { vi.runAllTimers() })
      expect(hoTroWebGL).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('bấm 3D trước lần thăm dò lúc rảnh: thăm dò ngay, không có WebGL thì vô hiệu và không đổi chế độ', () => {
    vi.useFakeTimers()
    try {
      vi.mocked(hoTroWebGL).mockClear().mockReturnValue(false)
      const { setTuyChon } = dung()
      expect(hoTroWebGL).not.toHaveBeenCalled()
      const nut = screen.getByRole('button', { name: '3D' })
      fireEvent.click(nut)
      expect(hoTroWebGL).toHaveBeenCalledTimes(1)
      expect(setTuyChon).not.toHaveBeenCalled()
      expect(nut).toHaveAttribute('aria-disabled', 'true')
    } finally {
      vi.useRealTimers()
    }
  })

  it('thăm dò WebGL một lần mỗi lần mount, không phải mỗi lần render', async () => {
    // A device without WebGL2 is not cached by the probe, and the toolbar re-renders on
    // every hover: probing per render would create a canvas each time.
    vi.mocked(hoTroWebGL).mockClear().mockReturnValue(false)
    const ui = (t: TuyChonDoThi) => (
      <Tooltip.Provider delayDuration={0}>
        <ThanhCongCuDoThi tuyChon={t} setTuyChon={vi.fn()} coTheCucBo />
      </Tooltip.Provider>
    )
    const { rerender, unmount } = render(ui(TUY_CHON_MAC_DINH))
    rerender(ui({ ...TUY_CHON_MAC_DINH, canhChaCon: true }))
    rerender(ui({ ...TUY_CHON_MAC_DINH, cheDoCum: 'nhom' }))
    rerender(ui(TUY_CHON_MAC_DINH))
    await waitFor(() => expect(screen.getByRole('button', { name: '3D' })).toHaveAttribute('aria-disabled', 'true'))
    expect(hoTroWebGL).toHaveBeenCalledTimes(1)
    // A reopened dialog probes again, so a transient failure does not stick.
    unmount()
    render(ui(TUY_CHON_MAC_DINH))
    await waitFor(() => expect(hoTroWebGL).toHaveBeenCalledTimes(2))
  })

  it('chế độ cụm: chỉ đổi cheDoCum', async () => {
    const { setTuyChon } = dung()
    expect(screen.getByRole('button', { name: 'Tự động' })).toHaveAttribute('aria-pressed', 'true')
    await userEvent.setup().click(screen.getByRole('button', { name: 'Nhóm' }))
    expect(setTuyChon).toHaveBeenCalledWith({ cheDoCum: 'nhom' })
  })

  it('cạnh cha–con: chỉ đổi canhChaCon', async () => {
    const { setTuyChon } = dung()
    await userEvent.setup().click(screen.getByRole('button', { name: 'Cạnh cha–con' }))
    expect(setTuyChon).toHaveBeenCalledWith({ canhChaCon: true })
  })

  it('quanh trang đang mở: chỉ đổi cucBo', async () => {
    const { setTuyChon } = dung()
    await userEvent.setup().click(screen.getByRole('button', { name: 'Quanh trang đang mở' }))
    expect(setTuyChon).toHaveBeenCalledWith({ cucBo: true })
  })

  it('độ sâu ẩn tới khi bật quanh trang', () => {
    dung()
    expect(screen.queryByRole('button', { name: 'Độ sâu 2' })).not.toBeInTheDocument()
  })

  it('độ sâu hiện khi bật quanh trang, chỉ đổi doSauCucBo', async () => {
    const { setTuyChon } = dung({ cucBo: true })
    expect(screen.getByRole('button', { name: 'Độ sâu 1' })).toHaveAttribute('aria-pressed', 'true')
    await userEvent.setup().click(screen.getByRole('button', { name: 'Độ sâu 2' }))
    expect(setTuyChon).toHaveBeenCalledWith({ doSauCucBo: 2 })
  })

  it('không có trang để cục bộ → nút vô hiệu và tooltip giải thích', async () => {
    const { setTuyChon } = dung({ cucBo: true }, false)
    const nut = screen.getByRole('button', { name: 'Quanh trang đang mở' })
    expect(nut).toHaveAttribute('aria-disabled', 'true')
    // The stored option stays on but is not applied, so no depth control either.
    expect(screen.queryByRole('button', { name: 'Độ sâu 1' })).not.toBeInTheDocument()
    const user = userEvent.setup()
    await user.click(nut)
    expect(setTuyChon).not.toHaveBeenCalled()
    // Reachable by keyboard: tabbing onto it opens the tooltip.
    await user.click(document.body)
    for (let i = 0; i < 12 && document.activeElement !== nut; i++) await user.tab()
    expect(nut).toHaveFocus()
    expect((await screen.findAllByText('Mở một trang để xem đồ thị quanh nó')).length).toBeGreaterThan(0)
  })

  it('không có nút đóng riêng: vỏ dialog giữ nút ✕ duy nhất', () => {
    dung()
    expect(screen.queryByRole('button', { name: 'Đóng đồ thị' })).not.toBeInTheDocument()
  })

  it('2D/3D: nút đầu thanh, aria-pressed theo chieuHienThi, bấm chỉ đổi chieuHienThi', async () => {
    const { setTuyChon } = dung()
    const nut = screen.getAllByRole('button')
    expect(nut[0]).toHaveTextContent('2D')
    expect(nut[1]).toHaveTextContent('3D')
    expect(nut[0]).toHaveAttribute('aria-pressed', 'true')
    expect(nut[1]).toHaveAttribute('aria-pressed', 'false')
    await userEvent.setup().click(nut[1])
    expect(setTuyChon).toHaveBeenCalledWith({ chieuHienThi: '3d' })
  })

  it('đang ở 3D: bấm 2D chỉ đổi chieuHienThi về 2d', async () => {
    const { setTuyChon } = dung({ chieuHienThi: '3d' })
    await userEvent.setup().click(screen.getByRole('button', { name: '2D' }))
    expect(setTuyChon).toHaveBeenCalledWith({ chieuHienThi: '2d' })
  })

  it('3D đã vô hiệu thì bấm không thăm dò lại, kể cả khi WebGL đã hồi', async () => {
    vi.mocked(hoTroWebGL).mockReturnValue(false)
    const { setTuyChon } = dung()
    const nut = screen.getByRole('button', { name: '3D' })
    await waitFor(() => expect(nut).toHaveAttribute('aria-disabled', 'true'))
    vi.mocked(hoTroWebGL).mockClear().mockReturnValue(true)
    await userEvent.setup().click(nut)
    expect(hoTroWebGL).not.toHaveBeenCalled()
    expect(setTuyChon).not.toHaveBeenCalled()
  })

  it('đang bật quanh trang: bấm lần nữa tắt cucBo', async () => {
    const { setTuyChon } = dung({ cucBo: true })
    await userEvent.setup().click(screen.getByRole('button', { name: 'Quanh trang đang mở' }))
    expect(setTuyChon).toHaveBeenCalledWith({ cucBo: false })
  })

  it('đang bật cạnh cha–con: bấm lần nữa tắt canhChaCon', async () => {
    const { setTuyChon } = dung({ canhChaCon: true })
    await userEvent.setup().click(screen.getByRole('button', { name: 'Cạnh cha–con' }))
    expect(setTuyChon).toHaveBeenCalledWith({ canhChaCon: false })
  })

  it('không có WebGL → 3D vô hiệu, không đổi chế độ, tooltip giải thích', async () => {
    vi.mocked(hoTroWebGL).mockReturnValue(false)
    const { setTuyChon } = dung()
    const nut = screen.getByRole('button', { name: '3D' })
    await waitFor(() => expect(nut).toHaveAttribute('aria-disabled', 'true'))
    const user = userEvent.setup()
    await user.click(nut)
    expect(setTuyChon).not.toHaveBeenCalled()
    await user.click(document.body)
    for (let i = 0; i < 12 && document.activeElement !== nut; i++) await user.tab()
    expect(nut).toHaveFocus()
    expect((await screen.findAllByText('Máy không hỗ trợ WebGL')).length).toBeGreaterThan(0)
  })

  it('publishes the toolbar bottom edge as --do-thi-thanh-day on its container and follows resizes', () => {
    const { container } = render(
      <div className="do-thi-khong-gian">
        <Tooltip.Provider delayDuration={0}>
          <ThanhCongCuDoThi tuyChon={TUY_CHON_MAC_DINH} setTuyChon={vi.fn()} coTheCucBo />
        </Tooltip.Provider>
      </div>,
    )
    const goc = container.firstElementChild as HTMLElement
    const thanh = screen.getByRole('toolbar', { name: 'Công cụ đồ thị' })
    // jsdom lays nothing out, so the geometry the callback reads is set by hand.
    Object.defineProperty(thanh, 'offsetTop', { configurable: true, value: 14 })
    Object.defineProperty(thanh, 'offsetHeight', { configurable: true, value: 83 })
    act(() => { phatResize(thanh, { width: 400, height: 83 }) })
    expect(goc.style.getPropertyValue('--do-thi-thanh-day')).toBe('97px')
    Object.defineProperty(thanh, 'offsetHeight', { configurable: true, value: 40 })
    act(() => { phatResize(thanh, { width: 400, height: 40 }) })
    expect(goc.style.getPropertyValue('--do-thi-thanh-day')).toBe('54px')
  })

  it('stops observing on unmount', () => {
    const { container, unmount } = render(
      <div className="do-thi-khong-gian">
        <Tooltip.Provider delayDuration={0}>
          <ThanhCongCuDoThi tuyChon={TUY_CHON_MAC_DINH} setTuyChon={vi.fn()} coTheCucBo />
        </Tooltip.Provider>
      </div>,
    )
    const goc = container.firstElementChild as HTMLElement
    const thanh = screen.getByRole('toolbar', { name: 'Công cụ đồ thị' })
    Object.defineProperty(thanh, 'offsetHeight', { configurable: true, value: 40 })
    act(() => { phatResize(thanh, { width: 400, height: 40 }) })
    expect(goc.style.getPropertyValue('--do-thi-thanh-day')).toBe('40px')
    unmount()
    expect(() => phatResize(thanh, { width: 1, height: 1 })).toThrow()
  })
})
