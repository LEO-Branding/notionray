import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import * as Tooltip from '@radix-ui/react-tooltip'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { NodeDoThi } from './duLieuDoThi'
import TimTrangDoThi from './TimTrangDoThi'

const nut = (id: string, ten: string): NodeDoThi => ({ id, ten, nhomIndex: null, bac: 0, bacVao: 0, bacRa: 0, moCoi: false })

function dung(nodes: NodeDoThi[]) {
  const onChon = vi.fn()
  const datMo = vi.fn()
  const datDong = vi.fn()
  const r = render(
    <Tooltip.Provider>
      <input data-testid="khac" />
      <TimTrangDoThi nodes={nodes} onChon={onChon} datMo={datMo} datDong={datDong} />
    </Tooltip.Provider>,
  )
  return { onChon, datMo, datDong, ...r }
}
const o = () => screen.getByRole('combobox', { name: 'Tìm trang' })

describe('TimTrangDoThi', () => {
  it('"ke hoach" khớp "Kế hoạch" và "Kế" cũng khớp', async () => {
    dung([nut('a', 'Kế hoạch'), nut('b', 'Khác')])
    const user = userEvent.setup()
    await user.type(o(), 'ke hoach')
    expect(screen.getAllByRole('option').map((x) => x.textContent)).toEqual(['Kế hoạch'])
    await user.clear(o())
    await user.type(o(), 'Kế')
    expect(screen.getAllByRole('option')).toHaveLength(1)
  })

  it('tối đa 8 kết quả', async () => {
    dung(Array.from({ length: 12 }, (_, i) => nut(`n${i}`, `Trang ${i}`)))
    await userEvent.setup().type(o(), 'trang')
    expect(screen.getAllByRole('option')).toHaveLength(8)
    expect(o()).toHaveAttribute('aria-expanded', 'true')
  })

  it('↓ Enter chọn kết quả thứ hai', async () => {
    const { onChon } = dung([nut('a', 'Trang a'), nut('b', 'Trang b'), nut('c', 'Trang c')])
    await userEvent.setup().type(o(), 'trang{ArrowDown}{Enter}')
    expect(onChon).toHaveBeenCalledWith('b')
  })

  it('↑ ở đầu danh sách quay vòng xuống cuối', async () => {
    const { onChon } = dung([nut('a', 'Trang a'), nut('b', 'Trang b'), nut('c', 'Trang c')])
    await userEvent.setup().type(o(), 'trang{ArrowUp}{Enter}')
    expect(onChon).toHaveBeenCalledWith('c')
  })

  it('Esc đóng danh sách và báo datMo(false)', async () => {
    const { datMo } = dung([nut('a', 'Trang a')])
    const user = userEvent.setup()
    await user.type(o(), 'trang')
    expect(datMo).toHaveBeenLastCalledWith(true)
    await user.keyboard('{Escape}')
    expect(datMo).toHaveBeenLastCalledWith(false)
    expect(screen.queryByRole('option')).not.toBeInTheDocument()
    expect(o()).toHaveAttribute('aria-expanded', 'false')
  })

  it('"/" khi đang gõ ở ô khác: ô đó nhận "/", tìm trang không bị focus', async () => {
    dung([nut('a', 'Trang a')])
    const khac = screen.getByTestId('khac')
    const user = userEvent.setup()
    await user.click(khac)
    await user.keyboard('/')
    expect(khac).toHaveValue('/')
    expect(o()).not.toHaveFocus()
  })

  it('"/" trên body → focus ô tìm', () => {
    dung([nut('a', 'Trang a')])
    act(() => { fireEvent.keyDown(document.body, { key: '/' }) })
    expect(o()).toHaveFocus()
  })

  it('tiêu đề chứa HTML hiện nguyên văn', async () => {
    const xau = '<img src=x onerror=alert(1)>'
    const { container } = dung([nut('a', xau)])
    await userEvent.setup().type(o(), 'img')
    expect(screen.getByRole('option')).toHaveTextContent(xau)
    expect(container.querySelector('img')).toBeNull()
  })

  it('không khớp trang nào → dòng "Không tìm thấy trang nào", Esc đóng', async () => {
    const { datMo } = dung([nut('a', 'Trang a')])
    const user = userEvent.setup()
    await user.type(o(), 'zzz')
    expect(screen.getByRole('status')).toHaveTextContent('Không tìm thấy trang nào')
    expect(screen.queryAllByRole('option')).toHaveLength(0)
    expect(datMo).toHaveBeenLastCalledWith(true)
    await user.keyboard('{Escape}')
    expect(screen.getByRole('status')).toHaveTextContent('')
    expect(datMo).toHaveBeenLastCalledWith(false)
  })

  it('Enter khi bộ gõ tiếng Việt đang ghép chữ → không chọn', async () => {
    const { onChon } = dung([nut('a', 'Trang a')])
    await userEvent.setup().type(o(), 'trang')
    fireEvent.keyDown(o(), { key: 'Enter', isComposing: true })
    expect(onChon).not.toHaveBeenCalled()
    expect(screen.getAllByRole('option')).toHaveLength(1)
    fireEvent.keyDown(o(), { key: 'Enter' })
    expect(onChon).toHaveBeenCalledWith('a')
  })

  it('Enter sau Esc (danh sách đã đóng) không chọn', async () => {
    const { onChon } = dung([nut('a', 'Trang a')])
    await userEvent.setup().type(o(), 'trang{Escape}{Enter}')
    expect(onChon).not.toHaveBeenCalled()
  })

  it('mất focus đóng danh sách kết quả, focus lại mở lại', async () => {
    dung([nut('a', 'Trang a')])
    const user = userEvent.setup()
    await user.type(o(), 'trang')
    expect(screen.getAllByRole('option')).toHaveLength(1)
    await user.click(screen.getByTestId('khac'))
    expect(screen.queryByRole('option')).not.toBeInTheDocument()
    expect(o()).toHaveAttribute('aria-expanded', 'false')
    await user.click(o())
    expect(screen.getAllByRole('option')).toHaveLength(1)
  })

  it('bấm kết quả → onChon', async () => {
    const { onChon } = dung([nut('a', 'Trang a')])
    const user = userEvent.setup()
    await user.type(o(), 'trang')
    await user.click(screen.getByRole('option'))
    expect(onChon).toHaveBeenCalledWith('a')
  })
})

