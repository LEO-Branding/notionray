import type { YtPlayer } from './ytIframeApi'

/** A read-back or echo this close to the rate we set counts as that rate. */
export const SAI_SO_TOC_DO = 0.01
/**
 * `getPlaybackRate()` reads a cache the iframe refreshes by message about 3 ms after a set, so a read right after
 * `setPlaybackRate` still returns the old rate (measured). The refusal check waits this long instead.
 */
export const KIEM_TRA_TOC_DO_MS = 500
/** Once per page load, not per segment or tick: a player that refuses a rate refuses it every time. */
let daBaoTuChoiTocDo = false
let daBaoKhongTraTocDo = false

/** YouTube floors any rate to its 0.05 step (measured: 0.88 runs 0.85), so ask for what it will run. */
export function buocTocDoYoutube(v: number): number {
  return Math.floor(v * 20 + 1e-9) / 20
}

export interface DatTocDoVideoDeps {
  layPlayer(): YtPlayer | null
  /** Called before a set that really changes the rate: YouTube will echo it as `onPlaybackRateChange`. */
  onSeDoi?(q: number): void
  /** The player did not take `q` (read back after `KIEM_TRA_TOC_DO_MS`); `taoDongBo`'s `tuChoiTocDo`. */
  onTuChoi(q: number): void
}

/** `taoDongBo`'s `datTocDoVideo` for a YouTube IFrame player. */
export function taoDatTocDoVideo(d: DatTocDoVideoDeps): (v: number) => number | null {
  /** Only the latest set is checked for refusal: an earlier check would judge a rate already replaced. */
  let lanDat = 0
  return (v) => {
    const p = d.layPlayer()
    if (p === null) return null
    const q = buocTocDoYoutube(v)
    try {
      // YouTube sends no echo for a rate it already runs, so only a real change awaits one.
      if (Math.abs(p.getPlaybackRate() - q) > SAI_SO_TOC_DO) d.onSeDoi?.(q)
      p.setPlaybackRate(q)
    } catch (loi) {
      console.error('[youtube] dubbing: setPlaybackRate threw', loi)
      return null
    }
    const lan = ++lanDat
    setTimeout(() => {
      if (lan !== lanDat || d.layPlayer() !== p) return
      const doc = p.getPlaybackRate()
      if (Math.abs(doc - q) <= SAI_SO_TOC_DO) return
      if (q === 1) {
        if (!daBaoKhongTraTocDo) {
          daBaoKhongTraTocDo = true
          console.warn('[youtube] dubbing: could not reset video speed to 1, currently at', doc)
        }
        return
      }
      if (!daBaoTuChoiTocDo) {
        daBaoTuChoiTocDo = true
        console.warn('[youtube] dubbing: player rejected speed', q, '(read back', doc, ') — falling back to 0.75 or no slow-down')
      }
      d.onTuChoi(q)
    }, KIEM_TRA_TOC_DO_MS)
    return q
  }
}
