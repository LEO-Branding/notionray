import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { DieuKhienPlayer } from '../../../blocknote/blocks/youtube/Player'
import HanhDongVideo from './HanhDongVideo'

const h = vi.hoisted(() => ({ tao: vi.fn() }))
vi.mock('../../../share/publicLinksApi', async (orig) => ({
  ...(await orig<typeof import('../../../share/publicLinksApi')>()),
  createPublicLink: h.tao,
}))

const datAmLuongGoc = vi.fn()
const dieuKhienRef = { current: { datAmLuongGoc } as unknown as DieuKhienPlayer }

function dung(r: Partial<React.ComponentProps<typeof HanhDongVideo>> = {}) {
  const props = {
    pageId: 'p1', tieuDe: 'Bài một', icon: '🎬', slug: null, dieuKhienRef,
    onXoa: vi.fn(), onDaChiaSe: vi.fn(), ...r,
  }
  return { ...render(<HanhDongVideo {...props} />), props }
}

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn(async () => {}) }, configurable: true })
})
afterEach(() => localStorage.clear())

describe('HanhDongVideo', () => {
  it('Xem / Nghe: aria-pressed theo localStorage, bấm ghi lại', async () => {
    localStorage.setItem('youtube.cheDo', 'nghe')
    dung()
    expect(screen.getByRole('button', { name: 'Nghe' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Xem' })).toHaveAttribute('aria-pressed', 'false')
    await userEvent.click(screen.getByRole('button', { name: 'Xem' }))
    expect(localStorage.getItem('youtube.cheDo')).toBe('xem')
    expect(screen.getByRole('button', { name: 'Xem' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('thanh trượt "Âm lượng tiếng gốc" gọi datAmLuongGoc(40)', () => {
    dung()
    fireEvent.change(screen.getByRole('slider', { name: 'Âm lượng tiếng gốc' }), { target: { value: '40' } })
    expect(datAmLuongGoc).toHaveBeenCalledWith(40)
  })

  it('Chia sẻ: createPublicLink rồi chép link, trạng thái "Đã chép link chia sẻ."', async () => {
    h.tao.mockResolvedValue({ slug: 'abc-123', cheDo: 'trang' })
    const { props } = dung()
    await userEvent.click(screen.getByRole('button', { name: 'Chia sẻ' }))
    expect(h.tao).toHaveBeenCalledWith('p1', 'Bài một', '🎬')
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(`${location.origin}/p/abc-123`)
    expect(await screen.findByRole('status')).toHaveTextContent('Đã chép link chia sẻ.')
    expect(props.onDaChiaSe).toHaveBeenCalledWith('abc-123')
  })

  it('Chia sẻ khi đã có link: chép luôn, không tạo mới', async () => {
    dung({ slug: 'cu-1' })
    await userEvent.click(screen.getByRole('button', { name: 'Chia sẻ' }))
    expect(h.tao).not.toHaveBeenCalled()
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(`${location.origin}/p/cu-1`)
  })

  it('tạo link hỏng → alert câu cố định, không lộ message thô', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    h.tao.mockRejectedValue(new Error('Failed to fetch'))
    dung()
    await userEvent.click(screen.getByRole('button', { name: 'Chia sẻ' }))
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Không chia sẻ được video này.')
    expect(alert).not.toHaveTextContent('Failed to fetch')
  })

  it.each([
    ['writeText ném', () => Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn(async () => { throw new DOMException('denied', 'NotAllowedError') }) }, configurable: true })],
    ['không có clipboard', () => Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true })],
  ])('link đã tạo nhưng %s → báo đã tạo kèm URL để chép tay', async (_ten, hong) => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    h.tao.mockResolvedValue({ slug: 'abc-123', cheDo: 'trang' })
    hong()
    const { props } = dung()
    await userEvent.click(screen.getByRole('button', { name: 'Chia sẻ' }))
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Đã tạo link nhưng không chép được:')
    expect(alert).toHaveTextContent(`${location.origin}/p/abc-123`)
    expect(alert).not.toHaveTextContent('denied')
    expect(props.onDaChiaSe).toHaveBeenCalledWith('abc-123')
  })

  it('"⋯": Mở trong notion là link /?page=p1, Xoá video gọi onXoa("p1")', async () => {
    const { props } = dung()
    expect(screen.queryByRole('menuitem')).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Thêm thao tác' }))
    expect(screen.getByRole('menuitem', { name: 'Mở trong NotionRay' })).toHaveAttribute('href', '/?page=p1')
    await userEvent.click(screen.getByRole('menuitem', { name: 'Xoá video' }))
    expect(props.onXoa).toHaveBeenCalledWith('p1')
  })

  it('★ Lưu toggle renders only with onDoiLuu, reflects daLuu and calls back', async () => {
    const { unmount } = dung()
    expect(screen.queryByTestId('dub-luu')).toBeNull()
    unmount()
    const onDoiLuu = vi.fn()
    const { rerender, props } = dung({ daLuu: false, onDoiLuu })
    const nut = screen.getByTestId('dub-luu')
    expect(nut).toHaveTextContent('☆ Lưu')
    expect(nut).toHaveAttribute('aria-pressed', 'false')
    await userEvent.click(nut)
    expect(onDoiLuu).toHaveBeenCalledTimes(1)
    rerender(<HanhDongVideo {...props} daLuu onDoiLuu={onDoiLuu} />)
    expect(screen.getByTestId('dub-luu')).toHaveTextContent('★ Đã lưu')
    expect(screen.getByTestId('dub-luu')).toHaveAttribute('aria-pressed', 'true')
    const t = screen.getByTestId('dub-luu').compareDocumentPosition(screen.getByTestId('dub-chia-se'))
    expect(t & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  describe('Ghim demo', () => {
    const mo = async () => userEvent.click(screen.getByTestId('dub-menu-nut'))

    it('không có ghim → không có mục dub-ghim-demo', async () => {
      dung()
      await mo()
      expect(screen.queryByTestId('dub-ghim-demo')).toBeNull()
    })

    it('nhãn "Ghim demo" khi chưa ghim, "Bỏ ghim demo" khi đã ghim', async () => {
      const { unmount } = dung({ ghim: { daGhim: false, dangGui: false, onDoi: vi.fn() } })
      await mo()
      expect(screen.getByTestId('dub-ghim-demo')).toHaveTextContent('Ghim demo')
      unmount()
      dung({ ghim: { daGhim: true, dangGui: false, onDoi: vi.fn() } })
      await mo()
      expect(screen.getByTestId('dub-ghim-demo')).toHaveTextContent('Bỏ ghim demo')
    })

    it('khoá khi dangGui', async () => {
      dung({ ghim: { daGhim: false, dangGui: true, onDoi: vi.fn() } })
      await mo()
      expect(screen.getByTestId('dub-ghim-demo')).toBeDisabled()
    })

    it('bấm gọi onDoi', async () => {
      const onDoi = vi.fn()
      dung({ ghim: { daGhim: false, dangGui: false, onDoi } })
      await mo()
      await userEvent.click(screen.getByTestId('dub-ghim-demo'))
      expect(onDoi).toHaveBeenCalledTimes(1)
    })
  })
})
