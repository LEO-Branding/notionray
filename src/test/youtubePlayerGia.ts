import { vi } from 'vitest'
import type { YtApi, YtPlayerOptions } from '../blocknote/blocks/youtube/ytIframeApi'

export interface NguonGia {
  start: ReturnType<typeof vi.fn>
  stop: ReturnType<typeof vi.fn>
  connect: ReturnType<typeof vi.fn>
  buffer: unknown
}

/** Hằng YT.PlayerState dùng trong test — API thật cố định các giá trị này. */
export const TT = { ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3 } as const

export class PlayerGia {
  static moiNhat: PlayerGia | null = null
  static daDung: PlayerGia[] = []
  /** Tắt để test tự bắn `onReady` (mô phỏng iframe tải chậm / bị chặn). */
  static tuDongSanSang = true
  /** Rates the fake player takes; any other `setPlaybackRate` is ignored and reads back the old rate. */
  static nhanTocDo: (r: number) => boolean = () => true
  /** Like YouTube: the new rate lands in the cache (and echoes as an event) only this many ms after the set. */
  static treTocDoMs = 3
  /** Offset added to the echoed rate, to model an echo that is not bit-exact. */
  static lechTocDo = 0
  /** Rate the player starts at (a viewer choice YouTube remembered). */
  static tocDoBanDau = 1
  el: HTMLElement
  opts: YtPlayerOptions
  giay = 0
  /** Mặc định ĐANG CHẠY: đó là trạng thái người dùng bật lồng tiếng trong đó. */
  trangThai: number = TT.PLAYING
  seekTo = vi.fn()
  pauseVideo = vi.fn()
  playVideo = vi.fn()
  setVolume = vi.fn()
  destroy = vi.fn()
  getCurrentTime = vi.fn(() => this.giay)
  thoiLuong = 0
  getDuration = vi.fn(() => this.thoiLuong)
  getPlayerState = vi.fn(() => this.trangThai)
  tocDo = PlayerGia.tocDoBanDau
  setPlaybackRate = vi.fn((r: number) => {
    if (!PlayerGia.nhanTocDo(r)) return
    // YouTube floors to its 0.05 step and only echoes a change.
    const q = Math.floor(r * 20 + 1e-9) / 20 + PlayerGia.lechTocDo
    setTimeout(() => {
      if (Math.abs(q - this.tocDo) < 1e-9) return
      this.tocDo = q
      this.opts.events?.onPlaybackRateChange?.({ data: q })
    }, PlayerGia.treTocDoMs)
  })
  getPlaybackRate = vi.fn(() => this.tocDo)

  constructor(el: HTMLElement, opts: YtPlayerOptions) {
    this.el = el
    this.opts = opts
    PlayerGia.moiNhat = this
    PlayerGia.daDung.push(this)
    if (PlayerGia.tuDongSanSang) opts.events?.onReady?.()
  }
}

export class AudioContextGia {
  static moiNhat: AudioContextGia | null = null
  destination = {} as AudioDestinationNode
  /** Đứng yên ở 0 trừ khi test tự đẩy — khi đó dongBo so độ trôi video với nó. */
  currentTime = 0
  /** Real contexts born outside a user gesture start 'suspended'; tests flip this. */
  state: string = 'running'
  resume = vi.fn(async () => {
    this.state = 'running'
  })
  daTao: NguonGia[] = []
  close = vi.fn(async () => {})
  decodeAudioData = vi.fn(async () => ({ duration: 1 }) as unknown as AudioBuffer)
  createBufferSource = vi.fn((): NguonGia => {
    const n: NguonGia = { start: vi.fn(), stop: vi.fn(), connect: vi.fn(), buffer: null }
    this.daTao.push(n)
    return n
  })

  constructor() {
    AudioContextGia.moiNhat = this
  }
}

export const fetchGia = vi.fn(async (_url: string) => ({
  ok: true,
  status: 200,
  arrayBuffer: async () => new ArrayBuffer(8),
}))

export function ytGia(): YtApi {
  return { Player: PlayerGia } as unknown as YtApi
}
