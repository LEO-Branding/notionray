import type { ComponentProps } from 'react'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import * as Tooltip from '@radix-ui/react-tooltip'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import ChuGiaiCum from './ChuGiaiCum'
import type { DongChuGiai } from './cumDoThi'

const DONG: DongChuGiai[] = [
  { khoa: '0', ten: 'Kế hoạch', mau: '#e6c34a', soTrang: 12, index: 0 },
  { khoa: '1', ten: 'Ý tưởng', mau: '#5aa9e6', soTrang: 5, index: 1 },
  { khoa: 'khac', ten: 'Cụm nhỏ khác', mau: '#888', soTrang: 3, index: null },
]

function dung(over: Partial<ComponentProps<typeof ChuGiaiCum>> = {}) {
  const onCoLap = vi.fn()
  const onHienMoCoi = vi.fn()
  const props = {
    dong: DONG, tieuDe: 'Cụm · tự phát hiện', cumCoLap: null, onCoLap, soMoCoi: 4,
    hienMoCoi: false, onHienMoCoi, moSan: true, ...over,
  }
  const ui = (p: typeof props) => <Tooltip.Provider><ChuGiaiCum {...p} /></Tooltip.Provider>
  const r = render(ui(props))
  return { onCoLap, onHienMoCoi, rerenderVoi: (o: Partial<typeof props>) => r.rerender(ui({ ...props, ...o })), ...r }
}

describe('ChuGiaiCum', () => {
  it('hiện tiêu đề, tên và số trang từng dòng', () => {
    dung()
    expect(screen.getByRole('heading', { name: 'Cụm · tự phát hiện' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Kế hoạch/ })).toHaveTextContent('12')
    expect(screen.getByText('Ý tưởng')).toBeInTheDocument()
  })

  it('bấm dòng → cô lập, bấm lại → bỏ', async () => {
    const { onCoLap, rerenderVoi } = dung()
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: /Ý tưởng/ }))
    expect(onCoLap).toHaveBeenLastCalledWith(1)
    rerenderVoi({ cumCoLap: 1 })
    await user.click(screen.getByRole('button', { name: /Ý tưởng/ }))
    expect(onCoLap).toHaveBeenLastCalledWith(null)
  })

  it('dòng "Cụm nhỏ khác" không phải nút', () => {
    dung()
    expect(screen.getByText('Cụm nhỏ khác')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Cụm nhỏ khác/ })).not.toBeInTheDocument()
  })

  it('công tắc mồ côi kèm số lượng', async () => {
    const { onHienMoCoi } = dung()
    const nut = screen.getByRole('button', { name: /Hiện trang mồ côi/ })
    expect(nut).toHaveTextContent('4')
    await userEvent.setup().click(nut)
    expect(onHienMoCoi).toHaveBeenCalledWith(true)
  })

  it('tiêu đề cụm chứa HTML hiện nguyên văn', () => {
    const xau = '<img src=x onerror=alert(1)>'
    const { container } = dung({ dong: [{ khoa: '0', ten: xau, mau: '#fff', soTrang: 1, index: 0 }] })
    expect(screen.getByText(xau)).toBeInTheDocument()
    expect(container.querySelector('img')).toBeNull()
  })

  it('aria-pressed của dòng cụm theo cumCoLap', () => {
    dung({ cumCoLap: 1 })
    expect(screen.getByRole('button', { name: /Ý tưởng/ })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: /Kế hoạch/ })).toHaveAttribute('aria-pressed', 'false')
  })

  it('công tắc mồ côi: aria-pressed theo hienMoCoi, bấm khi đang bật thì tắt', async () => {
    const { onHienMoCoi } = dung({ hienMoCoi: true })
    const nut = screen.getByRole('button', { name: /Hiện trang mồ côi/ })
    expect(nut).toHaveAttribute('aria-pressed', 'true')
    await userEvent.setup().click(nut)
    expect(onHienMoCoi).toHaveBeenCalledWith(false)
  })

  it('thu gọn / mở lại; moSan=false khởi đầu đóng', async () => {
    dung({ moSan: false })
    expect(screen.queryByText('Kế hoạch')).not.toBeInTheDocument()
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Mở chú giải' }))
    expect(screen.getByText('Kế hoạch')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Thu gọn chú giải' }))
    expect(screen.queryByText('Kế hoạch')).not.toBeInTheDocument()
  })

  it('rộng → hẹp khi đang mở: thu lại; mở lại bằng tay vẫn được', async () => {
    let hep = false
    const nghe = new Set<() => void>()
    const matchMediaGoc = window.matchMedia
    onTestFinished(() => { window.matchMedia = matchMediaGoc })
    window.matchMedia = ((q: string) => ({
      get matches() { return hep && q === '(max-width: 639px)' },
      media: q,
      addEventListener: (_: string, f: () => void) => { nghe.add(f) },
      removeEventListener: (_: string, f: () => void) => { nghe.delete(f) },
      addListener() {}, removeListener() {}, dispatchEvent: () => false, onchange: null,
    })) as unknown as typeof window.matchMedia
    dung({ moSan: true })
    act(() => {
      hep = true
      for (const f of nghe) f()
    })
    const nut = screen.getByRole('button', { name: 'Mở chú giải' })
    expect(nut).toHaveAttribute('aria-expanded', 'false')
    await userEvent.setup().click(nut)
    expect(screen.getByRole('button', { name: 'Thu gọn chú giải' })).toHaveAttribute('aria-expanded', 'true')
  })
})
