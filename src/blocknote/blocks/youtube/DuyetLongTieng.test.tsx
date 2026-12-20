import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import DuyetLongTieng, { THOI_HAN_SAN_SANG_MS, THOI_HAN_TUA_MS, type DuyetLongTiengProps } from './DuyetLongTieng'
import type { DoanPhuDe } from './timDuLieu'
import { KHOA_AM_LUONG_GOC } from './tuyChonNoi'
import type { Dubtrack, DubtrackFile } from './youtubeModel'
import type { YtApi, YtPlayerOptions } from './ytIframeApi'

const mo = vi.hoisted(() => ({ napYtApi: vi.fn(), taoNguonAmThe: vi.fn() }))
vi.mock('./ytIframeApi', () => ({ napYtApi: mo.napYtApi }))
vi.mock('./nguonAmThe', () => ({ taoNguonAmThe: mo.taoNguonAmThe }))

const VIDEO_ID = 'dQw4w9WgXcQ'
const TT = { ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3 } as const

/**
 * Row 1 is pushed back 800 ms (its clip runs 2800–4300), row 2 is sped up
 * ×1.5. At 4100 ms the table row is "Bye" while the clip heard is still row 1.
 */
const DOAN: DoanPhuDe[] = [
  { batDauMs: 0, ketThucMs: 2_000, goc: 'Hello', viet: 'Xin chào' },
  { batDauMs: 2_000, ketThucMs: 4_000, goc: 'World', viet: 'Thế giới' },
  { batDauMs: 4_000, ketThucMs: 6_000, goc: 'Bye', viet: 'Tạm biệt' },
]

const DUBTRACK: Dubtrack = {
  videoId: VIDEO_ID,
  giong: 'alloy',
  taoLuc: '2026-10-09T00:00:00.000Z',
  files: [{ id: 'a', url: '/api/files/a', ms: 6_000 }],
  segments: [
    { i: 0, file: 0, offset: 0, dur: 2_000, playStart: 0, playDur: 2_000, batDauMs: 0, heSo: 1 },
    { i: 1, file: 0, offset: 2_000, dur: 1_500, playStart: 2_800, playDur: 1_500, batDauMs: 2_000, heSo: 1 },
    { i: 2, file: 0, offset: 3_500, dur: 1_500, playStart: 4_300, playDur: 1_500, batDauMs: 4_000, heSo: 1.5 },
  ],
}

/** Row 1's clip is 1.2 s long for a 1 s row: the worker asks for the video at 0.88 while it plays. */
const DUBTRACK_CHAM: Dubtrack = {
  ...DUBTRACK,
  taoLuc: '2026-10-11T00:00:00.000Z',
  files: [{ id: 'c', url: '/api/files/c', ms: 3_200 }],
  segments: [
    { i: 0, file: 0, offset: 0, dur: 2_000, playStart: 0, playDur: 2_000, batDauMs: 0, heSo: 1 },
    { i: 1, file: 0, offset: 2_000, dur: 1_200, playStart: 2_000, playDur: 1_364, batDauMs: 2_000, heSo: 1, tocDoVideo: 0.88 },
  ],
}

/** Volume after the 250 ms original-track fade has run out. */
async function sauFade() {
  await act(async () => {
    vi.advanceTimersByTime(250)
  })
}

/** New dub for the same video: other `taoLuc`, other file ids, no warnings left. */
const DUBTRACK_MOI: Dubtrack = {
  ...DUBTRACK,
  taoLuc: '2026-10-10T00:00:00.000Z',
  files: [{ id: 'b', url: '/api/files/b', ms: 6_000 }],
  segments: [
    { i: 0, file: 0, offset: 0, dur: 2_000, playStart: 0, playDur: 2_000, batDauMs: 0, heSo: 1 },
    { i: 1, file: 0, offset: 2_000, dur: 2_000, playStart: 2_000, playDur: 2_000, batDauMs: 2_000, heSo: 1 },
    { i: 2, file: 0, offset: 4_000, dur: 2_000, playStart: 4_000, playDur: 2_000, batDauMs: 4_000, heSo: 1 },
  ],
}

class PlayerGia {
  static moiNhat: PlayerGia | null = null
  static daDung: PlayerGia[] = []
  static tuDongSanSang = true
  el: HTMLElement
  opts: YtPlayerOptions
  giay = 0
  trangThai: number = TT.PLAYING
  seekTo = vi.fn()
  setVolume = vi.fn()
  destroy = vi.fn()
  playVideo = vi.fn()
  pauseVideo = vi.fn()
  tocDo = 1
  setPlaybackRate = vi.fn((r: number) => {
    this.tocDo = r
  })
  getPlaybackRate = vi.fn(() => this.tocDo)
  getDuration = vi.fn(() => 6)
  getCurrentTime = vi.fn(() => this.giay)
  getPlayerState = vi.fn(() => this.trangThai)

