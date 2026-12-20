import { useEffect } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { baoDoanDangPhat } from '../../../blocknote/blocks/youtube/youtubeBus'
import type { ChiTietDemo } from './demoApi'
import ManXemDemo from './ManXemDemo'

const h = vi.hoisted(() => ({
  chiTiet: vi.fn(),
  dieuKhien: { layThoiGianMs: vi.fn(), tamDung: vi.fn(), tua: vi.fn(), phat: vi.fn(), datAmLuongGoc: vi.fn(), chonBan: vi.fn() },
  props: null as null | Record<string, unknown>,
}))
vi.mock('./demoApi', () => ({ layChiTietDemo: h.chiTiet }))
vi.mock('../../../blocknote/blocks/youtube/Player', () => ({
  default: function PlayerGia(props: Record<string, unknown> & { dieuKhienRef: { current: unknown } }) {
    h.props = props
    useEffect(() => {
      const ref = props.dieuKhienRef
      ref.current = h.dieuKhien
      return () => {
        ref.current = null
      }
    })
    return <div data-testid="player-gia" />
  },
}))

const manifest = (giong: string) =>
  JSON.stringify({ videoId: 'abcdefghijk', giong, taoLuc: '2026-10-30T00:00:00.000Z', files: [], segments: [] })
const chiTiet = (r: Partial<ChiTietDemo> = {}): ChiTietDemo => ({
  videoId: 'abcdefghijk',
  tieuDe: 'Bài demo',
  doan: [{ batDauMs: 0, ketThucMs: 1000, goc: 'Hello', viet: 'Xin chào' }],
  dubtracks: [manifest('alloy'), manifest('local:minh')],
  giongLocal: [{ id: 'local:minh', ten: 'Minh' }],
  ...r,
})
const ok = (r: Partial<ChiTietDemo> = {}) => h.chiTiet.mockResolvedValue({ ok: true, du: chiTiet(r) })

beforeEach(() => {
  h.chiTiet.mockReset()
  Object.values(h.dieuKhien).forEach((f) => f.mockReset())
  h.props = null
  localStorage.clear()
})
afterEach(() => localStorage.clear())

describe('ManXemDemo', () => {
  it('renders Player, subtitle line, title and voice chips named from the response', async () => {
    ok()
    render(<ManXemDemo id="d1" onVeDanhSach={() => {}} />)
    expect(await screen.findByTestId('dub-xem-demo')).toBeInTheDocument()
    expect(h.chiTiet).toHaveBeenCalledWith('d1')
    expect(h.chiTiet).toHaveBeenCalledTimes(1)
    await screen.findByTestId('player-gia')
    expect(h.props?.videoId).toBe('abcdefghijk')
    expect((h.props?.cacBan as { dubtrack: { giong: string } }[]).map((b) => b.dubtrack.giong)).toEqual(['alloy', 'local:minh'])
    expect(screen.getByTestId('dub-xem-tieu-de')).toHaveTextContent('Bài demo')
    expect(screen.getByTestId('dub-phu-de')).toBeInTheDocument()
    act(() => baoDoanDangPhat(0))
    expect(screen.getByTestId('dub-phu-de-viet')).toHaveTextContent('Xin chào')
    expect(screen.getAllByTestId('dub-chip').map((c) => c.textContent)).toEqual(['alloy', 'Minh'])
  })

  it('Listen mode: the Player listen panel is the only subtitle, the video box drops 16:9', async () => {
    localStorage.setItem('youtube.cheDo', 'nghe')
    ok()
    render(<ManXemDemo id="d1" onVeDanhSach={() => {}} />)
    await screen.findByTestId('player-gia')
    expect(screen.queryByTestId('dub-phu-de')).toBeNull()
    expect(screen.getByTestId('dub-xem-video')).toHaveAttribute('data-nghe', 'true')
  })

  it('read-only: no add-voice chip, no share/delete/menu, no editor', async () => {
    ok()
    const { container } = render(<ManXemDemo id="d1" onVeDanhSach={() => {}} />)
    await screen.findByTestId('dub-xem-demo')
    expect(screen.queryByTestId('dub-chip-them')).toBeNull()
    expect(screen.queryByText('⋯')).toBeNull()
    expect(screen.queryByRole('button', { name: /chia sẻ|xoá|xóa/i })).toBeNull()
    expect(container.querySelector('.bn-editor')).toBeNull()
  })

  it('null subtitles: no subtitle line', async () => {
    ok({ doan: null })
    render(<ManXemDemo id="d1" onVeDanhSach={() => {}} />)
    await screen.findByTestId('player-gia')
    expect(screen.queryByTestId('dub-phu-de')).toBeNull()
    expect(h.props?.doan).toBeUndefined()
  })

  it('a voice chip click calls chonBan on the player handle and remembers the pick', async () => {
    ok()
    render(<ManXemDemo id="d1" onVeDanhSach={() => {}} />)
    await screen.findByTestId('player-gia')
    await userEvent.click(screen.getAllByTestId('dub-chip')[0])
    expect(h.dieuKhien.chonBan).toHaveBeenCalledWith('alloy')
    expect(localStorage.getItem('dub-giong-demo:d1')).toBe('alloy')
    await userEvent.click(screen.getByTestId('dub-chip-goc'))
    expect(h.dieuKhien.chonBan).toHaveBeenLastCalledWith(null)
  })

  it('starts on the voice remembered for this demo id', async () => {
    localStorage.setItem('dub-giong-demo:d1', 'alloy')
    ok()
    render(<ManXemDemo id="d1" onVeDanhSach={() => {}} />)
    await screen.findByTestId('player-gia')
    expect((h.props?.dubtrack as { giong: string }).giong).toBe('alloy')
  })

  it('khong_con: message and "Về danh sách"', async () => {
    h.chiTiet.mockResolvedValue({ ok: false, ma: 'khong_con' })
    const onVe = vi.fn()
    render(<ManXemDemo id="d1" onVeDanhSach={onVe} />)
    expect(await screen.findByTestId('dub-demo-loi')).toHaveTextContent('Video demo không còn.')
    await userEvent.click(screen.getByRole('button', { name: 'Về danh sách' }))
    expect(onVe).toHaveBeenCalledTimes(1)
  })

  it('loi: generic message', async () => {
    h.chiTiet.mockResolvedValue({ ok: false, ma: 'loi' })
    render(<ManXemDemo id="d1" onVeDanhSach={() => {}} />)
    expect(await screen.findByTestId('dub-demo-loi')).toHaveTextContent('Không mở được video này.')
  })

  it('empty title falls back to "Video demo"', async () => {
    ok({ tieuDe: '' })
    render(<ManXemDemo id="d1" onVeDanhSach={() => {}} />)
    await waitFor(() => expect(screen.getByTestId('dub-xem-tieu-de')).toHaveTextContent('Video demo'))
  })
})
