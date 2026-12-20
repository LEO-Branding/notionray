import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import Player, { NHIP_TRANG_THAI_MS, type DieuKhienPlayer, type PlayerProps } from './Player'
import type { Dubtrack } from './youtubeModel'
import * as bus from './youtubeBus'
import { yeuCauSeek } from './youtubeBus'
import { baoTrangThai, dangKyDieuKhien, dong, giao } from './phatNen'
import { caiIntersectionObserverGia, goIntersectionObserverGia } from '../../../test/intersectionObserverGia'
import { AudioContextGia, PlayerGia, TT, fetchGia, ytGia } from '../../../test/youtubePlayerGia'
import type { TrangThaiPlayer } from './phatNen'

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

function player(): PlayerGia {
  const p = PlayerGia.moiNhat
  if (p === null) throw new Error('no YT.Player built')
  return p
}

function amThanh(): AudioContextGia {
  const c = AudioContextGia.moiNhat
  if (c === null) throw new Error('no AudioContext built')
  return c
}

async function dung(props: Partial<PlayerProps> = {}) {
  const r = render(<Player videoId={VIDEO_ID} dubtrack={DUBTRACK} {...props} />)
  // `napYtApi` resolves in a microtask, so the player exists only after this flush.
  await act(async () => {})
  return r
}

async function nhip(ms: number) {
  await act(async () => {
    vi.advanceTimersByTime(ms)
  })
}

async function doiTrangThai(tt: number) {
  const fn = player().opts.events?.onStateChange
  if (fn === undefined) throw new Error('onStateChange not registered')
  player().trangThai = tt
  await act(async () => {
    fn({ data: tt })
  })
}

