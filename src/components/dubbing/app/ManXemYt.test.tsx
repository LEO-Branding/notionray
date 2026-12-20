// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import ManXemYt from './ManXemYt'

const h = vi.hoisted(() => ({ props: null as null | Record<string, unknown> }))
vi.mock('../../../blocknote/blocks/youtube/Player', () => ({
  default: function PlayerGia(props: Record<string, unknown>) {
    h.props = props
    return <div data-testid="player-gia" />
  },
}))

afterEach(cleanup)

function dung(r: Partial<Parameters<typeof ManXemYt>[0]> = {}) {
  const p = {
    videoId: 'aaaaaaaaaaa',
    tieuDe: 'Bài A' as string | null,
    daLuu: false,
    dangGui: false,
    khoaLongTieng: false,
    loi: null as string | null,
    onDoiLuu: vi.fn(),
    onLongTieng: vi.fn(),
    ...r,
  }
  const out = render(<ManXemYt {...p} />)
  return { p, ...out }
}

describe('ManXemYt', () => {
  it('dựng Player với videoId, dubtrack null, không phụ đề / editor', async () => {
    const { container } = dung()
    expect(screen.getByTestId('dub-xem-yt')).toBeTruthy()
    expect(await screen.findByTestId('player-gia')).toBeTruthy()
    expect(h.props?.videoId).toBe('aaaaaaaaaaa')
    expect(h.props?.dubtrack).toBeNull()
    expect(container.querySelector('.youtube-block')).toBeTruthy()
    expect(container.querySelector('.bn-editor')).toBeNull()
    expect(container.querySelector('.dub-phu-de')).toBeNull()
  })

  it('tiêu đề: tieuDe hoặc Video <id>', () => {
    dung({ tieuDe: null })
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Video aaaaaaaaaaa')
  })

  it('nút ★ phản ánh daLuu và gọi onDoiLuu', () => {
    const a = dung()
    const nut = screen.getByTestId('dub-luu')
    expect(nut.textContent).toBe('☆ Lưu')
    expect(nut.getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(nut)
    expect(a.p.onDoiLuu).toHaveBeenCalledTimes(1)
    cleanup()
    dung({ daLuu: true })
    expect(screen.getByTestId('dub-luu').textContent).toBe('★ Đã lưu')
    expect(screen.getByTestId('dub-luu').getAttribute('aria-pressed')).toBe('true')
  })

  it('Lồng tiếng gọi onLongTieng, khoá khi dangGui hoặc khoaLongTieng', () => {
    const a = dung()
    const nut = screen.getByTestId('dub-yt-long-tieng') as HTMLButtonElement
    expect(nut.textContent).toBe('Lồng tiếng')
    fireEvent.click(nut)
    expect(a.p.onLongTieng).toHaveBeenCalledTimes(1)
    cleanup()
    dung({ dangGui: true })
    expect((screen.getByTestId('dub-yt-long-tieng') as HTMLButtonElement).disabled).toBe(true)
    cleanup()
    dung({ khoaLongTieng: true })
    expect((screen.getByTestId('dub-yt-long-tieng') as HTMLButtonElement).disabled).toBe(true)
  })

  it('loi hiện role=alert', () => {
    dung({ loi: 'Link YouTube không hợp lệ' })
    expect(screen.getByRole('alert').textContent).toBe('Link YouTube không hợp lệ')
  })
})
