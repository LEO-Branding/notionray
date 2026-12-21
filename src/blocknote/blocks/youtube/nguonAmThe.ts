// <audio> rather than Web Audio: the review player changes speed, and only
// `preservesPitch` keeps the voice natural at 0.5–2x
// (AudioBufferSourceNode.playbackRate shifts the pitch).
import type { NguonAm } from './dongBo'
import type { DubtrackFile } from './youtubeModel'
import { giaiUrlTep } from '../../../lib/giaiUrlTep'

export interface NguonAmThe extends NguonAm {
  datTocDo(r: number): void
  /** Stops every audio and revokes the blob URLs; safe to call twice. */
  huy(): void
}

export interface NguonAmTheDeps {
  taiBlob?: (url: string) => Promise<Blob>
  taoAudio?: () => HTMLAudioElement
  taoUrl?: (b: Blob) => string
  thuUrl?: (u: string) => void
  /** A clip that cannot play (decode error, unsupported file): without it the switch stays on over silence. */
  onLoiPhat?: (loi: unknown) => void
}

/** Per sprite: a hung download would otherwise leave the overlay on silence with no error shown. */
export const THOI_HAN_TAI_FILE_MS = 60_000
/** Audio output starts some tens of ms after play(); a shortfall above this is a stalled clip, not latency. */
const TRE_PHAT_TOI_DA_MS = 500
/** Below this the clip is at its end: not worth another timer. */
const SAI_SO_KET_THUC_MS = 15

interface DoanDangPhat {
  audio: HTMLAudioElement
  batDauDongHo: number // wall clock (ms) when conLaiMs was last measured
  conLaiMs: number // media time left at batDauDongHo
  ketThucMs: number // media position the clip ends at (offset + dur)
  daGiaHan: boolean
  timer?: ReturnType<typeof setTimeout>
}

async function taiMacDinh(url: string): Promise<Blob> {
  const ac = new AbortController()
  const hen = setTimeout(() => ac.abort(), THOI_HAN_TAI_FILE_MS)
  try {
    const res = await fetch(giaiUrlTep(url), { signal: ac.signal })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return await res.blob()
  } finally {
    clearTimeout(hen)
  }
}

export async function taoNguonAmThe(
  files: readonly DubtrackFile[],
  tocDo: number,
  deps: NguonAmTheDeps = {},
): Promise<NguonAmThe> {
  const taiBlob = deps.taiBlob ?? taiMacDinh
  const taoAudio = deps.taoAudio ?? (() => new Audio())
  const taoUrl = deps.taoUrl ?? ((b: Blob) => URL.createObjectURL(b))
  const thuUrl = deps.thuUrl ?? ((u: string) => URL.revokeObjectURL(u))
  let daHuy = false
  const baoLoi = (loi: unknown) => {
    if (!daHuy) deps.onLoiPhat?.(loi)
  }

  const urls: string[] = []
  try {
    // Sequential on purpose: a failure then leaves only already-created URLs to revoke.
    for (const f of files) urls.push(taoUrl(await taiBlob(f.url)))
  } catch (loi) {
    for (const u of urls) thuUrl(u)
    throw loi
  }

  const audios = urls.map((u) => {
    const a = taoAudio()
    a.preservesPitch = true
    a.addEventListener('error', () => baoLoi(a.error))
    a.src = u
    return a
  })

  let rate = tocDo
  let doan: DoanDangPhat | null = null

  const dungDoan = () => {
    if (doan === null) return
    clearTimeout(doan.timer)
    doan.audio.pause()
    doan = null
  }

  /** (Re)arms the stop of `d` in place: the stop function `phat` returned compares by identity. */
  const henGio = (d: DoanDangPhat, conLaiMs: number): void => {
    d.batDauDongHo = Date.now()
    d.conLaiMs = conLaiMs
    d.timer = setTimeout(() => {
      if (doan !== d) return
      // The timer runs on wall-clock time from play(), but the audio started a little later:
      // stopping now cuts the tail. One extension, by what the media clock says is left.
      const thieuMs = d.ketThucMs - d.audio.currentTime * 1000
      if (!d.daGiaHan && !d.audio.paused && thieuMs > SAI_SO_KET_THUC_MS && thieuMs < TRE_PHAT_TOI_DA_MS) {
        d.daGiaHan = true
        henGio(d, thieuMs)
        return
      }
      dungDoan()
    }, conLaiMs / rate)
  }

  return {
    phat(file, offsetMs, durMs) {
      dungDoan()
      const audio = audios[file]
      if (daHuy || audio === undefined) return () => {}
      audio.currentTime = offsetMs / 1000
      audio.playbackRate = rate
      // NotAllowedError (autoplay policy, e.g. the overlay reopened from the URL with no click)
      // and AbortError (the next phat paused this one) are not broken audio: no retry, the
      // engine calls phat again on the next segment entry or a seek past its threshold.
      void Promise.resolve(audio.play()).catch((loi: unknown) => {
        if (loi instanceof DOMException && (loi.name === 'NotAllowedError' || loi.name === 'AbortError')) return
        baoLoi(loi)
      })
      const d: DoanDangPhat = { audio, batDauDongHo: 0, conLaiMs: 0, ketThucMs: offsetMs + durMs, daGiaHan: false }
      henGio(d, durMs)
      doan = d
      return () => {
        if (doan === d) dungDoan()
      }
    },
    datTocDo(r) {
      if (doan !== null) {
        const troi = (Date.now() - doan.batDauDongHo) * rate
        const conLai = Math.max(0, doan.conLaiMs - troi)
        clearTimeout(doan.timer)
        rate = r
        doan.audio.playbackRate = r
        henGio(doan, conLai)
      } else {
        rate = r
      }
    },
    huy() {
      if (daHuy) return
      daHuy = true
      dungDoan()
      for (const a of audios) a.pause()
      for (const u of urls) thuUrl(u)
    },
  }
}