describe('TimTrangDoThi — màn hình nhỏ', () => {
  const goc = window.matchMedia
  afterEach(() => { window.matchMedia = goc })
  const datManHinhNho = () => {
    window.matchMedia = ((q: string) => ({
      matches: q === '(max-width: 639px)', media: q, addEventListener() {}, removeEventListener() {},
      addListener() {}, removeListener() {}, dispatchEvent: () => false, onchange: null,
    })) as unknown as typeof window.matchMedia
  }

  it('khởi đầu là nút biểu tượng; bấm mở ô và focus', async () => {
    datManHinhNho()
    dung([nut('a', 'Trang a')])
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
    await userEvent.setup().click(screen.getByRole('button', { name: 'Tìm trang' }))
    expect(o()).toHaveFocus()
  })

  it('mất focus khi ô trống → thu lại thành biểu tượng', async () => {
    datManHinhNho()
    dung([nut('a', 'Trang a')])
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Tìm trang' }))
    await user.click(screen.getByTestId('khac'))
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tìm trang' })).toBeInTheDocument()
  })

  it('mất focus khi còn chữ → vẫn thu lại (ô mở che thanh công cụ)', async () => {
    datManHinhNho()
    dung([nut('a', 'Trang a')])
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Tìm trang' }))
    await user.type(o(), 'tr')
    await user.click(screen.getByTestId('khac'))
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
  })

  it('Esc → thu lại, focus về nút biểu tượng', async () => {
    datManHinhNho()
    dung([nut('a', 'Trang a')])
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Tìm trang' }))
    await user.type(o(), 'zz')
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tìm trang' })).toHaveFocus()
  })

  it('ô đang mở báo datMo(true) kể cả chưa có kết quả, để Esc thu ô chứ không đóng dialog', async () => {
    datManHinhNho()
    const { datMo } = dung([nut('a', 'Trang a')])
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Tìm trang' }))
    expect(datMo).toHaveBeenLastCalledWith(true)
    await user.keyboard('{Escape}')
    expect(datMo).toHaveBeenLastCalledWith(false)
  })

  it('đổi cỡ màn hình rộng → hẹp khi ô đang mở: thu lại, không báo datMo(true) treo', async () => {
    // A phone rotation or window resize used to leave "open" reported with nothing to
    // close, so every Esc was swallowed.
    let hep = false
    const nghe = new Set<() => void>()
    window.matchMedia = ((q: string) => ({
      get matches() { return hep && q === '(max-width: 639px)' },
      media: q,
      addEventListener: (_: string, f: () => void) => { nghe.add(f) },
      removeEventListener: (_: string, f: () => void) => { nghe.delete(f) },
      addListener() {}, removeListener() {}, dispatchEvent: () => false, onchange: null,
    })) as unknown as typeof window.matchMedia
    const { datMo } = dung([nut('a', 'Trang a')])
    expect(o()).toBeInTheDocument()
    act(() => {
      hep = true
      for (const f of nghe) f()
    })
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tìm trang' })).toBeInTheDocument()
    expect(datMo).not.toHaveBeenCalledWith(true)
    act(() => {
      hep = false
      for (const f of nghe) f()
    })
    expect(o()).toBeInTheDocument()
  })

  it('qua mốc điện thoại khi danh sách đang mở: danh sách đóng, datMo(false)', async () => {
    let hep = false
    const nghe = new Set<() => void>()
    window.matchMedia = ((q: string) => ({
      get matches() { return hep && q === '(max-width: 639px)' },
      media: q,
      addEventListener: (_: string, f: () => void) => { nghe.add(f) },
      removeEventListener: (_: string, f: () => void) => { nghe.delete(f) },
      addListener() {}, removeListener() {}, dispatchEvent: () => false, onchange: null,
    })) as unknown as typeof window.matchMedia
    const { datMo } = dung([nut('a', 'Trang a')])
    await userEvent.setup().type(o(), 'trang')
    expect(datMo).toHaveBeenLastCalledWith(true)
    act(() => {
      hep = true
      for (const f of nghe) f()
    })
    expect(datMo).toHaveBeenLastCalledWith(false)
    act(() => {
      hep = false
      for (const f of nghe) f()
    })
    expect(o()).toHaveAttribute('aria-expanded', 'false')
  })

  it('chọn kết quả → thu lại thành biểu tượng', async () => {
    datManHinhNho()
    const { onChon } = dung([nut('a', 'Trang a')])
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Tìm trang' }))
    await user.type(o(), 'trang{Enter}')
    expect(onChon).toHaveBeenCalledWith('a')
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
  })
})
