import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import Player, { NHIP_PHU_DE_MS, NHIP_TRANG_THAI_MS, THOI_HAN_SAN_SANG_MS, type DieuKhienPlayer } from './Player'
import type { Dubtrack } from './youtubeModel'
import { onDoanDangPhat, yeuCauSeek } from './youtubeBus'
import { caiIntersectionObserverGia, goIntersectionObserverGia, phatGiaoCat } from '../../../test/intersectionObserverGia'
import type { DoanPhuDe } from './timDuLieu'
import { AudioContextGia, PlayerGia, TT, fetchGia, ytGia } from '../../../test/youtubePlayerGia'

const VIDEO_ID = 'dQw4w9WgXcQ'

// `napYtApi` phải là mock HOISTED: `vi.mock` được nâng lên trên các import.
const mo = vi.hoisted(() => ({ napYtApi: vi.fn() }))
vi.mock('./ytIframeApi', () => ({ napYtApi: mo.napYtApi }))

/**
 * `.i` CỐ Ý khác vị trí trong mảng VÀ khác chỉ số bảng sống: nó là số hàng
 * đóng băng trong manifest. Bus phải mang chỉ số của bảng SỐNG
 * (`DOAN` bên dưới), quy đổi qua `batDauMs` — test nào thấy `3`/`7` trên bus
 * là đang rò không gian chỉ số của manifest.
 */
const DUBTRACK: Dubtrack = {
  videoId: VIDEO_ID,
  giong: 'alloy',
  taoLuc: '2026-09-19T00:00:00.000Z',
  files: [
    { id: 'a', url: '/api/files/a', ms: 4_000 },
    { id: 'b', url: '/api/files/b', ms: 4_000 },
  ],
  segments: [
    { i: 3, file: 0, offset: 0, dur: 2_000, playStart: 1_000, playDur: 2_000, batDauMs: 1_000 },
    { i: 7, file: 1, offset: 500, dur: 1_500, playStart: 6_000, playDur: 1_500, batDauMs: 6_000 },
  ],
}

/** Current-pipeline dub: both 2000 ms clips slowed to 0.75, so each covers 1500 ms of video. */
const DUBTRACK_CHAM: Dubtrack = {
  ...DUBTRACK,
  phienBan: 2,
  files: [
    { id: 'a', url: '/api/files/a', ms: 4_000 },
    { id: 'b', url: '/api/files/b', ms: 4_000 },
  ],
  segments: [
    { i: 3, file: 0, offset: 0, dur: 2_000, playStart: 1_000, playDur: 1_500, batDauMs: 1_000, tocDoVideo: 0.75 },
    { i: 7, file: 1, offset: 0, dur: 2_000, playStart: 6_000, playDur: 1_500, batDauMs: 6_000, tocDoVideo: 0.75 },
  ],
}

/** One long segment, so a late tick can drift more than the 1.5 s seek threshold inside it. */
const DUBTRACK_DAI: Dubtrack = {
  ...DUBTRACK,
  files: [{ id: 'a', url: '/api/files/a', ms: 12_000 }],
  segments: [{ i: 3, file: 0, offset: 0, dur: 10_000, playStart: 1_000, playDur: 10_000, batDauMs: 1_000 }],
}

/** Hai hàng phụ đề hợp lệ; chỉ số 0/1 là chỉ số trên bus. */
const DOAN: DoanPhuDe[] = [
  { batDauMs: 1_000, ketThucMs: 3_000, goc: 'Hello', viet: 'Xin chào' },
  { batDauMs: 6_000, ketThucMs: 7_500, goc: 'Bye', viet: 'Tạm biệt' },
]

/** Bản lồng tiếng MỚI cho cùng video: khác `taoLuc` và khác id file. */
const DUBTRACK_MOI: Dubtrack = {
  ...DUBTRACK,
  taoLuc: '2026-09-20T00:00:00.000Z',
  files: [{ id: 'c', url: '/api/files/c', ms: 4_000 }],
  segments: [{ i: 3, file: 0, offset: 0, dur: 2_000, playStart: 1_000, playDur: 2_000 }],
}

/** Bắn `onStateChange` như YouTube làm, rồi để React xử lý hệ quả. */
async function doiTrangThai(tt: number) {
  const fn = player().opts.events?.onStateChange
  if (fn === undefined) throw new Error('Player chưa đăng ký onStateChange')
  player().trangThai = tt
  await act(async () => {
    fn({ data: tt })
  })
}

/** Fires `onPlaybackRateChange` the way YouTube echoes a rate change, ours or the viewer's. */
async function baoTocDo(r: number) {
  const fn = player().opts.events?.onPlaybackRateChange
  if (fn === undefined) throw new Error('Player chưa đăng ký onPlaybackRateChange')
  player().tocDo = r
  await act(async () => {
    fn({ data: r })
  })
}

async function nhip(ms = 50) {
  await act(async () => {
    vi.advanceTimersByTime(ms)
  })
}

function player(): PlayerGia {
  const p = PlayerGia.moiNhat
  if (p === null) throw new Error('chưa có YT.Player nào được dựng')
  return p
}

function amThanh(): AudioContextGia {
  const c = AudioContextGia.moiNhat
  if (c === null) throw new Error('chưa có AudioContext nào được dựng')
  return c
}

async function dung(dubtrack: Dubtrack | null, onLoiAm = vi.fn(), doan: readonly DoanPhuDe[] = DOAN, laBanXem = false) {
  const r = render(<Player videoId={VIDEO_ID} dubtrack={dubtrack} onLoiAm={onLoiAm} doan={doan} laBanXem={laBanXem} />)
  // `napYtApi` resolve ở microtask → player chỉ tồn tại sau lần flush này.
  await act(async () => {})
  return { ...r, onLoiAm }
}

function oNghe(): HTMLInputElement {
  return screen.getByTestId('youtube-nghe-long-tieng') as HTMLInputElement
}

/** Bật toggle và chờ nạp xong toàn bộ file âm. */
async function batLongTieng() {
  await act(async () => {
    fireEvent.click(oNghe())
  })
}