  constructor(el: HTMLElement, opts: YtPlayerOptions) {
    this.el = el
    this.opts = opts
    PlayerGia.moiNhat = this
    PlayerGia.daDung.push(this)
    if (PlayerGia.tuDongSanSang) opts.events?.onReady?.()
  }
}

interface NguonGia {
  files: readonly DubtrackFile[]
  tocDo: number
  dungs: ReturnType<typeof vi.fn>[]
  phat: ReturnType<typeof vi.fn>
  datTocDo: ReturnType<typeof vi.fn>
  huy: ReturnType<typeof vi.fn>
}

let nguonDaTao: NguonGia[] = []

function taoNguonGia(files: readonly DubtrackFile[], tocDo: number): NguonGia {
  const n: NguonGia = {
    files,
    tocDo,
    dungs: [],
    phat: vi.fn(() => {
      const d = vi.fn()
      n.dungs.push(d)
      return d
    }),
    datTocDo: vi.fn(),
    huy: vi.fn(),
  }
  nguonDaTao.push(n)
  return n
}

function hoan<T>() {
  let resolve!: (v: T) => void
  let reject!: (e: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function player(): PlayerGia {
  const p = PlayerGia.moiNhat
  if (p === null) throw new Error('no YT.Player built yet')
  return p
}

function props(over: Partial<DuyetLongTiengProps> = {}): DuyetLongTiengProps {
  return {
    videoId: VIDEO_ID,
    dubtrack: DUBTRACK,
    doan: DOAN,
    canSua: [],
    batDauMs: 1_000,
    onBatTatCanSua: vi.fn(),
    onDong: vi.fn(),
    ...over,
  }
}

async function dung(over: Partial<DuyetLongTiengProps> = {}) {
  const p = props(over)
  const r = render(<DuyetLongTieng {...p} />)
  await act(async () => {})
  return { ...r, p }
}

async function doiTrangThai(tt: number) {
  const fn = player().opts.events?.onStateChange
  if (fn === undefined) throw new Error('onStateChange not registered')
  player().trangThai = tt
  await act(async () => {
    fn({ data: tt })
  })
}

/** Video at `giay`, PLAYING, one 50 ms tick elapsed. */
async function chayToi(giay: number) {
  player().giay = giay
  await doiTrangThai(TT.PLAYING)
  await act(async () => {
    vi.advanceTimersByTime(50)
  })
}

function phim(key: string, opts: KeyboardEventInit = {}, el: Element = screen.getByTestId('duyet')) {
  const e = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...opts })
  act(() => {
    el.dispatchEvent(e)
  })
  return e
}

