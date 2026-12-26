import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import Player, { type PlayerProps } from './Player'
import type { Dubtrack } from './youtubeModel'
import { dong } from './phatNen'
import { ghiCheDo } from './tuyChonNoi'
import { onDoanDangPhat } from './youtubeBus'
import { caiIntersectionObserverGia, goIntersectionObserverGia } from '../../../test/intersectionObserverGia'
import { AudioContextGia, PlayerGia, fetchGia, ytGia } from '../../../test/youtubePlayerGia'

const VIDEO_ID = 'dQw4w9WgXcQ'

// Hoisted like in Player.test.tsx: `vi.mock` is lifted above the imports.
const mo = vi.hoisted(() => ({ napYtApi: vi.fn() }))
vi.mock('./ytIframeApi', () => ({ napYtApi: mo.napYtApi }))

const DUBTRACK: Dubtrack = {
  videoId: VIDEO_ID,
  giong: 'alloy',
  taoLuc: '2026-09-19T00:00:00.000Z',
  files: [{ id: 'a', url: '/api/files/a', ms: 4_000 }],
  segments: [{ i: 0, file: 0, offset: 0, dur: 2_000, playStart: 1_000, playDur: 2_000, batDauMs: 1_000 }],
}

async function dung(props: Partial<PlayerProps> = {}) {
  const r = render(<Player videoId={VIDEO_ID} dubtrack={DUBTRACK} {...props} />)
  // `napYtApi` resolves in a microtask, so the player exists only after this flush.
  await act(async () => {})
  return r
}

const khung = () => document.body.querySelector<HTMLElement>('.youtube-player')

