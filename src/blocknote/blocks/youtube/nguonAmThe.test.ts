import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { THOI_HAN_TAI_FILE_MS, taoNguonAmThe } from './nguonAmThe'
import type { DubtrackFile } from './youtubeModel'
import { setGiaiUrlTep } from '../../../lib/giaiUrlTep'

const FILES: DubtrackFile[] = [
  { id: 'a', url: '/api/a', ms: 5000 },
  { id: 'b', url: '/api/b', ms: 5000 },
]

function taoGia() {
  const audios: Array<{
    currentTime: number
    playbackRate: number
    preservesPitch: boolean
    src: string
    play: ReturnType<typeof vi.fn>
    pause: ReturnType<typeof vi.fn>
    phatSuKien(loai: string): void
  }> = []
  const revoked: string[] = []
  const deps = {
    taiBlob: vi.fn(async (url: string) => new Blob([url])),
    taoAudio: () => {
      const nghe = new Map<string, Array<() => void>>()
      const a = {
        currentTime: 0,
        playbackRate: 1,
        preservesPitch: false,
        src: '',
        play: vi.fn(() => Promise.resolve()),
        pause: vi.fn(),
        addEventListener: (loai: string, f: () => void) => nghe.set(loai, [...(nghe.get(loai) ?? []), f]),
        phatSuKien: (loai: string) => {
          for (const f of nghe.get(loai) ?? []) f()
        },
      }
      audios.push(a)
      return a as unknown as HTMLAudioElement
    },
    taoUrl: (b: Blob) => `blob:${audios.length}-${b.size}-${Math.random()}`,
    thuUrl: (u: string) => {
      revoked.push(u)
    },
  }
  return { audios, revoked, deps }
}