describe('DuyetLongTieng', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    PlayerGia.moiNhat = null
    PlayerGia.daDung = []
    PlayerGia.tuDongSanSang = true
    nguonDaTao = []
    localStorage.clear()
    mo.napYtApi.mockReset()
    mo.napYtApi.mockResolvedValue({ Player: PlayerGia } as unknown as YtApi)
    mo.taoNguonAmThe.mockReset()
    mo.taoNguonAmThe.mockImplementation(async (files: readonly DubtrackFile[], tocDo: number) => taoNguonGia(files, tocDo))
    Element.prototype.scrollIntoView = vi.fn()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('is a focused modal dialog', async () => {
    await dung()
    const root = screen.getByTestId('duyet')
    expect(root).toHaveAttribute('role', 'dialog')
    expect(root).toHaveAttribute('aria-modal', 'true')
    expect(root).toHaveAttribute('aria-label', 'Duyệt lồng tiếng')
    expect(root).toHaveAttribute('tabindex', '-1')
    expect(document.activeElement).toBe(root)
  })

  it('ready → seek to batDauMs then play; iframe without its own controls or keyboard', async () => {
    await dung()
    const p = player()
    expect(p.opts.videoId).toBe(VIDEO_ID)
    expect(p.opts.playerVars).toEqual({ rel: 0, controls: 0, disablekb: 1, playsinline: 1 })
    expect(p.seekTo).toHaveBeenCalledWith(1, true)
    expect(p.playVideo).toHaveBeenCalledTimes(1)
    expect(p.seekTo.mock.invocationCallOrder[0]).toBeLessThan(p.playVideo.mock.invocationCallOrder[0])
  })

  it('timeline and list render before the player is ready, length from the last row', async () => {
    mo.napYtApi.mockReturnValue(new Promise(() => {}))
    await dung()
    expect(screen.getByTestId('duyet-thanh')).toBeInTheDocument()
    expect(screen.getAllByTestId('duyet-cau')).toHaveLength(3)
    expect(screen.getByTestId('duyet-gio')).toHaveTextContent('0:01 / 0:06')
  })

  it('speed keys 2 and 4 set the rate on the player and on the audio source', async () => {
    await dung()
    const n = nguonDaTao[0]
    phim('4')
    expect(player().setPlaybackRate).toHaveBeenLastCalledWith(2)
    expect(n.datTocDo).toHaveBeenLastCalledWith(2)
    phim('2')
    expect(player().setPlaybackRate).toHaveBeenLastCalledWith(1)
    expect(n.datTocDo).toHaveBeenLastCalledWith(1)
  })

  it('Space toggles pause / play', async () => {
    await dung()
    const p = player()
    phim(' ')
    expect(p.pauseVideo).toHaveBeenCalledTimes(1)
    await doiTrangThai(TT.PAUSED)
    phim(' ')
    expect(p.playVideo).toHaveBeenCalledTimes(2)
  })

  it('arrows seek ±1 s, Shift ±5 s clamped at 0', async () => {
    await dung()
    const p = player()
    p.giay = 1
    phim('ArrowRight')
    expect(p.seekTo).toHaveBeenLastCalledWith(2, true)
    p.giay = 3
    phim('ArrowLeft', { shiftKey: true })
    expect(p.seekTo).toHaveBeenLastCalledWith(0, true)
  })

  it('a short seek while playing restarts the clip at the new offset (below the engine seek threshold)', async () => {
    await dung()
    await chayToi(0.2)
    const p = player()
    const n = nguonDaTao[0]
    expect(n.phat).toHaveBeenCalledTimes(1)
    // The real player reports the new time right after seekTo(…, true); no state change is fired.
    p.seekTo.mockImplementation((giay: number) => {
      p.giay = giay
    })
    phim('ArrowRight')
    expect(n.dungs[0]).toHaveBeenCalled()
    expect(n.phat).toHaveBeenCalledTimes(2)
    expect(n.phat.mock.calls[1][0]).toBe(0)
    expect(n.phat.mock.calls[1][1]).toBeCloseTo(1_200, -1)
    await sauFade()
    expect(p.setVolume).toHaveBeenLastCalledWith(0)
  })

  describe('getCurrentTime still reporting the old time right after seekTo', () => {
    it('ArrowRight while playing restarts the clip at the new offset and keeps it there', async () => {
      await dung()
      await chayToi(0.2)
      const n = nguonDaTao[0]
      phim('ArrowRight')
      expect(n.phat).toHaveBeenCalledTimes(2)
      expect(n.phat.mock.calls[1][1]).toBeCloseTo(1_200, -1)
      await act(async () => {
        vi.advanceTimersByTime(200)
      })
      expect(n.phat).toHaveBeenCalledTimes(2)
      expect(screen.getByTestId('duyet-gio')).toHaveTextContent('0:01 /')
    })

    it('two quick ] presses land on two different warnings', async () => {
      await dung()
      const p = player()
      p.giay = 0
      phim(']')
      phim(']')
      expect(p.seekTo.mock.calls.map((c) => c[0])).toEqual([1, 1.8, 3.3])
    })

    it('at 2× the seek counts as landed once the video has moved on from the target', async () => {
      await dung()
      await chayToi(0.5)
      phim('4')
      phim('ArrowRight')
      // 250 ms later at 2× the video is ~500 ms past the 1.5 s target.
      await act(async () => {
        vi.advanceTimersByTime(250)
      })
      player().giay = 2
      await act(async () => {
        vi.advanceTimersByTime(50)
      })
      expect(screen.getByTestId('duyet-gio')).toHaveTextContent('0:02 /')
    })

    it('the real time is used again once getCurrentTime catches up, or after THOI_HAN_TUA_MS', async () => {
      await dung()
      const p = player()
      const gio = () => screen.getByTestId('duyet-gio')
      p.giay = 1
      phim('ArrowRight')
      await doiTrangThai(TT.PAUSED)
      expect(gio()).toHaveTextContent('0:02 /')
      p.giay = 2.1
      await doiTrangThai(TT.PAUSED)
      p.giay = 4.5
      await doiTrangThai(TT.PAUSED)
      expect(gio()).toHaveTextContent('0:04 /')

      phim('ArrowRight')
      await doiTrangThai(TT.PAUSED)
      expect(gio()).toHaveTextContent('0:05 /')
      await act(async () => {
        vi.advanceTimersByTime(THOI_HAN_TUA_MS)
      })
      await doiTrangThai(TT.PAUSED)
      expect(gio()).toHaveTextContent('0:04 /')
    })
  })

  it('the video sits in an inert wrapper so Tab never enters the iframe; the click layer stays outside it', async () => {
    await dung()
    expect(player().el.closest('[inert]')).not.toBeNull()
    expect(screen.getByTestId('duyet-lop-bam').closest('[inert]')).toBeNull()
  })

  it('a seek while paused does not start the clip', async () => {
    await dung()
    await chayToi(0.2)
    await doiTrangThai(TT.PAUSED)
    const n = nguonDaTao[0]
    const lan = n.phat.mock.calls.length
    phim('ArrowRight')
    expect(n.phat.mock.calls.length).toBe(lan)
  })

  it('] / [ jump to the warnings, 1 s before them', async () => {
    await dung()
    const p = player()
    p.giay = 0
    phim(']')
    expect(p.seekTo).toHaveBeenLastCalledWith(1.8, true)
    // The video is somewhere else much later: the pending seek target has expired.
    act(() => {
      vi.advanceTimersByTime(THOI_HAN_TUA_MS)
    })
    p.giay = 5
    phim('[')
    expect(p.seekTo).toHaveBeenLastCalledWith(3.3, true)
  })

  it('M toggles the mark of the line being heard; nothing past the last line', async () => {
    const { p } = await dung()
    player().giay = 4.1
    phim('m')
    expect(p.onBatTatCanSua).toHaveBeenCalledWith(2_000)
    player().giay = 7
    phim('m')
    expect(p.onBatTatCanSua).toHaveBeenCalledTimes(1)
  })

  it('D turns the dub off: clip stopped, original at full volume; on again → plays', async () => {
    await dung()
    await chayToi(1)
    const n = nguonDaTao[0]
    expect(n.phat).toHaveBeenCalledTimes(1)
    await sauFade()
    expect(player().setVolume).toHaveBeenLastCalledWith(0)

    phim('d')
    expect(n.dungs[0]).toHaveBeenCalled()
    expect(player().setVolume).toHaveBeenLastCalledWith(100)
    expect(screen.getByRole('switch', { name: 'Lồng tiếng' })).toHaveAttribute('aria-checked', 'false')
    await act(async () => {
      vi.advanceTimersByTime(200)
    })
    expect(n.phat).toHaveBeenCalledTimes(1)

    phim('d')
    await act(async () => {
      vi.advanceTimersByTime(50)
    })
    expect(n.phat).toHaveBeenCalledTimes(2)
  })

  describe('same original level and slowdown as the main player', () => {
    it('a segment fades the original to the stored "Tiếng gốc" level, not straight there', async () => {
      localStorage.setItem(KHOA_AM_LUONG_GOC, '40')
      await dung()
      await chayToi(1)
      const p = player()
      expect(p.setVolume).not.toHaveBeenLastCalledWith(40)
      await sauFade()
      expect(p.setVolume).toHaveBeenLastCalledWith(40)
      expect(p.setVolume.mock.calls.map((c) => c[0])).toEqual([94, 88, 82, 76, 70, 64, 58, 52, 46, 40])
    })

    it('at 1× a tocDoVideo segment slows the video (floored to 0.05) and leaving it restores 1', async () => {
      await dung({ dubtrack: DUBTRACK_CHAM })
      await chayToi(2.1)
      const p = player()
      expect(p.setPlaybackRate).toHaveBeenLastCalledWith(0.85)
      // 100 video ms into the slowed row = 100 / 0.85 audio ms into the clip.
      expect(nguonDaTao[0].phat.mock.calls.at(-1)?.[1]).toBeCloseTo(2_000 + 100 / 0.85, 0)
      await chayToi(3.5)
      expect(p.setPlaybackRate).toHaveBeenLastCalledWith(1)
    })

    it('at another review rate the slowdown is not applied and the review rate stays', async () => {
      await dung({ dubtrack: DUBTRACK_CHAM })
      phim('4')
      await chayToi(2.1)
      await doiTrangThai(TT.PAUSED)
      expect(player().setPlaybackRate.mock.calls.map((c) => c[0])).toEqual([1, 2])
    })

    it('switching from 1× to 2× during a slowed segment runs 2×; back to 1× slows again', async () => {
      await dung({ dubtrack: DUBTRACK_CHAM })
      await chayToi(2.1)
      const p = player()
      phim('4')
      await act(async () => {
        vi.advanceTimersByTime(100)
      })
      expect(p.setPlaybackRate).toHaveBeenLastCalledWith(2)
      phim('2')
      await act(async () => {
        vi.advanceTimersByTime(50)
      })
      expect(p.setPlaybackRate).toHaveBeenLastCalledWith(0.85)
    })

    it('pausing in a slowed segment restores 1', async () => {
      await dung({ dubtrack: DUBTRACK_CHAM })
      await chayToi(2.1)
      await doiTrangThai(TT.PAUSED)
      expect(player().setPlaybackRate.mock.calls.map((c) => c[0])).toEqual([1, 0.85, 1])
    })

    it('a refused rate falls back as in the main player: 0.88 is above the 0.875 midpoint, so no slowdown', async () => {
      await dung({ dubtrack: DUBTRACK_CHAM })
      const p = player()
      p.setPlaybackRate.mockImplementation((r: number) => {
        p.tocDo = r === 0.85 ? 1 : r
      })
      const canhBao = vi.spyOn(console, 'warn').mockImplementation(() => {})
      try {
        await chayToi(2.1)
        await act(async () => {
          vi.advanceTimersByTime(550)
        })
        expect(p.setPlaybackRate.mock.calls.map((c) => c[0])).toEqual([1, 0.85, 1])
      } finally {
        canhBao.mockRestore()
      }
    })
  })

  it('Escape closes at the current time and leaves no audio playing', async () => {
    const { p } = await dung()
    await chayToi(4.1)
    const n = nguonDaTao[0]
    expect(n.phat).toHaveBeenCalledTimes(1)
    phim('Escape')
    expect(p.onDong).toHaveBeenCalledWith(4_100)
    expect(n.dungs[0]).toHaveBeenCalled()
  })

  describe('keys never reach the editor underneath', () => {
    it('handled keys are prevented and stopped, even when focus sits in the editor', async () => {
      const { p } = await dung()
      const editor = document.createElement('div')
      editor.setAttribute('contenteditable', 'true')
      document.body.appendChild(editor)
      const nghe = vi.fn()
      editor.addEventListener('keydown', nghe)
      document.addEventListener('keydown', nghe)
      player().giay = 4.1
      try {
        for (const [key, opts] of [
          [' ', {}],
          ['m', {}],
          ['d', {}],
          ['3', {}],
          ['ArrowRight', {}],
          ['ArrowLeft', { shiftKey: true }],
          [']', {}],
          ['[', {}],
          ['Escape', {}],
        ] as const) {
          expect(phim(key, opts, editor).defaultPrevented, key).toBe(true)
          expect(phim(key, opts).defaultPrevented, key).toBe(true)
        }
        expect(nghe).not.toHaveBeenCalled()
        expect(p.onBatTatCanSua).toHaveBeenCalled()
      } finally {
        editor.remove()
        document.removeEventListener('keydown', nghe)
      }
    })

    it('keys typed into an input inside the overlay are ignored', async () => {
      const { p } = await dung()
      const input = document.createElement('input')
      screen.getByTestId('duyet').appendChild(input)
      const pause = player().pauseVideo
      expect(phim(' ', {}, input).defaultPrevented).toBe(false)
      expect(phim('m', {}, input).defaultPrevented).toBe(false)
      expect(pause).not.toHaveBeenCalled()
      expect(p.onBatTatCanSua).not.toHaveBeenCalled()
    })

    it('focus moving out of the overlay is pulled back', async () => {
      await dung()
      const ngoai = document.createElement('button')
      document.body.appendChild(ngoai)
      try {
        act(() => ngoai.focus())
        expect(document.activeElement).toBe(screen.getByTestId('duyet'))
      } finally {
        ngoai.remove()
      }
    })

    it('keys with Ctrl / Meta are left alone', async () => {
      await dung()
      expect(phim('m', { ctrlKey: true }).defaultPrevented).toBe(false)
      expect(phim('d', { metaKey: true }).defaultPrevented).toBe(false)
    })
  })

  describe('control row', () => {
    it('1.5× button acts like key 3 and is the pressed one', async () => {
      await dung()
      const nut = screen.getByRole('button', { name: '1.5×' })
      expect(screen.getByRole('button', { name: '1×' })).toHaveAttribute('aria-pressed', 'true')
      fireEvent.click(nut)
      expect(player().setPlaybackRate).toHaveBeenLastCalledWith(1.5)
      expect(nguonDaTao[0].datTocDo).toHaveBeenLastCalledWith(1.5)
      expect(nut).toHaveAttribute('aria-pressed', 'true')
      expect(screen.getByRole('button', { name: '1×' })).toHaveAttribute('aria-pressed', 'false')
    })

    it('Lồng tiếng switch acts like D', async () => {
      await dung()
      await chayToi(1)
      const sw = screen.getByRole('switch', { name: 'Lồng tiếng' })
      expect(sw).toHaveAttribute('aria-checked', 'true')
      fireEvent.click(sw)
      expect(sw).toHaveAttribute('aria-checked', 'false')
      expect(nguonDaTao[0].dungs[0]).toHaveBeenCalled()
      expect(player().setVolume).toHaveBeenLastCalledWith(100)
    })

    it('readout shows current / total', async () => {
      await dung()
      await chayToi(5)
      expect(screen.getByTestId('duyet-gio')).toHaveTextContent('0:05 / 0:06')
    })

    it('clicking the layer over the video toggles play', async () => {
      await dung()
      fireEvent.click(screen.getByTestId('duyet-lop-bam'))
      expect(player().pauseVideo).toHaveBeenCalledTimes(1)
    })
  })

  it('subtitle: original from the table row, Vietnamese from the clip being heard', async () => {
    await dung()
    await chayToi(4.1)
    expect(screen.getByTestId('duyet-phu-de-goc')).toHaveTextContent('Bye')
    expect(screen.getByTestId('duyet-phu-de-viet')).toHaveTextContent('Thế giới')
    const dangDoc = screen.getAllByTestId('duyet-cau').filter((r) => r.getAttribute('data-dang-doc') === 'true')
    expect(dangDoc).toHaveLength(1)
    expect(dangDoc[0]).toHaveTextContent('World')
  })

  describe('a new dubtrack replaces the audio', () => {
    it('old source destroyed once, new one built from the new files, marks recomputed', async () => {
      const { rerender, p } = await dung()
      expect(screen.getAllByTestId('vach-canh-bao')).toHaveLength(2)
      const cu = nguonDaTao[0]
      rerender(<DuyetLongTieng {...p} dubtrack={DUBTRACK_MOI} />)
      await act(async () => {})
      expect(cu.huy).toHaveBeenCalledTimes(1)
      expect(mo.taoNguonAmThe).toHaveBeenCalledTimes(2)
      expect(nguonDaTao[1].files).toEqual(DUBTRACK_MOI.files)
      expect(screen.queryAllByTestId('vach-canh-bao')).toHaveLength(0)

      await chayToi(1)
      expect(cu.phat).not.toHaveBeenCalled()
      expect(nguonDaTao[1].phat).toHaveBeenCalledTimes(1)
    })

    it('same content in a new object does not reload the audio', async () => {
      const { rerender, p } = await dung()
      rerender(<DuyetLongTieng {...p} dubtrack={{ ...DUBTRACK }} />)
      await act(async () => {})
      expect(mo.taoNguonAmThe).toHaveBeenCalledTimes(1)
      expect(nguonDaTao[0].huy).not.toHaveBeenCalled()
    })

    it('a source resolving after the dubtrack changed is destroyed and never used', async () => {
      const cho = hoan<NguonGia>()
      mo.taoNguonAmThe.mockImplementationOnce(() => cho.promise)
      const { rerender, p } = await dung()
      rerender(<DuyetLongTieng {...p} dubtrack={DUBTRACK_MOI} />)
      await act(async () => {})
      const muon = taoNguonGia(DUBTRACK.files, 1)
      await act(async () => {
        cho.resolve(muon)
      })
      expect(muon.huy).toHaveBeenCalledTimes(1)
      await chayToi(1)
      expect(muon.phat).not.toHaveBeenCalled()
      const moi = nguonDaTao.find((n) => n.files === DUBTRACK_MOI.files)
      expect(moi?.phat).toHaveBeenCalledTimes(1)
    })
  })

  it('a source resolving after unmount is destroyed at once; a late rejection is ignored', async () => {
    const cho = hoan<NguonGia>()
    mo.taoNguonAmThe.mockImplementationOnce(() => cho.promise)
    const { unmount } = await dung()
    unmount()
    const muon = taoNguonGia(DUBTRACK.files, 1)
    await act(async () => {
      cho.resolve(muon)
    })
    expect(muon.huy).toHaveBeenCalledTimes(1)
    expect(muon.phat).not.toHaveBeenCalled()

    const cho2 = hoan<NguonGia>()
    mo.taoNguonAmThe.mockImplementationOnce(() => cho2.promise)
    const r2 = await dung()
    r2.unmount()
    await act(async () => {
      cho2.reject(new Error('HTTP 500'))
    })
  })

  it('a speed picked while the audio is still loading reaches the source once it arrives', async () => {
    const cho = hoan<NguonGia>()
    mo.taoNguonAmThe.mockImplementationOnce(() => cho.promise)
    await dung()
    phim('3')
    const n = taoNguonGia(DUBTRACK.files, 1)
    await act(async () => {
      cho.resolve(n)
    })
    expect(n.datTocDo).toHaveBeenCalledWith(1.5)
  })

  it('audio fails → alert, dub off, volume 100, video still controllable', async () => {
    const cho = hoan<NguonGia>()
    mo.taoNguonAmThe.mockImplementationOnce(() => cho.promise)
    await dung()
    await act(async () => {
      cho.reject(new Error('HTTP 404'))
    })
    expect(screen.getByRole('alert')).toHaveTextContent('Không tải được âm lồng tiếng — đang phát âm gốc.')
    expect(screen.getByRole('switch', { name: 'Lồng tiếng' })).toHaveAttribute('aria-checked', 'false')
    expect(player().setVolume).toHaveBeenLastCalledWith(100)
    phim(' ')
    expect(player().pauseVideo).toHaveBeenCalledTimes(1)
    phim('3')
    expect(player().setPlaybackRate).toHaveBeenLastCalledWith(1.5)
  })

  it('a clip that cannot play → same alert and dub off as a failed download', async () => {
    await dung()
    const onLoiPhat = mo.taoNguonAmThe.mock.calls[0][2]?.onLoiPhat as ((loi: unknown) => void) | undefined
    expect(onLoiPhat).toBeTypeOf('function')
    await chayToi(1)
    await act(async () => {
      onLoiPhat?.(new DOMException('x', 'NotSupportedError'))
    })
    expect(screen.getByRole('alert')).toHaveTextContent('Không tải được âm lồng tiếng — đang phát âm gốc.')
    expect(screen.getByRole('switch', { name: 'Lồng tiếng' })).toHaveAttribute('aria-checked', 'false')
    expect(nguonDaTao[0].dungs[0]).toHaveBeenCalled()
    expect(player().setVolume).toHaveBeenLastCalledWith(100)
  })

  it('a new dubtrack that loads after an audio failure turns the dub back on', async () => {
    const cho = hoan<NguonGia>()
    mo.taoNguonAmThe.mockImplementationOnce(() => cho.promise)
    const { rerender, p } = await dung()
    await act(async () => {
      cho.reject(new Error('HTTP 404'))
    })
    rerender(<DuyetLongTieng {...p} dubtrack={DUBTRACK_MOI} />)
    await act(async () => {})
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByRole('switch', { name: 'Lồng tiếng' })).toHaveAttribute('aria-checked', 'true')
    await chayToi(1)
    expect(nguonDaTao.at(-1)?.phat).toHaveBeenCalledTimes(1)
  })

  it('a dub switched off by hand stays off when a new dubtrack loads', async () => {
    const { rerender, p } = await dung()
    phim('d')
    rerender(<DuyetLongTieng {...p} dubtrack={DUBTRACK_MOI} />)
    await act(async () => {})
    expect(screen.getByRole('switch', { name: 'Lồng tiếng' })).toHaveAttribute('aria-checked', 'false')
  })

  it('YouTube onError (removed / private / not embeddable) → player error', async () => {
    await dung()
    await act(async () => {
      player().opts.events?.onError?.({ data: 150 })
    })
    expect(screen.getByRole('alert')).toHaveTextContent('Không tải được trình phát YouTube.')
  })

  it('onReady after the watchdog fired clears the stale error', async () => {
    PlayerGia.tuDongSanSang = false
    await dung()
    await act(async () => {
      vi.advanceTimersByTime(THOI_HAN_SAN_SANG_MS)
    })
    expect(screen.getByRole('alert')).toBeInTheDocument()
    await act(async () => {
      player().opts.events?.onReady?.()
    })
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('napYtApi rejects → error + Thử lại builds a new player', async () => {
    mo.napYtApi.mockRejectedValueOnce(new Error('offline'))
    await dung()
    expect(screen.getByRole('alert')).toHaveTextContent('Không tải được trình phát YouTube.')
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }))
    })
    expect(PlayerGia.daDung).toHaveLength(1)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('no onReady within THOI_HAN_SAN_SANG_MS → error; Thử lại uses a fresh host div', async () => {
    PlayerGia.tuDongSanSang = false
    await dung()
    const p1 = player()
    await act(async () => {
      vi.advanceTimersByTime(THOI_HAN_SAN_SANG_MS)
    })
    expect(screen.getByRole('alert')).toHaveTextContent('Không tải được trình phát YouTube.')

    PlayerGia.tuDongSanSang = true
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }))
    })
    expect(p1.destroy).toHaveBeenCalledTimes(1)
    expect(PlayerGia.daDung).toHaveLength(2)
    expect(player().el).not.toBe(p1.el)
    expect(player().el.isConnected).toBe(true)
    expect(screen.queryByRole('alert')).toBeNull()
    expect(player().playVideo).toHaveBeenCalledTimes(1)
  })

  it('unmount → source destroyed, tick stopped, player destroyed', async () => {
    const { unmount } = await dung()
    await chayToi(1)
    const p = player()
    const n = nguonDaTao[0]
    unmount()
    expect(n.huy).toHaveBeenCalledTimes(1)
    expect(p.destroy).toHaveBeenCalledTimes(1)
    const lan = p.getCurrentTime.mock.calls.length
    vi.advanceTimersByTime(500)
    expect(p.getCurrentTime.mock.calls.length).toBe(lan)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('pausing stops the tick and the clip', async () => {
    await dung()
    await chayToi(1)
    const n = nguonDaTao[0]
    await doiTrangThai(TT.PAUSED)
    expect(n.dungs[0]).toHaveBeenCalled()
    const lan = n.phat.mock.calls.length
    await act(async () => {
      vi.advanceTimersByTime(500)
    })
    expect(n.phat.mock.calls.length).toBe(lan)
  })

  describe('follow-ups', () => {
    const tabDuoc = () =>
      [...screen.getByTestId('duyet').querySelectorAll<HTMLElement>('button:not([disabled]), select, input, [tabindex]:not([tabindex="-1"])')]

    it('Tab on the last control wraps to the first, Shift+Tab on the first (or on the dialog) to the last', async () => {
      await dung()
      const ds = tabDuoc()
      expect(ds.length).toBeGreaterThan(2)
      act(() => ds.at(-1)!.focus())
      expect(phim('Tab', {}, ds.at(-1)!).defaultPrevented).toBe(true)
      expect(document.activeElement).toBe(ds[0])
      expect(phim('Tab', { shiftKey: true }, ds[0]).defaultPrevented).toBe(true)
      expect(document.activeElement).toBe(ds.at(-1))
      act(() => screen.getByTestId('duyet').focus())
      phim('Tab', { shiftKey: true })
      expect(document.activeElement).toBe(ds.at(-1))
    })

    it('Tab between two inner controls is left to the browser', async () => {
      await dung()
      const ds = tabDuoc()
      act(() => ds[0].focus())
      expect(phim('Tab', {}, ds[0]).defaultPrevented).toBe(false)
    })

    it('while the dub audio downloads a status says so; it goes when the audio arrives', async () => {
      const cho = hoan<NguonGia>()
      mo.taoNguonAmThe.mockImplementationOnce(() => cho.promise)
      await dung()
      expect(screen.getByRole('status')).toHaveTextContent('Đang tải lồng tiếng…')
      await act(async () => {
        cho.resolve(taoNguonGia(DUBTRACK.files, 1))
      })
      expect(screen.queryByRole('status')).toBeNull()
    })

    it('a failed download replaces the status with the alert', async () => {
      const cho = hoan<NguonGia>()
      mo.taoNguonAmThe.mockImplementationOnce(() => cho.promise)
      vi.spyOn(console, 'error').mockImplementation(() => {})
      await dung()
      await act(async () => {
        cho.reject(new Error('HTTP 500'))
      })
      expect(screen.queryByRole('status')).toBeNull()
      expect(screen.getByRole('alert')).toHaveTextContent('Không tải được âm lồng tiếng')
    })

    it('getDuration still 0 at ready → read again on the tick until YouTube knows it', async () => {
      PlayerGia.tuDongSanSang = false
      await dung()
      player().getDuration.mockReturnValue(0)
      await act(async () => {
        player().opts.events?.onReady?.()
      })
      expect(screen.getByTestId('duyet-gio')).toHaveTextContent('/ 0:06')
      player().getDuration.mockReturnValue(600)
      await chayToi(1)
      expect(screen.getByTestId('duyet-gio')).toHaveTextContent('/ 10:00')
    })
  })
})