describe('Player background mode', () => {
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
    vi.stubGlobal('fetch', fetchGia)
    vi.stubGlobal('AudioContext', AudioContextGia)
    caiIntersectionObserverGia()
    localStorage.clear()
  })

  afterEach(() => {
    dong()
    dangKyDieuKhien(null)
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    goIntersectionObserverGia()
    vi.useRealTimers()
  })

  it('batDauMs tua sau onReady, playerVars vẫn chỉ { rel: 0 }', async () => {
    await dung({ batDauMs: 12_500, tuPhat: true })

    expect(player().seekTo).toHaveBeenCalledWith(12.5, true)
    expect(player().opts.playerVars).toEqual({ rel: 0 })
  })

  it('batDauMs không có tuPhat vẫn tua nhưng không phát', async () => {
    await dung({ batDauMs: 12_500 })

    expect(player().seekTo).toHaveBeenCalledWith(12.5, true)
    expect(player().playVideo).not.toHaveBeenCalled()
    expect(AudioContextGia.moiNhat).toBeNull()
  })

  it('tuPhat phát và bật lồng tiếng', async () => {
    await dung({ tuPhat: true })

    expect(player().playVideo).toHaveBeenCalled()
    expect(AudioContextGia.moiNhat).not.toBeNull()
    expect(screen.getByTestId('youtube-nghe-long-tieng')).toBeChecked()
  })

  it('tuPhat không bật lồng tiếng khi bản dub còn đang sinh', async () => {
    await dung({ tuPhat: true, dangSinh: true })

    expect(player().playVideo).toHaveBeenCalled()
    expect(AudioContextGia.moiNhat).toBeNull()
  })

  describe('amBiChan', () => {
    it('true khi AudioContext suspended; false sau phat() và PLAYING với context chạy', async () => {
      vi.useFakeTimers()
      class SuspendedAudio extends AudioContextGia {
        state = 'suspended'
      }
      vi.stubGlobal('AudioContext', SuspendedAudio)
      const ref: { current: DieuKhienPlayer | null } = { current: null }
      const onTrangThai = vi.fn<(t: TrangThaiPlayer) => void>()
      await dung({ tuPhat: true, dieuKhienRef: ref, onTrangThai })
      await nhip(NHIP_TRANG_THAI_MS)

      expect(onTrangThai).toHaveBeenLastCalledWith(expect.objectContaining({ amBiChan: true }))

      player().playVideo.mockClear()
      await act(async () => {
        ref.current?.phat()
      })
      expect(amThanh().resume).toHaveBeenCalled()
      expect(player().playVideo).toHaveBeenCalledTimes(1)
      await doiTrangThai(TT.PLAYING)

      expect(onTrangThai).toHaveBeenLastCalledWith(expect.objectContaining({ amBiChan: false }))
    })

    it('true khi 1500 ms sau playVideo lúc ready video không PLAYING cũng không BUFFERING', async () => {
      vi.useFakeTimers()
      const onTrangThai = vi.fn<(t: TrangThaiPlayer) => void>()
      await dung({ tuPhat: true, dubtrack: null, onTrangThai })
      player().trangThai = TT.PAUSED
      await nhip(1_499)
      expect(onTrangThai).toHaveBeenLastCalledWith(expect.objectContaining({ amBiChan: false }))
      await nhip(1)

      expect(onTrangThai).toHaveBeenLastCalledWith(expect.objectContaining({ amBiChan: true }))
    })

    it('không có tuPhat thì luôn false', async () => {
      vi.useFakeTimers()
      const onTrangThai = vi.fn<(t: TrangThaiPlayer) => void>()
      await dung({ dubtrack: null, onTrangThai })
      player().trangThai = TT.PAUSED
      await nhip(2_000)

      expect(onTrangThai).toHaveBeenLastCalledWith(expect.objectContaining({ amBiChan: false }))
    })
  })

  describe('onTrangThai nhịp 250ms', () => {
    it('báo trạng thái mỗi 250 ms và ngay sau mỗi lần đổi trạng thái YT', async () => {
      vi.useFakeTimers()
      const onTrangThai = vi.fn<(t: TrangThaiPlayer) => void>()
      await dung({ dubtrack: null, onTrangThai })
      player().giay = 3.5
      player().thoiLuong = 120

      await nhip(NHIP_TRANG_THAI_MS)
      expect(onTrangThai).toHaveBeenCalledTimes(1)
      expect(onTrangThai).toHaveBeenLastCalledWith({
        dangChay: true,
        thoiGianMs: 3_500,
        thoiLuongMs: 120_000,
        coLongTieng: false,
        amBiChan: false,
      })
      await nhip(NHIP_TRANG_THAI_MS)
      expect(onTrangThai).toHaveBeenCalledTimes(2)

      await doiTrangThai(TT.PAUSED)
      expect(onTrangThai).toHaveBeenCalledTimes(3)
      expect(onTrangThai).toHaveBeenLastCalledWith(expect.objectContaining({ dangChay: false }))
    })

    it('không báo trước khi ready, không báo khi không có prop', async () => {
      vi.useFakeTimers()
      PlayerGia.tuDongSanSang = false
      const onTrangThai = vi.fn<(t: TrangThaiPlayer) => void>()
      await dung({ dubtrack: null, onTrangThai })
      await nhip(1_000)
      expect(onTrangThai).not.toHaveBeenCalled()
    })

    it('không có prop thì không gọi getDuration', async () => {
      vi.useFakeTimers()
      await dung({ dubtrack: null })
      await nhip(1_000)
      expect(player().getDuration).not.toHaveBeenCalled()
    })

    it('dừng khi unmount', async () => {
      vi.useFakeTimers()
      const onTrangThai = vi.fn<(t: TrangThaiPlayer) => void>()
      const r = await dung({ dubtrack: null, onTrangThai })
      r.unmount()
      await nhip(1_000)
      expect(onTrangThai).not.toHaveBeenCalled()
    })

    it('coLongTieng theo toggle', async () => {
      vi.useFakeTimers()
      const onTrangThai = vi.fn<(t: TrangThaiPlayer) => void>()
      await dung({ onTrangThai })
      await act(async () => {
        fireEvent.click(screen.getByTestId('youtube-nghe-long-tieng'))
      })
      await nhip(NHIP_TRANG_THAI_MS)
      expect(onTrangThai).toHaveBeenLastCalledWith(expect.objectContaining({ coLongTieng: true }))
    })
  })

  it('datAmLuongGoc ghi localStorage và áp âm lượng như thanh trượt', async () => {
    const ref: { current: DieuKhienPlayer | null } = { current: null }
    await dung({ dieuKhienRef: ref })

    act(() => {
      ref.current?.datAmLuongGoc(40)
    })

    expect(localStorage.getItem('youtube.amLuongGoc')).toBe('40')
    expect((screen.getByTestId('youtube-am-luong-goc') as HTMLInputElement).value).toBe('40')
  })

  it('trongNen không chạm bus, không KhungVideo, không điều khiển', async () => {
    const baoDoan = vi.spyOn(bus, 'baoDoanDangPhat')
    const r = await dung({ trongNen: true, tuPhat: true, doan: [{ batDauMs: 0, ketThucMs: 3_000, goc: 'a', viet: 'b' }] })
    await act(async () => {
      yeuCauSeek(5_000)
    })

    expect(player().seekTo).not.toHaveBeenCalledWith(5, true)
    expect(screen.queryByTestId('youtube-iframe')).toBeNull()
    expect(r.container.querySelector('.youtube-am')).toBeNull()
    expect(screen.getByTestId('phat-nen-iframe').contains(screen.getByTestId('youtube-player-host'))).toBe(true)
    r.unmount()
    expect(baoDoan).not.toHaveBeenCalled()
  })

  it('player thường phát thì tạm dừng nền; player trongNen thì không', async () => {
    const fake = { layThoiGianMs: vi.fn(() => 0), tamDung: vi.fn(), tua: vi.fn(), phat: vi.fn() }
    giao({ pageId: 'p', videoId: VIDEO_ID, giong: 'alloy', nhanGiong: 'Alloy', dubtrack: DUBTRACK, doan: [], batDauMs: 0 })
    dangKyDieuKhien({ current: fake })

    const r = await dung({ dubtrack: null, trongNen: true })
    await doiTrangThai(TT.PLAYING)
    expect(fake.tamDung).not.toHaveBeenCalled()
    r.unmount()

    await dung({ dubtrack: null })
    await doiTrangThai(TT.PLAYING)
    expect(fake.tamDung).toHaveBeenCalledTimes(1)
  })

  it('thanh nen bat dau phat thi player cua block dang chay tam dung; trongNen va ban xem thi khong', async () => {
    const dato = { pageId: 'p', videoId: VIDEO_ID, giong: 'alloy', nhanGiong: 'Alloy', dubtrack: DUBTRACK, doan: [], batDauMs: 0 }
    const estado = (dangChay: boolean): TrangThaiPlayer => ({
      dangChay,
      thoiGianMs: 0,
      thoiLuongMs: 9_000,
      coLongTieng: false,
      amBiChan: false,
    })

    const r = await dung({ dubtrack: null })
    await doiTrangThai(TT.PLAYING)
    const bloque = player()
    giao(dato)
    expect(bloque.pauseVideo).not.toHaveBeenCalled()
    await act(async () => {
      baoTrangThai(estado(true))
    })
    expect(bloque.pauseVideo).toHaveBeenCalledTimes(1)
    // Only the rising edge counts: later reports while the bar plays do not pause again.
    await act(async () => {
      baoTrangThai({ ...estado(true), thoiGianMs: 250 })
    })
    expect(bloque.pauseVideo).toHaveBeenCalledTimes(1)
    r.unmount()
    dong()

    giao(dato)
    const nen = await dung({ dubtrack: null, trongNen: true })
    const delNen = player()
    await act(async () => {
      baoTrangThai(estado(true))
    })
    expect(delNen.pauseVideo).not.toHaveBeenCalled()
    nen.unmount()
    dong()

    giao(dato)
    await dung({ dubtrack: null, laBanXem: true })
    const vista = player()
    await act(async () => {
      baoTrangThai(estado(true))
    })
    expect(vista.pauseVideo).not.toHaveBeenCalled()
  })

  it('phat() báo lỗi âm khi resume() bị từ chối', async () => {
    const loiResume = new Error('InvalidStateError')
    class ResumeHong extends AudioContextGia {
      state = 'suspended'
      resume = vi.fn(async () => {
        throw loiResume
      })
    }
    vi.stubGlobal('AudioContext', ResumeHong)
    const loiConsole = vi.spyOn(console, 'error').mockImplementation(() => {})
    const ref: { current: DieuKhienPlayer | null } = { current: null }
    const onLoiAm = vi.fn<(t: string | null) => void>()
    await dung({ tuPhat: true, dieuKhienRef: ref, onLoiAm })

    await act(async () => {
      ref.current?.phat()
    })

    expect(onLoiAm).toHaveBeenLastCalledWith(expect.stringContaining('InvalidStateError'))
    expect(loiConsole).toHaveBeenCalledWith(expect.any(String), loiResume)
  })

  describe('nút phát nền', () => {
    async function dungDayDu(props: Partial<PlayerProps>) {
      await dung({ onPhatNen: vi.fn(), ...props })
      await act(async () => {
        fireEvent.click(screen.getByTestId('youtube-nghe-long-tieng'))
      })
    }

    it('hiện khi dub đủ và toggle bật; bấm báo vị trí hiện tại', async () => {
      const onPhatNen = vi.fn()
      await dungDayDu({ onPhatNen })
      player().giay = 7.25

      const nut = screen.getByTestId('youtube-phat-nen')
      expect(nut).toHaveTextContent('Phát nền')
      fireEvent.click(nut)
      expect(onPhatNen).toHaveBeenCalledWith(7_250)
    })

    it('ẩn khi toggle tắt', async () => {
      await dung({ onPhatNen: vi.fn() })
      expect(screen.queryByTestId('youtube-phat-nen')).toBeNull()
    })

    it('ẩn khi dangSinh', async () => {
      await dungDayDu({ dangSinh: true })
      expect(screen.queryByTestId('youtube-phat-nen')).toBeNull()
    })

    it('ẩn ở bản xem', async () => {
      await dung({ onPhatNen: vi.fn(), laBanXem: true })
      expect(screen.queryByTestId('youtube-phat-nen')).toBeNull()
    })

    it('ẩn khi trongNen', async () => {
      await dung({ onPhatNen: vi.fn(), trongNen: true })
      expect(screen.queryByTestId('youtube-phat-nen')).toBeNull()
    })

    it('ẩn khi không có onPhatNen', async () => {
      await dung({ onPhatNen: undefined })
      await act(async () => {
        fireEvent.click(screen.getByTestId('youtube-nghe-long-tieng'))
      })
      expect(screen.queryByTestId('youtube-phat-nen')).toBeNull()
    })
  })
})