describe('Player', () => {
  let huyBus: (() => void) | null = null

  beforeEach(() => {
    PlayerGia.moiNhat = null
    PlayerGia.daDung = []
    PlayerGia.tuDongSanSang = true
    PlayerGia.nhanTocDo = () => true
    PlayerGia.treTocDoMs = 3
    PlayerGia.lechTocDo = 0
    PlayerGia.tocDoBanDau = 1
    AudioContextGia.moiNhat = null
    mo.napYtApi.mockReset()
    mo.napYtApi.mockResolvedValue(ytGia())
    fetchGia.mockClear()
    fetchGia.mockImplementation(async (_url: string) => ({
      ok: true,
      status: 200,
      arrayBuffer: async () => new ArrayBuffer(8),
    }))
    vi.stubGlobal('fetch', fetchGia)
    vi.stubGlobal('AudioContext', AudioContextGia)
    caiIntersectionObserverGia()
  })

  afterEach(() => {
    huyBus?.()
    huyBus = null
    vi.unstubAllGlobals()
    goIntersectionObserverGia()
    vi.useRealTimers()
  })

  it('dựng YT.Player với host nocookie + rel 0; không có dubtrack → KHÔNG có toggle', async () => {
    await dung(null)

    expect(player().opts.videoId).toBe(VIDEO_ID)
    expect(player().opts.host).toBe('https://www.youtube-nocookie.com')
    expect(player().opts.playerVars).toEqual({ rel: 0 })
    expect(screen.queryByTestId('youtube-nghe-long-tieng')).toBeNull()
  })

  it('napYtApi reject → báo lỗi inline, không ném trong lúc render', async () => {
    mo.napYtApi.mockRejectedValue(new Error('mạng hỏng'))

    await dung(DUBTRACK)

    expect(screen.getByTestId('youtube-player-loi')).toHaveTextContent(
      'Không tải được trình phát YouTube.',
    )
  })

  it('toggle bị khoá tới khi player onReady: bấm trước đó không nạp âm', async () => {
    PlayerGia.tuDongSanSang = false
    await dung(DUBTRACK)

    expect(oNghe()).toBeDisabled()
    // jsdom vẫn toggle `checked` của input disabled khi dispatch click (trình
    // duyệt thật thì không), nên chỉ kiểm hệ quả: không có lượt nạp âm nào.
    await batLongTieng()
    expect(fetchGia).not.toHaveBeenCalled()
    expect(screen.queryByTestId('youtube-dang-tai-am')).toBeNull()

    await act(async () => {
      player().opts.events?.onReady?.()
    })
    expect(oNghe()).toBeEnabled()
  })

  it('unmount trước onReady không gọi hàm nào của player (hàm chỉ gắn sau onReady)', async () => {
    PlayerGia.tuDongSanSang = false
    const r = await dung(DUBTRACK)
    // The real object has no API methods until onReady; `destroy` is the one the test needs to observe.
    const p = player() as unknown as Record<string, unknown>
    for (const ten of ['setVolume', 'getCurrentTime', 'getPlayerState', 'playVideo', 'pauseVideo', 'seekTo']) {
      delete p[ten]
    }

    expect(() => r.unmount()).not.toThrow()
  })

  // `iframe_api` về nhưng iframe player bị chặn → `onReady` không bao giờ tới.
  it('onReady không tới trong hạn → báo lỗi; Thử lại dựng player MỚI trên host MỚI và xoá lỗi', async () => {
    vi.useFakeTimers()
    PlayerGia.tuDongSanSang = false
    await dung(DUBTRACK)
    const p1 = player()
    expect(screen.queryByTestId('youtube-player-loi')).toBeNull()

    await act(async () => {
      vi.advanceTimersByTime(THOI_HAN_SAN_SANG_MS)
    })
    expect(screen.getByTestId('youtube-player-loi')).toHaveTextContent('Không tải được trình phát YouTube.')

    PlayerGia.tuDongSanSang = true
    await act(async () => {
      fireEvent.click(screen.getByTestId('youtube-player-thu-lai'))
    })
    expect(p1.destroy).toHaveBeenCalledTimes(1)
    expect(PlayerGia.daDung).toHaveLength(2)
    expect(player().el).not.toBe(p1.el)
    expect(player().el.isConnected).toBe(true)
    expect(screen.queryByTestId('youtube-player-loi')).toBeNull()
    expect(oNghe()).toBeEnabled()
  })

  it('onReady tới trước hạn → hết hạn không báo lỗi', async () => {
    vi.useFakeTimers()
    await dung(DUBTRACK)
    await act(async () => {
      vi.advanceTimersByTime(THOI_HAN_SAN_SANG_MS)
    })
    expect(screen.queryByTestId('youtube-player-loi')).toBeNull()
  })

  // YT API thay host div bằng iframe và `destroy()` không trả lại div; dựng
  // player kế trên cái div đã rời DOM là khung trống im lặng.
  it('đổi videoId → destroy player cũ, dựng player mới trên host div MỚI còn trong DOM', async () => {
    const { rerender } = await dung(DUBTRACK)
    const p1 = player()
    // Mô phỏng YT API: host bị thay bằng iframe.
    const iframe = document.createElement('iframe')
    p1.el.replaceWith(iframe)

    rerender(<Player videoId="abcdefghijk" dubtrack={DUBTRACK} onLoiAm={vi.fn()} />)
    await act(async () => {})

    expect(p1.destroy).toHaveBeenCalledTimes(1)
    expect(PlayerGia.daDung).toHaveLength(2)
    expect(player().opts.videoId).toBe('abcdefghijk')
    expect(player().el).not.toBe(p1.el)
    expect(player().el.isConnected).toBe(true)
  })

  it('dieuKhienRef: sẵn sàng thì đọc/tạm dừng/tua được; unmount → null', async () => {
    const dieuKhienRef: { current: DieuKhienPlayer | null } = { current: null }
    const { unmount } = render(<Player videoId={VIDEO_ID} dubtrack={DUBTRACK} doan={DOAN} dieuKhienRef={dieuKhienRef} />)
    await act(async () => {})
    player().giay = 12.345
    expect(dieuKhienRef.current?.layThoiGianMs()).toBe(12_345)
    dieuKhienRef.current?.tamDung()
    expect(player().pauseVideo).toHaveBeenCalledTimes(1)
    dieuKhienRef.current?.tua(5_000)
    expect(player().seekTo).toHaveBeenCalledWith(5, true)
    unmount()
    expect(dieuKhienRef.current).toBeNull()
  })

  it('dieuKhienRef.tua on a player that is not playing leaves it paused (seekTo would start a cued/ended video)', async () => {
    const dieuKhienRef: { current: DieuKhienPlayer | null } = { current: null }
    render(<Player videoId={VIDEO_ID} dubtrack={DUBTRACK} doan={DOAN} dieuKhienRef={dieuKhienRef} />)
    await act(async () => {})
    for (const tt of [5, TT.ENDED, TT.PAUSED, -1]) {
      player().trangThai = tt
      player().pauseVideo.mockClear()
      dieuKhienRef.current?.tua(5_000)
      expect(player().pauseVideo).toHaveBeenCalledTimes(1)
    }
    player().trangThai = TT.PLAYING
    player().pauseVideo.mockClear()
    dieuKhienRef.current?.tua(5_000)
    expect(player().pauseVideo).not.toHaveBeenCalled()
  })

  it('dieuKhienRef: chưa onReady → null', async () => {
    PlayerGia.tuDongSanSang = false
    const dieuKhienRef: { current: DieuKhienPlayer | null } = { current: null }
    render(<Player videoId={VIDEO_ID} dubtrack={DUBTRACK} doan={DOAN} dieuKhienRef={dieuKhienRef} />)
    await act(async () => {})
    expect(dieuKhienRef.current).toBeNull()
  })

  it('yeuCauSeek(4200) → seekTo(4.2, true); huỷ đăng ký khi unmount', async () => {
    const { unmount } = await dung(DUBTRACK)

    act(() => {
      yeuCauSeek(4_200)
    })
    expect(player().seekTo).toHaveBeenCalledWith(4.2, true)

    const p = player()
    unmount()
    expect(p.destroy).toHaveBeenCalledTimes(1)

    p.seekTo.mockClear()
    act(() => {
      yeuCauSeek(1_000)
    })
    expect(p.seekTo).not.toHaveBeenCalled()
  })

  it('bật toggle → tải MỖI file đúng một lần, hiện "Đang tải âm…" trong lúc chờ', async () => {
    await dung(DUBTRACK)

    await act(async () => {
      fireEvent.click(oNghe())
      // Chưa flush microtask: chip phải có mặt trong lúc fetch còn bay.
      expect(screen.getByTestId('youtube-dang-tai-am')).toHaveTextContent('Đang tải âm…')
    })

    expect(fetchGia).toHaveBeenCalledTimes(2)
    expect(fetchGia.mock.calls.map((c) => c[0])).toEqual(['/api/files/a', '/api/files/b'])
    expect(amThanh().decodeAudioData).toHaveBeenCalledTimes(2)
    expect(screen.queryByTestId('youtube-dang-tai-am')).toBeNull()
    expect(oNghe().checked).toBe(true)
  })

  it('nhịp 50ms đọc getCurrentTime; vào đoạn → start đúng offset/dur, duck về 0 (mặc định), báo .i của đoạn', async () => {
    vi.useFakeTimers()
    try {
      const nhanDoan = vi.fn()
      huyBus = onDoanDangPhat(nhanDoan)
      await dung(DUBTRACK)
      await batLongTieng()

      player().giay = 1.5 // 1500ms — giữa đoạn đầu (playStart 1000, playDur 2000)
      await act(async () => {
        vi.advanceTimersByTime(50)
      })

      expect(player().getCurrentTime).toHaveBeenCalled()
      const nguon = amThanh().daTao
      expect(nguon).toHaveLength(1)
      // daTroi = 500ms → offset 0+500 = 0,5s; dur còn lại 2000-500 = 1,5s.
      expect(nguon[0].start).toHaveBeenCalledWith(0, 0.5, 1.5)
      expect(nguon[0].connect).toHaveBeenCalledWith(amThanh().destination)
      // Hàng SỐNG 0 (batDauMs 1000), không phải `i: 3` của manifest.
      expect(nhanDoan).toHaveBeenCalledWith(0)
      expect(nhanDoan).not.toHaveBeenCalledWith(3)

      // Fade 100 → 0 trong 250ms / 10 bước.
      await act(async () => {
        vi.advanceTimersByTime(250)
      })
      const amLuong = player().setVolume.mock.calls.map((c) => c[0])
      expect(amLuong).toHaveLength(10)
      expect(amLuong[amLuong.length - 1]).toBe(0)
    } finally {
      vi.useRealTimers()
    }
  })

  it('tick trễ (tab nền bóp setInterval): video trôi đúng bằng AudioContext.currentTime → KHÔNG dừng rồi phát lại đoạn', async () => {
    vi.useFakeTimers()
    try {
      await dung(DUBTRACK)
      await batLongTieng()

      player().giay = 1.1
      await act(async () => {
        vi.advanceTimersByTime(50)
      })
      expect(amThanh().daTao).toHaveLength(1)

      // Tick kế tới trễ 1,8 s (> ngưỡng seek 1,5 s) nhưng video và đồng hồ âm
      // thanh cùng trôi 1,8 s: không phải seek, vẫn trong đoạn đầu [1000, 3000).
      player().giay = 2.9
      amThanh().currentTime += 1.8
      await act(async () => {
        vi.advanceTimersByTime(50)
      })
      expect(amThanh().daTao).toHaveLength(1)
      expect(amThanh().daTao[0].stop).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('tắt toggle → dừng nguồn đang phát, trả âm lượng 100, đóng AudioContext, báo đoạn null', async () => {
    vi.useFakeTimers()
    try {
      const nhanDoan = vi.fn()
      huyBus = onDoanDangPhat(nhanDoan)
      await dung(DUBTRACK)
      await batLongTieng()

      player().giay = 1.5
      await act(async () => {
        vi.advanceTimersByTime(50)
      })
      const nguon = amThanh().daTao[0]
      const ctx = amThanh()
      player().setVolume.mockClear()
      nhanDoan.mockClear()

      await act(async () => {
        fireEvent.click(oNghe())
      })

      expect(oNghe().checked).toBe(false)
      expect(nguon.stop).toHaveBeenCalledTimes(1)
      expect(player().setVolume).toHaveBeenLastCalledWith(100)
      expect(ctx.close).toHaveBeenCalledTimes(1)
      expect(nhanDoan).toHaveBeenCalledWith(null)

      // Nhịp đã bị dọn: không còn lời gọi nào sau khi tắt.
      player().getCurrentTime.mockClear()
      await act(async () => {
        vi.advanceTimersByTime(500)
      })
      expect(player().getCurrentTime).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('HTTP 404 → thông báo audio đã bị xoá, toggle tự tắt, không dựng đồng bộ, KHÔNG console.error (nhánh đã xử lý)', async () => {
    const consoleErr = vi.spyOn(console, 'error').mockImplementation(() => {})
    fetchGia.mockImplementation(async (_url: string) => ({
      ok: false,
      status: 404,
      arrayBuffer: async () => new ArrayBuffer(0),
    }))
    const { onLoiAm } = await dung(DUBTRACK)

    await batLongTieng()

    // Lượt bật mở đầu bằng `onLoiAm(null)` (xoá lỗi cũ), nên lọc lấy đúng các
    // lời gọi mang thông báo.
    const loi = onLoiAm.mock.calls.map((c) => c[0]).filter((m): m is string => typeof m === 'string')
    expect(loi).toHaveLength(1)
    expect(loi[0]).toBe('Audio đã bị xoá — bấm Lồng tiếng để tạo lại')
    expect(oNghe().checked).toBe(false)
    expect(screen.queryByTestId('youtube-dang-tai-am')).toBeNull()
    expect(amThanh().createBufferSource).not.toHaveBeenCalled()
    // Sprite bị xoá là kịch bản BÌNH THƯỜNG (modal quản lý hoặc GC 30 ngày),
    // không phải lỗi bất ngờ — không đáng một dòng console.error.
    expect(consoleErr).not.toHaveBeenCalled()
    consoleErr.mockRestore()
  })

  it('HTTP 500 vẫn là thông báo chung kèm mã', async () => {
    fetchGia.mockImplementation(async (_url: string) => ({ ok: false, status: 500, arrayBuffer: async () => new ArrayBuffer(0) }))
    const { onLoiAm } = await dung(DUBTRACK)
    await batLongTieng()
    expect(onLoiAm).toHaveBeenCalledWith('Không tải được âm lồng tiếng. (HTTP 500)')
  })

  it('decodeAudioData reject (DOMException, không phải instanceof Error) → message kèm name/message thật, có console.error', async () => {
    const consoleErr = vi.spyOn(console, 'error').mockImplementation(() => {})
    const loiGia = { name: 'EncodingError', message: 'Unable to decode audio data' }
    class AudioContextLoiDecode extends AudioContextGia {
      decodeAudioData = vi.fn(async () => {
        throw loiGia
      })
    }
    vi.stubGlobal('AudioContext', AudioContextLoiDecode)
    const { onLoiAm } = await dung(DUBTRACK)

    await batLongTieng()

    expect(onLoiAm).toHaveBeenCalledWith('Không tải được âm lồng tiếng. (EncodingError: Unable to decode audio data)')
    expect(consoleErr).toHaveBeenCalledWith(expect.stringContaining('dubbing: audio load or decode failed'), loiGia)
    consoleErr.mockRestore()
  })

  it('new AudioContext() ném (trình duyệt chặn) → message kèm name/message thật', async () => {
    const consoleErr = vi.spyOn(console, 'error').mockImplementation(() => {})
    class AudioContextBiChan {
      constructor() {
        throw new DOMException('blocked', 'NotAllowedError')
      }
    }
    vi.stubGlobal('AudioContext', AudioContextBiChan)
    const { onLoiAm } = await dung(DUBTRACK)

    await batLongTieng()

    expect(onLoiAm).toHaveBeenCalledWith('Không tải được âm lồng tiếng. (NotAllowedError: blocked)')
    consoleErr.mockRestore()
  })

  it('AbortController: fetch mang signal; tắt giữa lúc đang tải thì huỷ luôn fetch (không chỉ vứt kết quả)', async () => {
    const thaFetch: Array<() => void> = []
    const signals: AbortSignal[] = []
    fetchGia.mockImplementation(async (_url: string, init?: RequestInit) => {
      if (init?.signal != null) signals.push(init.signal)
      await new Promise<void>((r) => thaFetch.push(r))
      return { ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(8) }
    })
    await dung(DUBTRACK)

    await act(async () => { fireEvent.click(oNghe()) })
    expect(signals).toHaveLength(2)
    expect(signals[0].aborted).toBe(false)

    await act(async () => { fireEvent.click(oNghe()) }) // tắt giữa lúc đang tải
    expect(signals[0].aborted, 'tắt phải huỷ fetch đang bay, không chỉ vứt kết quả').toBe(true)
  })

  it('bật → tắt → bật nhanh giữa lúc đang tải âm: lượt đầu bị huỷ, chỉ lượt CUỐI dựng đồng bộ', async () => {
    const thaFetch: Array<() => void> = []
    fetchGia.mockImplementation(async (_url: string) => {
      await new Promise<void>((r) => thaFetch.push(r))
      return { ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(8) }
    })
    await dung(DUBTRACK)

    await act(async () => { fireEvent.click(oNghe()) }) // bật lượt 1
    const ctx1 = amThanh()
    expect(thaFetch).toHaveLength(2)

    await act(async () => { fireEvent.click(oNghe()) }) // tắt giữa lúc đang tải
    expect(ctx1.close).toHaveBeenCalledTimes(1)

    await act(async () => { fireEvent.click(oNghe()) }) // bật lại: lượt 2
    expect(thaFetch).toHaveLength(4)
    const ctx2 = amThanh()
    expect(ctx2).not.toBe(ctx1)

    // Thả TẤT CẢ fetch (kể cả hai cái của lượt 1 đã bị abort ở tầng gọi) — mock
    // không tự tôn trọng AbortSignal, nên đây là ca xấu nhất: kết quả cũ vẫn
    // resolve, guard `luot` trong `batLongTieng` phải tự lọc.
    await act(async () => {
      for (const tha of thaFetch) tha()
      for (let i = 0; i < 10; i++) await Promise.resolve()
    })

    // Lượt 1 không được đóng CTX của lượt 2 khi nó về muộn.
    expect(ctx1.close).toHaveBeenCalledTimes(1)
    expect(ctx2.close).not.toHaveBeenCalled()
    expect(oNghe().checked).toBe(true)
    expect(screen.queryByTestId('youtube-am-loi')).toBeNull()
  })

  it('fetch ném (không phải 404) → onLoiAm, toggle VẪN bật: đoạn của file hỏng câm, không dừng video', async () => {
    vi.useFakeTimers()
    try {
      const consoleErr = vi.spyOn(console, 'error').mockImplementation(() => {})
      fetchGia.mockImplementation(async (url: string) => {
        if (url.endsWith('/b')) throw new Error('mất mạng')
        return { ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(8) }
      })
      const { onLoiAm } = await dung(DUBTRACK)

      await batLongTieng()

      expect(onLoiAm).toHaveBeenCalledWith(expect.stringContaining('Không tải được âm lồng tiếng'))
      expect(oNghe().checked).toBe(true)
      player().giay = 6.1
      await nhip()
      expect(player().pauseVideo).not.toHaveBeenCalled()
      expect(screen.queryByTestId('youtube-cho-am')).toBeNull()
      consoleErr.mockRestore()
    } finally {
      vi.useRealTimers()
    }
  })

  it('mỗi lượt bật xoá lỗi cũ bằng onLoiAm(null) trước khi tải', async () => {
    const { onLoiAm } = await dung(DUBTRACK)

    await batLongTieng()

    expect(onLoiAm.mock.calls[0][0]).toBeNull()
  })

  it('video tạm dừng → dừng nguồn, nhả duck, báo null; phát tiếp → phát lại đoạn từ offset MỚI', async () => {
    vi.useFakeTimers()
    try {
      const nhanDoan = vi.fn()
      huyBus = onDoanDangPhat(nhanDoan)
      await dung(DUBTRACK)
      await batLongTieng()

      player().giay = 1.5
      await act(async () => {
        vi.advanceTimersByTime(50)
      })
      await act(async () => {
        vi.advanceTimersByTime(250) // duck chạy hết
      })
      expect(player().setVolume).toHaveBeenLastCalledWith(0)

      const nguon0 = amThanh().daTao[0]
      player().setVolume.mockClear()
      player().getCurrentTime.mockClear()
      nhanDoan.mockClear()

      await doiTrangThai(TT.PAUSED)

      // AudioBufferSourceNode chạy theo đồng hồ THẬT: không dừng tay thì tiếng
      // Việt vẫn chạy hết đoạn trên một video đứng yên.
      expect(nguon0.stop).toHaveBeenCalledTimes(1)
      expect(nhanDoan).toHaveBeenCalledWith(null)

      await act(async () => {
        vi.advanceTimersByTime(250)
      })
      expect(player().getCurrentTime, 'nhịp phải nghỉ khi video dừng').not.toHaveBeenCalled()
      expect(player().setVolume, 'duck phải được nhả').toHaveBeenLastCalledWith(100)

      // Phát tiếp ở 2,0s: VẪN trong đoạn cũ. Không dừng lúc pause thì
      // `timDoan` trả đúng đoạn đó, `taoDongBo` coi là "không đổi đoạn" và
      // không phát lại — nghe âm gốc ở mức "Tiếng gốc" mà không có tiếng Việt nào.
      player().giay = 2
      await doiTrangThai(TT.PLAYING)
      await act(async () => {
        vi.advanceTimersByTime(50)
      })

      expect(amThanh().daTao).toHaveLength(2)
      expect(amThanh().daTao[1].start).toHaveBeenCalledWith(0, 1, 1)
      expect(nhanDoan).toHaveBeenLastCalledWith(0)
    } finally {
      vi.useRealTimers()
    }
  })

  it('bật lồng tiếng lúc video đang tạm dừng → chưa chạy nhịp, chạy khi video phát', async () => {
    vi.useFakeTimers()
    try {
      await dung(DUBTRACK)
      // onStateChange chỉ bắn khi trạng thái ĐỔI, nên trạng thái lúc bật phải
      // được hỏi thẳng qua getPlayerState.
      player().trangThai = TT.PAUSED
      await batLongTieng()

      player().getCurrentTime.mockClear()
      await act(async () => {
        vi.advanceTimersByTime(500)
      })
      expect(player().getCurrentTime).not.toHaveBeenCalled()

      player().giay = 1.5
      await doiTrangThai(TT.PLAYING)
      await act(async () => {
        vi.advanceTimersByTime(50)
      })
      expect(amThanh().daTao).toHaveLength(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('unmount giữa lúc nạp âm → không cắm nhịp lên component đã chết', async () => {
    vi.useFakeTimers()
    try {
      const thaFetch: Array<() => void> = []
      fetchGia.mockImplementation(async (_url: string) => {
        await new Promise<void>((r) => thaFetch.push(r))
        return { ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(8) }
      })
      const { unmount } = await dung(DUBTRACK)
      await act(async () => {
        fireEvent.click(oNghe())
      })
      expect(thaFetch).toHaveLength(2)

      unmount()
      await act(async () => {
        for (const tha of thaFetch) tha()
        for (let i = 0; i < 10; i++) await Promise.resolve()
      })

      // Đếm timer chứ không rình `getCurrentTime`: cleanup đã đặt
      // `playerRef.current = null`, nên một nhịp RÒ RỈ vẫn chạy mãi mà không
      // chạm vào player — probe qua player sẽ xanh rỗng ruột.
      expect(vi.getTimerCount(), 'không được còn timer nào sau unmount').toBe(0)
    } finally {
      vi.useRealTimers()
    }
  })

  it('nạp âm hỏng SAU unmount → không báo lỗi cho trình phát người dùng đã đóng', async () => {
    const thaLoi: Array<(loi: Error) => void> = []
    fetchGia.mockImplementation(async (_url: string) => {
      await new Promise<void>((_ok, rej) => thaLoi.push(rej))
      return { ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(8) }
    })
    const { unmount, onLoiAm } = await dung(DUBTRACK)
    await act(async () => {
      fireEvent.click(oNghe())
    })

    unmount()
    await act(async () => {
      for (const tha of thaLoi) tha(new Error('mất mạng'))
      for (let i = 0; i < 10; i++) await Promise.resolve()
    })

    const loi = onLoiAm.mock.calls.map((c) => c[0]).filter((m) => typeof m === 'string')
    expect(loi).toEqual([])
  })

  it('tắt toggle giữa lúc đang tải âm → chip biến mất, âm về sau không phát', async () => {
    const thaFetch: Array<() => void> = []
    fetchGia.mockImplementation(async (_url: string) => {
      await new Promise<void>((r) => thaFetch.push(r))
      return { ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(8) }
    })
    await dung(DUBTRACK)

    await act(async () => {
      fireEvent.click(oNghe())
    })
    expect(screen.getByTestId('youtube-dang-tai-am')).toBeInTheDocument()

    await act(async () => {
      fireEvent.click(oNghe())
    })
    expect(oNghe().checked).toBe(false)
    expect(screen.queryByTestId('youtube-dang-tai-am'), 'chip phải tắt theo toggle').toBeNull()

    await act(async () => {
      for (const tha of thaFetch) tha()
      for (let i = 0; i < 10; i++) await Promise.resolve()
    })
    expect(screen.queryByTestId('youtube-dang-tai-am')).toBeNull()
    expect(amThanh().createBufferSource).not.toHaveBeenCalled()
  })

  it('dubtrack biến mất trong lúc đang nghe → tự tắt, dừng nguồn, trả âm lượng 100', async () => {
    vi.useFakeTimers()
    try {
      const { rerender, onLoiAm } = await dung(DUBTRACK)
      await batLongTieng()

      player().giay = 1.5
      await act(async () => {
        vi.advanceTimersByTime(50)
      })
      const nguon = amThanh().daTao[0]
      player().setVolume.mockClear()

      await act(async () => {
        rerender(<Player videoId={VIDEO_ID} dubtrack={null} onLoiAm={onLoiAm} />)
      })

      // Toggle thôi được vẽ cùng lúc — không tự tắt thì âm chạy tiếp mà không
      // còn nút nào dừng được.
      expect(screen.queryByTestId('youtube-nghe-long-tieng')).toBeNull()
      expect(nguon.stop).toHaveBeenCalledTimes(1)
      expect(player().setVolume).toHaveBeenLastCalledWith(100)
    } finally {
      vi.useRealTimers()
    }
  })

  it('dubtrack MỚI về trong lúc đang nghe → tự tắt để lượt bấm sau nạp buffer mới', async () => {
    vi.useFakeTimers()
    try {
      const { rerender, onLoiAm } = await dung(DUBTRACK)
      await batLongTieng()

      player().giay = 1.5
      await act(async () => {
        vi.advanceTimersByTime(50)
      })
      const nguon = amThanh().daTao[0]
      const ctx = amThanh()
      player().setVolume.mockClear()
      fetchGia.mockClear()

      await act(async () => {
        rerender(<Player videoId={VIDEO_ID} dubtrack={DUBTRACK_MOI} onLoiAm={onLoiAm} />)
      })

      expect(oNghe().checked).toBe(false)
      expect(nguon.stop).toHaveBeenCalledTimes(1)
      expect(player().setVolume).toHaveBeenLastCalledWith(100)
      expect(ctx.close).toHaveBeenCalledTimes(1)
      // Không tự nạp lại: AudioContext cần một cử chỉ người dùng, nên lượt nạp
      // buffer mới phải đến từ cú bấm tiếp theo.
      expect(fetchGia).not.toHaveBeenCalled()

      await batLongTieng()
      expect(fetchGia.mock.calls.map((c) => c[0])).toEqual(['/api/files/c'])
    } finally {
      vi.useRealTimers()
    }
  })

  describe('chọn bản lồng tiếng (mỗi giọng một bản)', () => {
    /** Another voice of the same video: its own file, so a fetch tells which dub is loading. */
    const DUBTRACK_GIONG_KHAC: Dubtrack = { ...DUBTRACK_MOI, giong: 'nova' }
    const CAC_BAN = [
      { ten: 'Alloy', dubtrack: DUBTRACK },
      { ten: 'Nova', dubtrack: DUBTRACK_GIONG_KHAC },
    ]
    function oChonBan(): HTMLSelectElement {
      return screen.getByTestId('youtube-chon-ban') as HTMLSelectElement
    }

    it('một bản → không có ô chọn; hai bản → ô chọn liệt kê theo tên, đang chọn bản đang phát', async () => {
      const { unmount } = await dung(DUBTRACK)
      expect(screen.queryByTestId('youtube-chon-ban')).toBeNull()
      unmount()
      render(<Player videoId={VIDEO_ID} dubtrack={DUBTRACK} cacBan={CAC_BAN} onChonBan={vi.fn()} />)
      await act(async () => {})
      expect([...oChonBan().options].map((o) => [o.value, o.text])).toEqual([
        ['alloy', 'Alloy'],
        ['nova', 'Nova'],
      ])
      expect(oChonBan().value).toBe('alloy')
      expect(oChonBan().disabled).toBe(false)
    })

    it('đang sinh bản mới → ô chọn khoá (bản từng phần luôn thắng lựa chọn)', async () => {
      render(<Player videoId={VIDEO_ID} dubtrack={DUBTRACK} cacBan={CAC_BAN} onChonBan={vi.fn()} dangSinh />)
      await act(async () => {})
      expect(oChonBan().disabled).toBe(true)
    })

    it('bản đang phát là giọng chưa có trên trang (lần sinh đầu của giọng đó) → không có ô chọn, khỏi hiện nhầm tên giọng khác', async () => {
      const dangSinhGiongMoi: Dubtrack = { ...DUBTRACK_MOI, giong: 'echo' }
      render(<Player videoId={VIDEO_ID} dubtrack={dangSinhGiongMoi} cacBan={CAC_BAN} onChonBan={vi.fn()} dangSinh />)
      await act(async () => {})
      expect(screen.queryByTestId('youtube-chon-ban')).toBeNull()
    })

    it('đang nghe mà đổi bản → nạp NGAY bản mới trong cú chọn, toggle vẫn bật; parent đưa bản mới xuống không tắt nó', async () => {
      const onChonBan = vi.fn()
      const { rerender } = render(<Player videoId={VIDEO_ID} dubtrack={DUBTRACK} cacBan={CAC_BAN} onChonBan={onChonBan} />)
      await act(async () => {})
      await batLongTieng()
      const ctxCu = amThanh()
      fetchGia.mockClear()

      await act(async () => {
        fireEvent.change(oChonBan(), { target: { value: 'nova' } })
      })
      expect(onChonBan).toHaveBeenCalledWith('nova')
      expect(ctxCu.close).toHaveBeenCalledTimes(1)
      expect(fetchGia.mock.calls.map((c) => c[0])).toEqual(['/api/files/c'])
      expect(oNghe().checked).toBe(true)

      const ctxMoi = amThanh()
      await act(async () => {
        rerender(<Player videoId={VIDEO_ID} dubtrack={{ ...DUBTRACK_GIONG_KHAC }} cacBan={CAC_BAN} onChonBan={onChonBan} />)
      })
      expect(oNghe().checked).toBe(true)
      expect(ctxMoi.close).not.toHaveBeenCalled()
    })

    it('chưa bật nghe mà đổi bản → chỉ báo lên, không nạp âm', async () => {
      const onChonBan = vi.fn()
      render(<Player videoId={VIDEO_ID} dubtrack={DUBTRACK} cacBan={CAC_BAN} onChonBan={onChonBan} />)
      await act(async () => {})
      await act(async () => {
        fireEvent.change(oChonBan(), { target: { value: 'nova' } })
      })
      expect(onChonBan).toHaveBeenCalledWith('nova')
      expect(fetchGia).not.toHaveBeenCalled()
      expect(oNghe().checked).toBe(false)
    })

    describe('anDieuKhien + dieuKhienRef.chonBan (the host draws the controls)', () => {
      async function dungChu(props: Partial<React.ComponentProps<typeof Player>> = {}) {
        const dieuKhienRef: { current: DieuKhienPlayer | null } = { current: null }
        const onChonBan = vi.fn()
        const onTrangThai = vi.fn()
        const cap = (dubtrack: Dubtrack) => (
          <Player
            videoId={VIDEO_ID}
            dubtrack={dubtrack}
            cacBan={CAC_BAN}
            onChonBan={onChonBan}
            onTrangThai={onTrangThai}
            dieuKhienRef={dieuKhienRef}
            anDieuKhien
            {...props}
          />
        )
        const r = render(cap(DUBTRACK))
        await act(async () => {})
        return { ...r, cap, dieuKhienRef, onChonBan, onTrangThai }
      }

      it('hides the dub controls but keeps the frame and the load chip', async () => {
        const { dieuKhienRef } = await dungChu()
        for (const id of ['youtube-nghe-long-tieng', 'youtube-che-do', 'youtube-chon-ban', 'youtube-am-luong-goc', 'youtube-phat-nen']) {
          expect(screen.queryByTestId(id), id).toBeNull()
        }
        expect(screen.getByTestId('youtube-iframe')).toBeTruthy()
        fetchGia.mockImplementation(() => new Promise(() => {}))
        await act(async () => {
          dieuKhienRef.current?.chonBan('alloy')
        })
        expect(screen.getByTestId('youtube-dang-tai-am')).toBeTruthy()
      })

      it('chonBan(voice) while off loads that dub, reports it, and the parent handing it down keeps it on', async () => {
        vi.useFakeTimers()
        const { dieuKhienRef, onChonBan, onTrangThai, rerender, cap } = await dungChu()
        fetchGia.mockClear()
        await act(async () => {
          dieuKhienRef.current?.chonBan('nova')
        })
        expect(fetchGia.mock.calls.map((c) => c[0])).toEqual(['/api/files/c'])
        expect(onChonBan).toHaveBeenCalledWith('nova')
        const ctxMoi = amThanh()
        await act(async () => {
          rerender(cap({ ...DUBTRACK_GIONG_KHAC }))
        })
        expect(ctxMoi.close).not.toHaveBeenCalled()
        await act(async () => {
          vi.advanceTimersByTime(NHIP_TRANG_THAI_MS)
        })
        expect(onTrangThai).toHaveBeenLastCalledWith(expect.objectContaining({ coLongTieng: true }))
      })

      it('chonBan(null) while on stops the dub', async () => {
        vi.useFakeTimers()
        const { dieuKhienRef, onTrangThai } = await dungChu()
        await act(async () => {
          dieuKhienRef.current?.chonBan('alloy')
        })
        const ctx = amThanh()
        await act(async () => {
          dieuKhienRef.current?.chonBan(null)
        })
        expect(ctx.close).toHaveBeenCalled()
        await act(async () => {
          vi.advanceTimersByTime(NHIP_TRANG_THAI_MS)
        })
        expect(onTrangThai).toHaveBeenLastCalledWith(expect.objectContaining({ coLongTieng: false }))
      })

      it('chonBan before onReady, or with an unknown voice, does nothing', async () => {
        PlayerGia.tuDongSanSang = false
        const { dieuKhienRef, onChonBan } = await dungChu()
        expect(dieuKhienRef.current).toBeNull()
        await act(async () => {
          player().opts.events?.onReady?.()
        })
        expect(dieuKhienRef.current).not.toBeNull()
        await act(async () => {
          dieuKhienRef.current?.chonBan('echo')
        })
        expect(fetchGia).not.toHaveBeenCalled()
        expect(onChonBan).not.toHaveBeenCalled()
      })

      it('chonBan of the dubtrack prop voice works when cacBan does not list it (a partial dub)', async () => {
        const { dieuKhienRef, onChonBan } = await dungChu({ cacBan: [] })
        fetchGia.mockClear()
        await act(async () => {
          dieuKhienRef.current?.chonBan('alloy')
        })
        expect(fetchGia.mock.calls.length).toBeGreaterThan(0)
        expect(onChonBan).toHaveBeenCalledWith('alloy')
        expect(screen.queryByTestId('youtube-dang-tai-am')).toBeNull()
      })

      it('chonBan of the voice already playing does nothing', async () => {
        const { dieuKhienRef, onChonBan } = await dungChu()
        await act(async () => {
          dieuKhienRef.current?.chonBan('alloy')
        })
        const ctx = amThanh()
        fetchGia.mockClear()
        onChonBan.mockClear()
        await act(async () => {
          dieuKhienRef.current?.chonBan('alloy')
        })
        expect(fetchGia).not.toHaveBeenCalled()
        expect(ctx.close).not.toHaveBeenCalled()
        expect(onChonBan).not.toHaveBeenCalled()
      })

      it('a new pick replaces a pending key: nova never handed down, echo playing, nova arriving later stops the dub', async () => {
        const DUBTRACK_ECHO: Dubtrack = {
          ...DUBTRACK_MOI,
          giong: 'echo',
          taoLuc: '2026-09-21T00:00:00.000Z',
          files: [{ id: 'e', url: '/api/files/e', ms: 4_000 }],
        }
        const { dieuKhienRef, rerender, cap } = await dungChu({
          cacBan: [...CAC_BAN, { ten: 'Echo', dubtrack: DUBTRACK_ECHO }],
        })
        await act(async () => {
          dieuKhienRef.current?.chonBan('nova')
        })
        await act(async () => {
          dieuKhienRef.current?.chonBan('echo')
        })
        const ctxEcho = amThanh()
        await act(async () => {
          rerender(cap({ ...DUBTRACK_GIONG_KHAC }))
        })
        expect(ctxEcho.close).toHaveBeenCalled()
      })
    })
  })

  it('cùng một bản lồng tiếng dựng lại (object mới, nội dung y hệt) KHÔNG tắt toggle', async () => {
    const { rerender, onLoiAm } = await dung(DUBTRACK)
    await batLongTieng()

    // `YoutubeBlockUI` dựng lại `Dubtrack` ở mỗi `editor.onChange`, tức mỗi phím
    // gõ trên trang: so sánh theo tham chiếu là tắt lồng tiếng lúc đang nghe.
    await act(async () => {
      rerender(
        <Player
          videoId={VIDEO_ID}
          dubtrack={{ ...DUBTRACK, files: [...DUBTRACK.files], segments: [...DUBTRACK.segments] }}
          onLoiAm={onLoiAm}
        />,
      )
    })

    expect(oNghe().checked).toBe(true)
  })

  it('không lồng tiếng: video chạy → nhịp NHIP_PHU_DE_MS báo chỉ số đoạn theo bảng, đổi đoạn mới báo, dừng → null', async () => {
    vi.useFakeTimers()
    try {
      const nhanDoan = vi.fn()
      huyBus = onDoanDangPhat(nhanDoan)
      render(<Player videoId={VIDEO_ID} dubtrack={null} doan={DOAN} />)
      await act(async () => {})

      // Chưa có onStateChange PLAYING → không nhịp nào chạy.
      player().giay = 1.5
      await act(async () => {
        vi.advanceTimersByTime(NHIP_PHU_DE_MS * 2)
      })
      expect(player().getCurrentTime).not.toHaveBeenCalled()

      await doiTrangThai(TT.PLAYING)
      await act(async () => {
        vi.advanceTimersByTime(NHIP_PHU_DE_MS)
      })
      expect(nhanDoan).toHaveBeenCalledTimes(1)
      expect(nhanDoan).toHaveBeenLastCalledWith(0)

      // Cùng đoạn → không bắn lại.
      player().giay = 2.5
      await act(async () => {
        vi.advanceTimersByTime(NHIP_PHU_DE_MS)
      })
      expect(nhanDoan).toHaveBeenCalledTimes(1)

      // Khoảng trống giữa hai đoạn → null; vào đoạn sau → 1.
      player().giay = 4
      await act(async () => {
        vi.advanceTimersByTime(NHIP_PHU_DE_MS)
      })
      expect(nhanDoan).toHaveBeenLastCalledWith(null)
      player().giay = 6.5
      await act(async () => {
        vi.advanceTimersByTime(NHIP_PHU_DE_MS)
      })
      expect(nhanDoan).toHaveBeenLastCalledWith(1)

      nhanDoan.mockClear()
      await doiTrangThai(TT.PAUSED)
      expect(nhanDoan).toHaveBeenCalledWith(null)
      player().getCurrentTime.mockClear()
      await act(async () => {
        vi.advanceTimersByTime(NHIP_PHU_DE_MS * 2)
      })
      expect(player().getCurrentTime, 'nhịp phụ đề phải nghỉ khi video dừng').not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('đang lồng tiếng: nhịp phụ đề nhường cho dongBo — hàng tới từ segment đang ĐỌC, không từ mốc video trên bảng', async () => {
    vi.useFakeTimers()
    try {
      const nhanDoan = vi.fn()
      huyBus = onDoanDangPhat(nhanDoan)
      // Segment đang đọc ở 1,5 s thuộc hàng nguồn có batDauMs 6000 (hàng sống
      // 1), trong khi mốc video 1,5 s rơi vào hàng 0 của bảng: hai nguồn cho
      // hai đáp án khác nhau, chỉ dongBo được lên bus.
      const lech: Dubtrack = { ...DUBTRACK, segments: [{ ...DUBTRACK.segments[0], batDauMs: 6_000 }] }
      render(<Player videoId={VIDEO_ID} dubtrack={lech} doan={DOAN} />)
      await act(async () => {})
      await doiTrangThai(TT.PLAYING)
      await batLongTieng()

      player().giay = 1.5
      await act(async () => {
        vi.advanceTimersByTime(NHIP_PHU_DE_MS)
      })
      const gia = nhanDoan.mock.calls.map((c) => c[0])
      expect(gia).toContain(1)
      expect(gia).not.toContain(0)
      expect(gia).not.toContain(3)
    } finally {
      vi.useRealTimers()
    }
  })

  it('dừng trước tick đầu tiên → không báo null thừa lên bus', async () => {
    vi.useFakeTimers()
    try {
      const nhanDoan = vi.fn()
      huyBus = onDoanDangPhat(nhanDoan)
      render(<Player videoId={VIDEO_ID} dubtrack={null} doan={DOAN} />)
      await act(async () => {})
      await doiTrangThai(TT.PLAYING)
      await doiTrangThai(TT.PAUSED)
      expect(nhanDoan).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('tắt lồng tiếng trong cùng đoạn → nhịp bảng báo lại chỉ số ngay tick kế (hàng không mất tô)', async () => {
    vi.useFakeTimers()
    try {
      const nhanDoan = vi.fn()
      huyBus = onDoanDangPhat(nhanDoan)
      render(<Player videoId={VIDEO_ID} dubtrack={DUBTRACK} doan={DOAN} />)
      await act(async () => {})
      await doiTrangThai(TT.PLAYING)
      player().giay = 1.5
      await act(async () => {
        vi.advanceTimersByTime(NHIP_PHU_DE_MS)
      })
      expect(nhanDoan).toHaveBeenLastCalledWith(0)

      await batLongTieng()
      await act(async () => {
        vi.advanceTimersByTime(NHIP_PHU_DE_MS)
      })
      // Đang lồng tiếng, `dongBo` báo segment `i: 3` → vẫn là hàng sống 0.
      expect(nhanDoan).toHaveBeenLastCalledWith(0)

      nhanDoan.mockClear()
      await act(async () => {
        fireEvent.click(oNghe())
      })
      expect(nhanDoan).toHaveBeenCalledWith(null)
      await act(async () => {
        vi.advanceTimersByTime(NHIP_PHU_DE_MS)
      })
      expect(nhanDoan).toHaveBeenLastCalledWith(0)
    } finally {
      vi.useRealTimers()
    }
  })

  it('chèn hàng vào bảng SAU khi lồng tiếng → bus vẫn trỏ đúng hàng sống (theo batDauMs, không theo i)', async () => {
    vi.useFakeTimers()
    try {
      const nhanDoan = vi.fn()
      huyBus = onDoanDangPhat(nhanDoan)
      // Một hàng mới chèn lên đầu bảng: "Hello" (batDauMs 1000) là hàng 1.
      const doanSauChen: DoanPhuDe[] = [{ batDauMs: 0, ketThucMs: 900, goc: 'Intro', viet: 'Mở đầu' }, ...DOAN]
      await dung(DUBTRACK, vi.fn(), doanSauChen)
      await batLongTieng()
      player().giay = 1.5
      await act(async () => {
        vi.advanceTimersByTime(50)
      })
      expect(nhanDoan).toHaveBeenLastCalledWith(1)
      expect(nhanDoan).not.toHaveBeenCalledWith(3)
      expect(nhanDoan).not.toHaveBeenCalledWith(0)
    } finally {
      vi.useRealTimers()
    }
  })

  it('manifest cũ không có batDauMs → quy hàng sống theo playStart, không theo i', async () => {
    vi.useFakeTimers()
    try {
      const nhanDoan = vi.fn()
      huyBus = onDoanDangPhat(nhanDoan)
      const cu: Dubtrack = { ...DUBTRACK, segments: DUBTRACK.segments.map(({ batDauMs: _bo, ...seg }) => seg) }
      await dung(cu)
      await batLongTieng()
      player().giay = 6.2 // đoạn thứ hai: playStart 6000 → hàng sống 1
      await act(async () => {
        vi.advanceTimersByTime(50)
      })
      expect(nhanDoan).toHaveBeenLastCalledWith(1)
      expect(nhanDoan).not.toHaveBeenCalledWith(7)
    } finally {
      vi.useRealTimers()
    }
  })

  it('BUFFERING giữa lúc PLAYING (tua, mạng khựng) → khung vẫn nổi; BUFFERING → PAUSED → vẫn nổi (nổi là trạng thái dính)', async () => {
    render(<Player videoId={VIDEO_ID} dubtrack={null} />)
    await act(async () => {})
    act(() => phatGiaoCat(screen.getByTestId('youtube-cho'), false))
    // Đệm trước lần phát đầu tiên chưa phải "đang chạy".
    await doiTrangThai(TT.BUFFERING)
    expect(screen.getByTestId('youtube-hop').dataset.noi).toBeUndefined()
    await doiTrangThai(TT.PLAYING)
    expect(screen.getByTestId('youtube-hop').dataset.noi).toBe('true')
    await doiTrangThai(TT.BUFFERING)
    expect(screen.getByTestId('youtube-hop').dataset.noi).toBe('true')
    await doiTrangThai(TT.PLAYING)
    await doiTrangThai(TT.BUFFERING)
    await doiTrangThai(TT.PAUSED)
    expect(screen.getByTestId('youtube-hop').dataset.noi).toBe('true')
  })

  it('khung nổi khi cuộn qua trong lúc PLAYING; tay kéo chỉ có khi onDoiRong được truyền', async () => {
    const onDoiRong = vi.fn()
    const { rerender } = render(<Player videoId={VIDEO_ID} dubtrack={null} rong={480} onDoiRong={onDoiRong} />)
    await act(async () => {})
    expect(screen.getByTestId('youtube-tay-keo')).toBeInTheDocument()
    expect(screen.getByTestId('youtube-hop').style.width).toBe('480px')

    act(() => phatGiaoCat(screen.getByTestId('youtube-cho'), false))
    expect(screen.getByTestId('youtube-hop').dataset.noi).toBeUndefined()
    await doiTrangThai(TT.PLAYING)
    expect(screen.getByTestId('youtube-hop').dataset.noi).toBe('true')
    // Dừng video KHÔNG kéo khung về: chỉ × hoặc cuộn về chỗ video (KhungVideo.test).
    await doiTrangThai(TT.PAUSED)
    expect(screen.getByTestId('youtube-hop').dataset.noi).toBe('true')

    rerender(<Player videoId={VIDEO_ID} dubtrack={null} />)
    expect(screen.queryByTestId('youtube-tay-keo')).toBeNull()
  })

  describe('original-track level slider ("Tiếng gốc")', () => {
    beforeEach(() => {
      localStorage.clear()
      vi.useFakeTimers()
    })

    function oAmGoc(): HTMLInputElement {
      return screen.getByLabelText('Tiếng gốc') as HTMLInputElement
    }

    it('shown beside the toggle with the stored level; absent storage → 0', async () => {
      await dung(DUBTRACK)
      expect(oAmGoc().value).toBe('0')
      expect(oAmGoc()).toHaveAttribute('data-testid', 'youtube-am-luong-goc')
    })

    it('stored 40 → a segment ducks the original to 40, and the gap keeps it there', async () => {
      localStorage.setItem('youtube.amLuongGoc', '40')
      await dung(DUBTRACK)
      expect(oAmGoc().value).toBe('40')
      await batLongTieng()
      player().giay = 1.5
      await nhip()
      await nhip(250)
      expect(player().setVolume).toHaveBeenLastCalledWith(40)
      // The next segment starts at 6 s: a 3 s gap, and the original still stays at the slider level.
      player().giay = 3
      await nhip()
      await nhip(250)
      expect(player().setVolume).toHaveBeenLastCalledWith(40)
    })

    it('moving the slider writes storage; while a segment is ducked the new level applies at once', async () => {
      await dung(DUBTRACK)
      await batLongTieng()
      player().giay = 1.5
      await nhip()
      await nhip(250)
      expect(player().setVolume).toHaveBeenLastCalledWith(0)
      await act(async () => {
        fireEvent.change(oAmGoc(), { target: { value: '30' } })
      })
      expect(localStorage.getItem('youtube.amLuongGoc')).toBe('30')
      expect(player().setVolume).toHaveBeenLastCalledWith(30)
    })

    it('moving the slider mid-fade cancels the fade: the new level is the last one set', async () => {
      await dung(DUBTRACK)
      await batLongTieng()
      player().giay = 1.5
      await nhip()
      await nhip(100)
      await act(async () => {
        fireEvent.change(oAmGoc(), { target: { value: '30' } })
      })
      await nhip(250)
      expect(player().setVolume).toHaveBeenLastCalledWith(30)
    })

    it('moving the slider between segments does not touch the original volume', async () => {
      await dung(DUBTRACK)
      await batLongTieng()
      player().setVolume.mockClear()
      await act(async () => {
        fireEvent.change(oAmGoc(), { target: { value: '30' } })
      })
      expect(player().setVolume).not.toHaveBeenCalled()
    })

    it('history view (laBanXem) has no slider', async () => {
      await dung(DUBTRACK, vi.fn(), DOAN, true)
      expect(screen.queryByLabelText('Tiếng gốc')).toBeNull()
    })
  })

  describe('video rate (tocDoVideo, viewer rate)', () => {
    beforeEach(() => {
      vi.useFakeTimers()
    })

    it('viewer at 1.5x: a late tick where the video drifts 1.5 × the audio clock is not a seek (layTocDo wired)', async () => {
      await dung(DUBTRACK_DAI)
      await baoTocDo(1.5)
      await batLongTieng()
      player().giay = 1.1
      await nhip()
      expect(amThanh().daTao).toHaveLength(1)
      // Clock +4 s, video +6 s: a 2 s jump read at 1x, none at 1.5x.
      player().giay = 7.1
      amThanh().currentTime += 4
      await nhip()
      expect(amThanh().daTao).toHaveLength(1)
      expect(amThanh().daTao[0].stop).not.toHaveBeenCalled()
    })

    it('a viewer rate set before ready (no event) is read at onReady: no slowdown at 1.5x', async () => {
      PlayerGia.tuDongSanSang = false
      PlayerGia.tocDoBanDau = 1.5
      await dung(DUBTRACK_CHAM)
      await act(async () => {
        player().opts.events?.onReady?.()
      })
      await batLongTieng()
      player().giay = 1
      await nhip()
      expect(player().setPlaybackRate).not.toHaveBeenCalled()
    })

    it('slowed segment → setPlaybackRate(0.75) and the clip plays its full 2 s; the gap after it restores 1', async () => {
      await dung(DUBTRACK_CHAM)
      await batLongTieng()
      player().giay = 1
      await nhip()
      expect(player().setPlaybackRate.mock.calls).toEqual([[0.75]])
      expect(amThanh().daTao[0].start).toHaveBeenCalledWith(0, 0, 2)
      player().giay = 2.6
      await nhip()
      expect(player().setPlaybackRate.mock.calls).toEqual([[0.75], [1]])
    })

    it('seek into the middle of a slowed segment → audio offset (t − playStart) / 0.75', async () => {
      await dung(DUBTRACK_CHAM)
      await batLongTieng()
      player().giay = 1.75
      await nhip()
      expect(amThanh().daTao[0].start).toHaveBeenCalledWith(0, 1, 1)
    })

    it('odd 0.88 is asked as YouTube’s 0.85 step, and the clip is mapped with 0.85', async () => {
      await dung({ ...DUBTRACK_CHAM, segments: [{ ...DUBTRACK_CHAM.segments[0], tocDoVideo: 0.88, playDur: 1_760 }] })
      await batLongTieng()
      player().giay = 1.85
      await nhip()
      expect(player().setPlaybackRate.mock.calls).toEqual([[0.85]])
      expect(amThanh().daTao[0].start).toHaveBeenCalledWith(0, expect.closeTo(1), expect.closeTo(1))
      // The read-back after the echo matches: no refusal, the slowdown stays.
      await nhip(600)
      expect(player().setPlaybackRate.mock.calls).toEqual([[0.85]])
    })

    it('our own rate echo (arriving a few ms later) is not a viewer change: leaving still restores 1', async () => {
      await dung(DUBTRACK_CHAM)
      await batLongTieng()
      player().giay = 1
      await nhip()
      await nhip()
      expect(player().tocDo).toBe(0.75)
      player().giay = 2.6
      await nhip()
      expect(player().setPlaybackRate.mock.calls).toEqual([[0.75], [1]])
      // Taken for a viewer change, the echo would have resynced the clip.
      expect(amThanh().daTao).toHaveLength(1)
    })

    it('an echo off by less than 0.01 is still ours', async () => {
      PlayerGia.lechTocDo = 0.004
      await dung(DUBTRACK_CHAM)
      await batLongTieng()
      player().giay = 1
      await nhip()
      player().giay = 2.6
      await nhip()
      expect(player().setPlaybackRate.mock.calls).toEqual([[0.75], [1]])
    })

    it('viewer picks 1 in the YouTube menu while we hold 0.75 → viewer change: 0.75 asked again, no rewind', async () => {
      await dung(DUBTRACK_CHAM)
      await batLongTieng()
      player().giay = 1
      await nhip()
      await baoTocDo(1)
      player().giay = 1.3
      await nhip()
      expect(amThanh().daTao).toHaveLength(1)
      expect(amThanh().daTao[0].stop).not.toHaveBeenCalled()
      expect(player().setPlaybackRate.mock.calls).toEqual([[0.75], [0.75]])
    })

    it('two of our sets whose echoes arrive late are both ours: the viewer rate stays 1 and the slowdown still applies', async () => {
      PlayerGia.treTocDoMs = 1_000
      await dung(DUBTRACK_CHAM)
      await batLongTieng()
      player().giay = 1
      await nhip()
      player().giay = 2.6
      await nhip()
      await nhip(1_000)
      player().giay = 6
      await nhip()
      expect(player().setPlaybackRate.mock.calls).toEqual([[0.75], [1], [0.75]])
    })

    it('an event carrying our value more than 2.5 s after our set (its echo long consumed) counts as the viewer', async () => {
      await dung(DUBTRACK_CHAM)
      await batLongTieng()
      player().giay = 1
      await nhip()
      await nhip(2_600)
      await baoTocDo(0.75)
      player().giay = 6
      await nhip()
      // Viewer rate is now 0.75 (not 1): the second segment is not slowed.
      expect(player().setPlaybackRate.mock.calls).toEqual([[0.75]])
    })

    it('viewer at 1.5x → tocDoVideo ignored, no setPlaybackRate, and the clip plays to its end past its window', async () => {
      await dung(DUBTRACK_CHAM)
      await baoTocDo(1.5)
      await batLongTieng()
      player().giay = 1.3
      await nhip()
      expect(player().setPlaybackRate).not.toHaveBeenCalled()
      expect(amThanh().daTao[0].start).toHaveBeenCalledWith(0, expect.closeTo(0.3), expect.closeTo(1.7))
    })

    it('rate refused (read-back differs after the echo window) → the segment plays on at 1, warns once', async () => {
      PlayerGia.nhanTocDo = (r) => r === 1
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
      try {
        await dung(DUBTRACK_CHAM)
        await batLongTieng()
        player().giay = 1.3
        await nhip()
        expect(amThanh().daTao[0].start).toHaveBeenCalledWith(0, expect.closeTo(0.4), expect.closeTo(1.6))
        await nhip(500)
        await nhip()
        // Restored to 1 without restarting the clip.
        expect(player().setPlaybackRate.mock.calls).toEqual([[0.75], [1]])
        expect(amThanh().daTao).toHaveLength(1)
        player().giay = 6
        await nhip()
        await nhip(500)
        await nhip()
        expect(player().setPlaybackRate.mock.calls).toEqual([[0.75], [1], [0.75], [1]])
        expect(warn).toHaveBeenCalledTimes(1)
      } finally {
        warn.mockRestore()
      }
    })

    it('setPlaybackRate throws → logged, the segment plays 1:1, the player keeps going', async () => {
      const err = vi.spyOn(console, 'error').mockImplementation(() => {})
      try {
        await dung(DUBTRACK_CHAM)
        player().setPlaybackRate.mockImplementation(() => {
          throw new Error('iframe gone')
        })
        await batLongTieng()
        player().giay = 1.3
        await nhip()
        expect(amThanh().daTao[0].start).toHaveBeenCalledWith(0, expect.closeTo(0.3), expect.closeTo(1.7))
        expect(err).toHaveBeenCalledWith('[youtube] dubbing: setPlaybackRate threw', expect.any(Error))
      } finally {
        err.mockRestore()
      }
    })

    it('pause inside a slowed segment restores 1; play again re-applies 0.75', async () => {
      await dung(DUBTRACK_CHAM)
      await batLongTieng()
      player().giay = 1
      await nhip()
      await doiTrangThai(TT.PAUSED)
      expect(player().setPlaybackRate).toHaveBeenLastCalledWith(1)
      await nhip()
      await doiTrangThai(TT.PLAYING)
      await nhip()
      expect(player().setPlaybackRate.mock.calls).toEqual([[0.75], [1], [0.75]])
    })

    it('mini player (khung nổi) is the same Player: the slowdown still applies while floating', async () => {
      await dung(DUBTRACK_CHAM)
      act(() => phatGiaoCat(screen.getByTestId('youtube-cho'), false))
      await doiTrangThai(TT.PLAYING)
      expect(screen.getByTestId('youtube-hop').dataset.noi).toBe('true')
      await batLongTieng()
      player().giay = 1
      await nhip()
      expect(player().setPlaybackRate).toHaveBeenCalledWith(0.75)
    })

    it('unmount inside a slowed segment → rate 1 restored before the player is destroyed', async () => {
      const { unmount } = await dung(DUBTRACK_CHAM)
      await batLongTieng()
      player().giay = 1
      await nhip()
      const p = player()
      unmount()
      expect(p.setPlaybackRate).toHaveBeenLastCalledWith(1)
      expect(p.setPlaybackRate.mock.invocationCallOrder.at(-1)).toBeLessThan(p.destroy.mock.invocationCallOrder[0])
    })
  })

  describe('laBanXem — bản xem lịch sử phiên bản', () => {
    it('ẩn toggle "Nghe lồng tiếng" dù có dubtrack', async () => {
      await dung(DUBTRACK, vi.fn(), DOAN, true)
      expect(screen.queryByTestId('youtube-nghe-long-tieng')).toBeNull()
    })

    it('KHÔNG đăng ký nghe yeuCauSeek: một cú seek từ trang sống không tua video của bản xem', async () => {
      await dung(DUBTRACK, vi.fn(), DOAN, true)
      act(() => {
        yeuCauSeek(4_200)
      })
      expect(player().seekTo).not.toHaveBeenCalled()
    })

    it('KHÔNG báo hàng đang đọc lên bus: video của bản xem chạy không tô hàng ở trang sống', async () => {
      vi.useFakeTimers()
      try {
        const nhanDoan = vi.fn()
        huyBus = onDoanDangPhat(nhanDoan)
        render(<Player videoId={VIDEO_ID} dubtrack={null} doan={DOAN} laBanXem />)
        await act(async () => {})
        await doiTrangThai(TT.PLAYING)
        player().giay = 1.5
        await act(async () => {
          vi.advanceTimersByTime(NHIP_PHU_DE_MS)
        })
        expect(nhanDoan).not.toHaveBeenCalled()
      } finally {
        vi.useRealTimers()
      }
    })

    it('unmount của bản xem KHÔNG xoá highlight của trang sống (baoDoanDangPhat(null) bị chặn)', async () => {
      const nhanDoan = vi.fn()
      huyBus = onDoanDangPhat(nhanDoan)
      const { unmount } = await dung(DUBTRACK, vi.fn(), DOAN, true)
      nhanDoan.mockClear()
      unmount()
      expect(nhanDoan).not.toHaveBeenCalled()
    })
  })
  describe('tienDo — bản lồng tiếng từng phần', () => {
    it('nhãn toggle có "đang sinh… X/Y câu" chỉ khi tienDo khác null', async () => {
      const { rerender } = render(<Player videoId={VIDEO_ID} dubtrack={DUBTRACK} doan={DOAN} tienDo={{ xong: 1, tong: 3 }} dangSinh />)
      await act(async () => {})
      expect(oNghe().closest('label')?.textContent).toContain('đang sinh… 1/3 câu')
      rerender(<Player videoId={VIDEO_ID} dubtrack={DUBTRACK} doan={DOAN} tienDo={null} />)
      expect(oNghe().closest('label')?.textContent).not.toContain('đang sinh')
    })
  })

  describe('progressive dub — lazy sprites, extend in place, wait for late audio', () => {
    /** The partial manifest a running task hands over: only the first chunk. `DUBTRACK` extends it. */
    const DUBTRACK_TAM: Dubtrack = { ...DUBTRACK, files: [DUBTRACK.files[0]], segments: [DUBTRACK.segments[0]] }

    /** Holds the decode of sprite `b` (told apart by its byte length) until the returned function runs. */
    function giuGiaiMaFileB(): () => Promise<void> {
      let tha: (() => void) | null = null
      fetchGia.mockImplementation(async (url: string) => ({
        ok: true,
        status: 200,
        arrayBuffer: async () => new ArrayBuffer(url.endsWith('/b') ? 16 : 8),
      }))
      class AudioContextGiu extends AudioContextGia {
        // Optional only to stay assignable to the base fake's zero-argument mock.
        decodeAudioData = vi.fn((bytes?: ArrayBuffer) =>
          bytes?.byteLength === 16
            ? new Promise<AudioBuffer>((r) => {
                tha = () => r({ duration: 1 } as unknown as AudioBuffer)
              })
            : Promise.resolve({ duration: 1 } as unknown as AudioBuffer),
        )
      }
      vi.stubGlobal('AudioContext', AudioContextGiu)
      return async () => {
        await act(async () => {
          tha?.()
          for (let i = 0; i < 10; i++) await Promise.resolve()
        })
      }
    }

    function chipCho(): HTMLElement | null {
      return screen.queryByTestId('youtube-cho-am')
    }

    beforeEach(() => {
      vi.useFakeTimers()
    })

    it('starts without waiting for every sprite; reaching a segment whose sprite is decoding pauses with the chip, decode → resume', async () => {
      const thaB = giuGiaiMaFileB()
      await dung(DUBTRACK)
      await batLongTieng()
      // The first sprite is ready: the loading chip goes even though sprite b is still decoding.
      expect(screen.queryByTestId('youtube-dang-tai-am')).toBeNull()

      player().giay = 1.5
      await nhip()
      expect(amThanh().daTao).toHaveLength(1)

      player().giay = 5.8
      await nhip()
      expect(player().pauseVideo).toHaveBeenCalledTimes(1)
      expect(chipCho()).toHaveTextContent('Đang chờ lồng tiếng…')
      await doiTrangThai(TT.PAUSED)

      await thaB()
      await nhip()
      expect(player().playVideo).toHaveBeenCalledTimes(1)
      expect(chipCho()).toBeNull()

      await doiTrangThai(TT.PLAYING)
      player().giay = 6.1
      await nhip()
      expect(amThanh().daTao).toHaveLength(2)
      expect(amThanh().daTao[1].start).toHaveBeenCalledWith(0, 0.6, 1.4)
    })

    it('our pause during a wait is not the viewer pause: the duck, the highlight and the tick stay', async () => {
      const thaB = giuGiaiMaFileB()
      const nhanDoan = vi.fn()
      huyBus = onDoanDangPhat(nhanDoan)
      await dung(DUBTRACK)
      await batLongTieng()
      player().giay = 1.5
      await nhip()
      await nhip(250)
      expect(player().setVolume).toHaveBeenLastCalledWith(0)

      player().giay = 5.8
      await nhip()
      player().setVolume.mockClear()
      nhanDoan.mockClear()
      await doiTrangThai(TT.PAUSED)
      player().getCurrentTime.mockClear()
      await nhip(300)

      expect(player().setVolume).not.toHaveBeenCalledWith(100)
      expect(nhanDoan).not.toHaveBeenCalledWith(null)
      expect(player().getCurrentTime, 'the tick must keep running to notice the audio').toHaveBeenCalled()
      expect(oNghe().checked).toBe(true)
      expect(chipCho()).not.toBeNull()
      await thaB()
    })

    it('the viewer presses play during a wait → chip gone, the late audio does not call playVideo', async () => {
      const thaB = giuGiaiMaFileB()
      await dung(DUBTRACK)
      await batLongTieng()
      player().giay = 5.8
      await nhip()
      await doiTrangThai(TT.PAUSED)

      await doiTrangThai(TT.PLAYING)
      expect(chipCho()).toBeNull()

      await thaB()
      await nhip()
      expect(player().playVideo).not.toHaveBeenCalled()
      expect(player().pauseVideo).toHaveBeenCalledTimes(1)
    })

    it('the viewer pauses during a wait → chip gone, the late audio does not resume the video', async () => {
      const thaB = giuGiaiMaFileB()
      await dung(DUBTRACK)
      await batLongTieng()
      player().giay = 5.8
      await nhip()
      await doiTrangThai(TT.PAUSED) // ours
      await doiTrangThai(TT.PAUSED) // the viewer's

      expect(chipCho()).toBeNull()
      await thaB()
      await nhip(300)
      expect(player().playVideo).not.toHaveBeenCalled()
      expect(oNghe().checked).toBe(true)
    })

    it('a wait past CHO_TOI_DA_MS is abandoned: resume, "bỏ qua" chip for 4 s', async () => {
      giuGiaiMaFileB()
      await dung(DUBTRACK)
      await batLongTieng()
      player().giay = 5.8
      await nhip()
      await doiTrangThai(TT.PAUSED)

      await nhip(20_050)
      expect(player().playVideo).toHaveBeenCalledTimes(1)
      expect(chipCho()).toHaveTextContent('Lồng tiếng chậm, đang bỏ qua đoạn này')
      await nhip(3_900)
      expect(chipCho()).not.toBeNull()
      await nhip(200)
      expect(chipCho()).toBeNull()
    })

    it('unmount while the "bỏ qua" chip is up leaves no timer behind', async () => {
      giuGiaiMaFileB()
      const { unmount } = await dung(DUBTRACK)
      await batLongTieng()
      player().giay = 5.8
      await nhip()
      await doiTrangThai(TT.PAUSED)
      await nhip(20_050)
      expect(chipCho()).not.toBeNull()

      unmount()
      expect(vi.getTimerCount()).toBe(0)
    })

    it('dieuKhienRef.tamDung during a wait (review overlay opens) drops the wait: the late audio does not play the video under the overlay', async () => {
      const thaB = giuGiaiMaFileB()
      const dieuKhienRef: { current: DieuKhienPlayer | null } = { current: null }
      render(<Player videoId={VIDEO_ID} dubtrack={DUBTRACK} doan={DOAN} dieuKhienRef={dieuKhienRef} />)
      await act(async () => {})
      await batLongTieng()
      player().giay = 5.8
      await nhip()
      await doiTrangThai(TT.PAUSED)

      // The video is already paused: YouTube raises no PAUSED for this call.
      await act(async () => dieuKhienRef.current?.tamDung())
      expect(chipCho()).toBeNull()
      await thaB()
      player().giay = 6.1
      await nhip(300)
      expect(player().playVideo).not.toHaveBeenCalled()
      expect(amThanh().daTao, 'no clip over a paused video').toHaveLength(0)
    })

    it('turning the dub off during a wait resumes the video we paused and clears the chip', async () => {
      giuGiaiMaFileB()
      await dung(DUBTRACK)
      await batLongTieng()
      player().giay = 5.8
      await nhip()
      await doiTrangThai(TT.PAUSED)

      await act(async () => {
        fireEvent.click(oNghe())
      })
      expect(oNghe().checked).toBe(false)
      expect(player().playVideo).toHaveBeenCalledTimes(1)
      expect(chipCho()).toBeNull()
    })

    it('BUFFERING right after our resume keeps the duck and highlight (no stop path)', async () => {
      const thaB = giuGiaiMaFileB()
      const nhanDoan = vi.fn()
      huyBus = onDoanDangPhat(nhanDoan)
      await dung(DUBTRACK)
      await batLongTieng()
      player().giay = 1.5
      await nhip()
      await nhip(250)
      player().giay = 5.8
      await nhip()
      await doiTrangThai(TT.PAUSED)
      await thaB()
      await nhip()
      expect(player().playVideo).toHaveBeenCalledTimes(1)

      player().setVolume.mockClear()
      nhanDoan.mockClear()
      await doiTrangThai(TT.BUFFERING)
      await nhip(300)
      expect(player().setVolume).not.toHaveBeenCalledWith(100)
      expect(nhanDoan).not.toHaveBeenCalledWith(null)
      await doiTrangThai(TT.PLAYING)
    })

    it('a manifest that extends the playing one → no stop, the running clip is not restarted, the new segment plays when reached', async () => {
      const { rerender } = render(<Player videoId={VIDEO_ID} dubtrack={DUBTRACK_TAM} doan={DOAN} dangSinh />)
      await act(async () => {})
      await batLongTieng()
      player().giay = 1.5
      await nhip()
      const ctx = amThanh()
      const nguon0 = ctx.daTao[0]
      expect(fetchGia.mock.calls.map((c) => c[0])).toEqual(['/api/files/a'])

      await act(async () => {
        rerender(<Player videoId={VIDEO_ID} dubtrack={DUBTRACK} doan={DOAN} dangSinh />)
      })
      expect(oNghe().checked).toBe(true)
      expect(ctx.close).not.toHaveBeenCalled()
      expect(nguon0.stop).not.toHaveBeenCalled()
      expect(fetchGia.mock.calls.map((c) => c[0])).toEqual(['/api/files/a', '/api/files/b'])

      player().giay = 1.55
      await nhip()
      expect(ctx.daTao).toHaveLength(1)
      player().giay = 6.1
      await nhip()
      expect(ctx.daTao).toHaveLength(2)
      expect(ctx.daTao[1].start).toHaveBeenCalledWith(0, 0.6, 1.4)
    })

    it('/xong lands while waiting for the next chunk: the page block extends the partial, the dub stays on and the wait resolves', async () => {
      const { rerender } = render(<Player videoId={VIDEO_ID} dubtrack={DUBTRACK_TAM} doan={DOAN} dangSinh />)
      await act(async () => {})
      await batLongTieng()
      player().giay = 2.9
      await nhip()
      player().giay = 3.1
      await nhip()
      expect(player().pauseVideo, 'past the last segment while generating → wait').toHaveBeenCalledTimes(1)
      expect(chipCho()).not.toBeNull()
      await doiTrangThai(TT.PAUSED)

      await act(async () => {
        rerender(<Player videoId={VIDEO_ID} dubtrack={DUBTRACK} doan={DOAN} dangSinh={false} />)
      })
      await nhip()
      expect(oNghe().checked).toBe(true)
      expect(player().playVideo).toHaveBeenCalledTimes(1)
      expect(chipCho()).toBeNull()
    })

    /** Fetches of the urls in `giu` stay pending until `tha(url, status)` settles the oldest one; others answer 200. */
    function giuTai(...urls: string[]) {
      const giu = new Set(urls)
      const cho = new Map<string, ((r: Awaited<ReturnType<typeof fetchGia>>) => void)[]>()
      const traLoi = (status: number) => ({ ok: status === 200, status, arrayBuffer: async () => new ArrayBuffer(8) })
      fetchGia.mockImplementation((url: string) => {
        if (!giu.has(url)) return Promise.resolve(traLoi(200))
        return new Promise((r) => {
          cho.set(url, [...(cho.get(url) ?? []), r])
        })
      })
      const tha = async (url: string, status = 200) => {
        await act(async () => {
          cho.get(url)!.shift()!(traLoi(status))
          for (let i = 0; i < 10; i++) await Promise.resolve()
        })
      }
      return { giu, tha }
    }

    // The wait must end on a failed sprite, not sit until CHO_TOI_DA_MS.
    it('the awaited sprite fails twice (500) → the wait ends at once, the segment is skipped, the dub stays on', async () => {
      const { tha } = giuTai('/api/files/b')
      await dung(DUBTRACK)
      await batLongTieng()
      player().giay = 5.8
      await nhip()
      expect(chipCho()).not.toBeNull()
      await doiTrangThai(TT.PAUSED)

      await tha('/api/files/b', 500)
      await tha('/api/files/b', 500)
      await nhip()
      expect(player().playVideo).toHaveBeenCalledTimes(1)
      expect(chipCho()).toBeNull()
      expect(oNghe().checked).toBe(true)

      await doiTrangThai(TT.PLAYING)
      player().giay = 6.1
      await nhip()
      expect(amThanh().daTao, 'the failed sprite has no clip to play').toHaveLength(0)
      expect(player().pauseVideo, 'no second wait for the same segment').toHaveBeenCalledTimes(1)
    })

    it('the awaited sprite answers 404 → the dub turns off and the video we paused resumes (no stuck pause)', async () => {
      const { tha } = giuTai('/api/files/b')
      await dung(DUBTRACK)
      await batLongTieng()
      player().giay = 5.8
      await nhip()
      await doiTrangThai(TT.PAUSED)

      await tha('/api/files/b', 404)
      await nhip()
      expect(oNghe().checked).toBe(false)
      expect(player().playVideo).toHaveBeenCalledTimes(1)
      expect(chipCho()).toBeNull()
    })

    it('seeking back into an evicted sprite refetches it and waits for it, then plays the clip from the seek point', async () => {
      const XA: Dubtrack = {
        ...DUBTRACK,
        segments: [DUBTRACK.segments[0], { ...DUBTRACK.segments[1], playStart: 90_000, batDauMs: 90_000 }],
      }
      const { giu, tha } = giuTai()
      await dung(XA)
      await batLongTieng()
      player().giay = 1.5
      await nhip()
      expect(amThanh().daTao).toHaveLength(1)

      // 90 s: sprite a ends at 3 s, more than GIU_SAU_MS behind → dropped.
      player().giay = 90.2
      await nhip()
      giu.add('/api/files/a')
      player().giay = 1.5
      await nhip()
      expect(fetchGia.mock.calls.filter((c) => c[0] === '/api/files/a')).toHaveLength(2)
      expect(player().pauseVideo, 'wait, not skip').toHaveBeenCalledTimes(1)
      expect(chipCho()).not.toBeNull()
      await doiTrangThai(TT.PAUSED)

      await tha('/api/files/a')
      await nhip()
      expect(player().playVideo).toHaveBeenCalledTimes(1)
      expect(chipCho()).toBeNull()
      await doiTrangThai(TT.PLAYING)
      await nhip()
      const clips = amThanh().daTao
      expect(clips.at(-1)!.start).toHaveBeenCalledWith(0, expect.closeTo(0.5, 1), expect.any(Number))
    })
  })
})