describe('taoNguonAmThe', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('gives every audio preservesPitch and its blob url', async () => {
    const { audios, deps } = taoGia()
    await taoNguonAmThe(FILES, 1, deps)
    expect(audios).toHaveLength(2)
    for (const a of audios) {
      expect(a.preservesPitch).toBe(true)
      expect(a.src.startsWith('blob:')).toBe(true)
    }
    expect(audios[0].src).not.toBe(audios[1].src)
  })

  it('plays the file at offset and rate, stops after durMs / rate', async () => {
    const { audios, deps } = taoGia()
    const nguon = await taoNguonAmThe(FILES, 1.5, deps)
    nguon.phat(1, 500, 2000)
    expect(audios[1].currentTime).toBe(0.5)
    expect(audios[1].playbackRate).toBe(1.5)
    expect(audios[1].play).toHaveBeenCalled()
    vi.advanceTimersByTime(2000 / 1.5 - 1)
    expect(audios[1].pause).not.toHaveBeenCalled()
    vi.advanceTimersByTime(2)
    expect(audios[1].pause).toHaveBeenCalledTimes(1)
  })

  it('stop function pauses immediately and cancels the timer', async () => {
    const { audios, deps } = taoGia()
    const nguon = await taoNguonAmThe(FILES, 1, deps)
    const dung = nguon.phat(0, 0, 1000)
    dung()
    expect(audios[0].pause).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(5000)
    expect(audios[0].pause).toHaveBeenCalledTimes(1)
  })

  it('datTocDo mid-clip updates the rate and reschedules the stop', async () => {
    const { audios, deps } = taoGia()
    const nguon = await taoNguonAmThe(FILES, 1, deps)
    nguon.phat(0, 0, 2000)
    vi.advanceTimersByTime(400)
    nguon.datTocDo(2)
    expect(audios[0].playbackRate).toBe(2)
    vi.advanceTimersByTime(799)
    expect(audios[0].pause).not.toHaveBeenCalled()
    vi.advanceTimersByTime(2)
    expect(audios[0].pause).toHaveBeenCalledTimes(1)
  })

  it('datTocDo twice accounts for the rate in force during each stretch', async () => {
    const { audios, deps } = taoGia()
    const nguon = await taoNguonAmThe(FILES, 2, deps)
    nguon.phat(0, 0, 2000)
    vi.advanceTimersByTime(500) // 1000 ms of media played
    nguon.datTocDo(0.5) // 1000 ms left -> 2000 ms wall
    vi.advanceTimersByTime(1999)
    expect(audios[0].pause).not.toHaveBeenCalled()
    vi.advanceTimersByTime(2)
    expect(audios[0].pause).toHaveBeenCalledTimes(1)
  })

  it('datTocDo with no clip playing only sets the rate for the next clip', async () => {
    const { audios, deps } = taoGia()
    const nguon = await taoNguonAmThe(FILES, 1, deps)
    nguon.datTocDo(2)
    nguon.phat(0, 0, 1000)
    expect(audios[0].playbackRate).toBe(2)
  })

  it('a new phat pauses the previous clip', async () => {
    const { audios, deps } = taoGia()
    const nguon = await taoNguonAmThe(FILES, 1, deps)
    nguon.phat(0, 0, 5000)
    nguon.phat(1, 0, 5000)
    expect(audios[0].pause).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(5000)
    expect(audios[0].pause).toHaveBeenCalledTimes(1)
  })

  it.each(['NotAllowedError', 'AbortError'])('play() rejecting with %s is not a playback failure', async (ten) => {
    const { audios, deps } = taoGia()
    const onLoiPhat = vi.fn()
    const nguon = await taoNguonAmThe(FILES, 1, { ...deps, onLoiPhat })
    audios[0].play.mockReturnValue(Promise.reject(new DOMException('x', ten)))
    nguon.phat(0, 0, 1000)
    await vi.runAllTimersAsync()
    expect(onLoiPhat).not.toHaveBeenCalled()
  })

  it('reports any other play() rejection', async () => {
    const { audios, deps } = taoGia()
    const onLoiPhat = vi.fn()
    const nguon = await taoNguonAmThe(FILES, 1, { ...deps, onLoiPhat })
    const loi = new DOMException('x', 'NotSupportedError')
    audios[0].play.mockReturnValue(Promise.reject(loi))
    nguon.phat(0, 0, 1000)
    await vi.runAllTimersAsync()
    expect(onLoiPhat).toHaveBeenCalledWith(loi)
  })

  it('reports an audio element error event, but not after huy', async () => {
    const { audios, deps } = taoGia()
    const onLoiPhat = vi.fn()
    const nguon = await taoNguonAmThe(FILES, 1, { ...deps, onLoiPhat })
    audios[1].phatSuKien('error')
    expect(onLoiPhat).toHaveBeenCalledTimes(1)
    nguon.huy()
    audios[0].phatSuKien('error')
    expect(onLoiPhat).toHaveBeenCalledTimes(1)
  })

  it('a failed download rejects and revokes urls already created', async () => {
    const { revoked, deps } = taoGia()
    let n = 0
    deps.taiBlob = vi.fn(async (url: string) => {
      if (++n === 2) throw new Error('HTTP 404')
      return new Blob([url])
    })
    await expect(taoNguonAmThe(FILES, 1, deps)).rejects.toThrow('HTTP 404')
    expect(revoked).toHaveLength(1)
  })

  it('huy pauses everything and revokes each url once', async () => {
    const { audios, revoked, deps } = taoGia()
    const nguon = await taoNguonAmThe(FILES, 1, deps)
    nguon.phat(0, 0, 5000)
    nguon.huy()
    nguon.huy()
    expect(audios[0].pause).toHaveBeenCalled()
    expect(audios[1].pause).toHaveBeenCalled()
    expect(revoked).toHaveLength(2)
    expect(new Set(revoked).size).toBe(2)
    vi.advanceTimersByTime(10000)
    expect(audios[0].pause.mock.calls.length).toBeLessThanOrEqual(2)
  })

  // Audio output starts ~70 ms after play(), so a wall-clock stop cut the clip's tail.
  describe('stop at the clip end in media time', () => {
    it('the clip is 70 ms short when the timer fires → plays on to offset + dur', async () => {
      const { audios, deps } = taoGia()
      const nguon = await taoNguonAmThe(FILES, 1, deps)
      nguon.phat(0, 500, 2000)
      vi.advanceTimersByTime(1999)
      audios[0].currentTime = 2.43
      vi.advanceTimersByTime(1)
      expect(audios[0].pause).not.toHaveBeenCalled()
      vi.advanceTimersByTime(69)
      audios[0].currentTime = 2.5
      vi.advanceTimersByTime(1)
      expect(audios[0].pause).toHaveBeenCalledTimes(1)
    })

    it('the extra wait is media time over the rate', async () => {
      const { audios, deps } = taoGia()
      const nguon = await taoNguonAmThe(FILES, 2, deps)
      nguon.phat(0, 0, 2000)
      vi.advanceTimersByTime(999)
      audios[0].currentTime = 1.9
      vi.advanceTimersByTime(1)
      vi.advanceTimersByTime(49)
      expect(audios[0].pause).not.toHaveBeenCalled()
      vi.advanceTimersByTime(1)
      expect(audios[0].pause).toHaveBeenCalledTimes(1)
    })

    it('the stop function returned by phat still stops the clip after the extension and after datTocDo', async () => {
      const { audios, deps } = taoGia()
      const nguon = await taoNguonAmThe(FILES, 1, deps)
      const dung = nguon.phat(0, 500, 2000)
      vi.advanceTimersByTime(1999)
      audios[0].currentTime = 2.43
      vi.advanceTimersByTime(1)
      dung()
      expect(audios[0].pause).toHaveBeenCalledTimes(1)

      const dung2 = nguon.phat(1, 0, 2000)
      vi.advanceTimersByTime(400)
      nguon.datTocDo(2)
      dung2()
      expect(audios[1].pause).toHaveBeenCalledTimes(1)
    })

    it('a clip that did not advance (blocked play, stalled) still stops at the timer', async () => {
      const { audios, deps } = taoGia()
      const nguon = await taoNguonAmThe(FILES, 1, deps)
      nguon.phat(0, 500, 2000)
      vi.advanceTimersByTime(2000)
      expect(audios[0].pause).toHaveBeenCalledTimes(1)
    })
  })

  it('a download that hangs past THOI_HAN_TAI_FILE_MS is aborted and rejects', async () => {
    const { deps } = taoGia()
    const { taiBlob: _bo, ...khongTai } = deps
    let tinHieu: AbortSignal | undefined
    vi.stubGlobal('fetch', vi.fn((_url: string, init?: RequestInit) => {
      tinHieu = init?.signal ?? undefined
      return new Promise((_res, rej) => tinHieu?.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError'))))
    }))
    try {
      const hua = taoNguonAmThe(FILES, 1, khongTai)
      const ketQua = expect(hua).rejects.toThrow()
      await vi.advanceTimersByTimeAsync(THOI_HAN_TAI_FILE_MS - 1)
      expect(tinHieu?.aborted).toBe(false)
      await vi.advanceTimersByTimeAsync(1)
      expect(tinHieu?.aborted).toBe(true)
      await ketQua
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

describe('taoNguonAmThe: URL tải qua giaiUrlTep', () => {
  afterEach(() => {
    setGiaiUrlTep((u) => u)
    vi.unstubAllGlobals()
  })

  async function urlDaFetch(): Promise<string> {
    const fetchGia = vi.fn(async (_url: string) => new Response(new Blob(['x'])))
    vi.stubGlobal('fetch', fetchGia)
    const { deps } = taoGia()
    const { taiBlob: _bo, ...conLai } = deps
    await taoNguonAmThe([{ id: 'a', url: '/api/files/a', ms: 1000 }], 1, conLai)
    return fetchGia.mock.calls[0][0]
  }

  it('mặc định giữ nguyên URL', async () => {
    expect(await urlDaFetch()).toBe('/api/files/a')
  })

  it('dùng bộ giải app cài lúc khởi động', async () => {
    setGiaiUrlTep((u) => 'https://api.example.com' + u)
    expect(await urlDaFetch()).toBe('https://api.example.com/api/files/a')
  })
})