describe('Player Xem | Nghe', () => {
  beforeEach(() => {
    PlayerGia.moiNhat = null
    PlayerGia.daDung = []
    PlayerGia.tuDongSanSang = true
    AudioContextGia.moiNhat = null
    mo.napYtApi.mockReset()
    mo.napYtApi.mockResolvedValue(ytGia())
    fetchGia.mockClear()
    vi.stubGlobal('fetch', fetchGia)
    vi.stubGlobal('AudioContext', AudioContextGia)
    caiIntersectionObserverGia()
    localStorage.clear()
    ghiCheDo('xem')
  })

  afterEach(() => {
    dong()
    localStorage.clear()
    ghiCheDo('xem')
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    goIntersectionObserverGia()
  })

  it('nut xem nghe canh nghe long tieng', async () => {
    await dung()
    const nhom = screen.getByTestId('youtube-che-do')
    expect(nhom.parentElement?.classList.contains('youtube-am')).toBe(true)
    expect(nhom.previousElementSibling).toBe(screen.getByTestId('youtube-nghe-long-tieng').closest('label'))
    expect(nhom.getAttribute('role')).toBe('group')
    expect(nhom.getAttribute('aria-label')).toBe('Chế độ xem')
    expect(screen.getByTestId('youtube-che-do-xem').getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByTestId('youtube-che-do-nghe').getAttribute('aria-pressed')).toBe('false')
  })

  it('bam nghe: ghi khoa, khung 200, hien bang nghe', async () => {
    await dung()
    fireEvent.click(screen.getByTestId('youtube-che-do-nghe'))
    expect(localStorage.getItem('youtube.cheDo')).toBe('nghe')
    expect(khung()?.dataset.cheDo).toBe('nghe')
    expect(screen.getByTestId('youtube-hop').style.width).toBe('200px')
    expect(screen.getByTestId('youtube-bang-nghe')).toBeTruthy()

    fireEvent.click(screen.getByTestId('youtube-che-do-xem'))
    expect(screen.queryByTestId('youtube-bang-nghe')).toBeNull()
    expect(khung()?.dataset.cheDo).toBe('xem')
  })

  it('doi che do khong dung lai player', async () => {
    await dung()
    const p = PlayerGia.moiNhat as PlayerGia
    const cha = screen.getByTestId('youtube-player-host').parentElement
    fireEvent.click(screen.getByTestId('youtube-che-do-nghe'))
    fireEvent.click(screen.getByTestId('youtube-che-do-xem'))
    expect(PlayerGia.moiNhat).toBe(p)
    expect(p.destroy).not.toHaveBeenCalled()
    expect(screen.getByTestId('youtube-player-host').parentElement).toBe(cha)
  })

  it('khoa nghe da luu thi mo la nghe', async () => {
    ghiCheDo('nghe')
    await dung()
    expect(khung()?.dataset.cheDo).toBe('nghe')
    expect(screen.getByTestId('youtube-bang-nghe')).toBeTruthy()
    expect(screen.getByTestId('youtube-hop').style.width).toBe('200px')
  })

  it('ban xem lich su va khong co dubtrack thi luon xem', async () => {
    ghiCheDo('nghe')
    for (const props of [{ laBanXem: true }, { dubtrack: null }] as Partial<PlayerProps>[]) {
      const { unmount } = await dung(props)
      expect(screen.queryByTestId('youtube-che-do')).toBeNull()
      expect(screen.queryByTestId('youtube-bang-nghe')).toBeNull()
      expect(khung()?.dataset.cheDo).toBe('xem')
      expect(screen.getByTestId('youtube-hop').hasAttribute('data-nghe')).toBe(false)
      unmount()
    }
  })

  it('hai player cung doi theo', async () => {
    const r = render(
      <>
        <Player videoId={VIDEO_ID} dubtrack={DUBTRACK} />
        <Player videoId={VIDEO_ID} dubtrack={DUBTRACK} />
      </>,
    )
    await act(async () => {})
    fireEvent.click(screen.getAllByTestId('youtube-che-do-nghe')[0])
    const ds = r.container.querySelectorAll<HTMLElement>('.youtube-player')
    expect(ds).toHaveLength(2)
    ds.forEach((d) => expect(d.dataset.cheDo).toBe('nghe'))
  })

  describe('the listen panel line', () => {
    const DOAN = [
      { batDauMs: 0, ketThucMs: 1_000, goc: 'zero', viet: 'không' },
      { batDauMs: 1_000, ketThucMs: 3_000, goc: 'one', viet: 'một' },
    ]
    const DOAN_KHAC = DOAN.map((d) => ({ ...d, viet: `${d.viet} khác` }))
    const nhip = (ms: number) => act(async () => void vi.advanceTimersByTime(ms))
    const batLongTieng = async (thu = 0) => {
      await act(async () => void fireEvent.click(screen.getAllByTestId('youtube-nghe-long-tieng')[thu]))
      await act(async () => {})
    }
    const viet = () => screen.getAllByTestId('youtube-nghe-viet').map((e) => e.textContent)

    beforeEach(() => void vi.useFakeTimers())
    afterEach(() => void vi.useRealTimers())

    it('a player that is not playing ignores the lines of another player on the page', async () => {
      ghiCheDo('nghe')
      render(
        <>
          <Player videoId={VIDEO_ID} dubtrack={DUBTRACK} doan={DOAN} />
          <Player videoId={VIDEO_ID} dubtrack={DUBTRACK} doan={DOAN_KHAC} />
        </>,
      )
      await act(async () => {})
      await batLongTieng(0)
      PlayerGia.daDung[0].giay = 1.5
      await nhip(50)
      expect(viet()).toEqual(['một', ''])
    })

    it('switching to Listen in the middle of a line shows that line at once', async () => {
      await dung({ doan: DOAN })
      await batLongTieng()
      ;(PlayerGia.moiNhat as PlayerGia).giay = 1.5
      await nhip(50)
      fireEvent.click(screen.getByTestId('youtube-che-do-nghe'))
      expect(viet()).toEqual(['một'])
    })

    it('a row deleted above the current line keeps the line on screen', async () => {
      ghiCheDo('nghe')
      const { rerender } = await dung({ doan: DOAN })
      await batLongTieng()
      ;(PlayerGia.moiNhat as PlayerGia).giay = 1.5
      await nhip(50)
      expect(viet()).toEqual(['một'])
      const nhanHang = vi.fn()
      const bo = onDoanDangPhat(nhanHang)
      rerender(<Player videoId={VIDEO_ID} dubtrack={DUBTRACK} doan={[DOAN[1]]} />)
      bo()
      expect(viet()).toEqual(['một'])
      // The table highlight follows the same move.
      expect(nhanHang.mock.calls).toEqual([[0]])
    })

    it('an edit that does not move the current row reports nothing on the shared bus', async () => {
      const { rerender } = await dung({ doan: DOAN })
      await batLongTieng()
      ;(PlayerGia.moiNhat as PlayerGia).giay = 1.5
      await nhip(50)
      const nhanHang = vi.fn()
      const bo = onDoanDangPhat(nhanHang)
      // The editor hands down a new array on every keystroke anywhere on the page.
      rerender(<Player videoId={VIDEO_ID} dubtrack={DUBTRACK} doan={[...DOAN]} />)
      bo()
      expect(nhanHang).not.toHaveBeenCalled()
    })
  })

  it('ten giong tu cacBan', async () => {
    ghiCheDo('nghe')
    const { unmount } = await dung({ cacBan: [{ ten: 'Mai Anh', dubtrack: DUBTRACK }] })
    expect(screen.getByTestId('youtube-nghe-giong').textContent).toContain('Mai Anh')
    unmount()
    await dung()
    expect(screen.getByTestId('youtube-nghe-giong').textContent).toContain('alloy')
  })

  it('ten giong ngoai cacBan khong hien id noi bo', async () => {
    ghiCheDo('nghe')
    // A voice the app no longer lists (stored on an old page) is labelled as legacy, never by its raw id.
    const { unmount } = await dung({ dubtrack: { ...DUBTRACK, giong: 'BV421_vivn_streaming' } })
    const cu = screen.getByTestId('youtube-nghe-giong').textContent ?? ''
    expect(cu).toContain('Giọng cũ')
    expect(cu).not.toContain('BV421')
    unmount()
    await dung({ dubtrack: { ...DUBTRACK, giong: 'local:thu-ha' } })
    const nhan = screen.getByTestId('youtube-nghe-giong').textContent ?? ''
    expect(nhan).toContain('thu-ha')
    expect(nhan).not.toContain('local:')
  })
})
