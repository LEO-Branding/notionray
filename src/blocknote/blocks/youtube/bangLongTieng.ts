import { docDoanPhuDe, layHang, timDuLieu, type BlockLike } from './timDuLieu'
import { docDubtrack, docNguonYoutube, type Dubtrack } from './youtubeModel'

/**
 * What a `long_tieng` dub of one video is built from, read the way the worker
 * reads it: the LAST youtube block of the video, the last valid
 * subtitle table after it (`timDuLieu`), and its valid rows (`docDoanPhuDe`).
 * Kept out of `timDuLieu.ts` so the eager public bundle does not grow; only the
 * agent bundle imports this file.
 */
export interface HangLongTieng { batDauMs: number; ketThucMs: number; viet: string; goc: string }
/** A parsed `dubtrack` manifest plus its raw `source`, so a reuse can copy it byte for byte. */
export type DubtrackTrenTrang = Dubtrack & { source: string }
/** `bang: null` = no youtube block or no table for the video; `[]` = a table with no valid row. */
export interface DuLieuLongTieng { bang: HangLongTieng[] | null; dubtracks: DubtrackTrenTrang[] }

/** `blocks` = top-level blocks of the page (tables/fences never nest inside youtube). */
export function docBangLongTieng(blocks: readonly BlockLike[], videoId: string): DuLieuLongTieng {
  let viTri = -1
  for (let i = blocks.length - 1; i >= 0; i--) {
    const b = blocks[i]
    const source = b.props?.source
    if (b.type === 'youtube' && typeof source === 'string' && docNguonYoutube(source)?.videoId === videoId) {
      viTri = i
      break
    }
  }
  if (viTri === -1) return { bang: null, dubtracks: [] }

  const { bangId } = timDuLieu(blocks, blocks[viTri].id, videoId)
  const khoiBang = bangId === null ? undefined : blocks.find((b) => b.id === bangId)
  const bang = khoiBang === undefined
    ? null
    : docDoanPhuDe(layHang(khoiBang.content))

  // Only dubtracks after the block — the candidates `timDuLieu` picks its (last) one from.
  const dubtracks: DubtrackTrenTrang[] = []
  for (const b of blocks.slice(viTri + 1)) {
    const source = b.props?.source
    if (b.type !== 'dubtrack' || typeof source !== 'string') continue
    const m = docDubtrack(source)
    if (m !== null && m.videoId === videoId) dubtracks.push({ ...m, source })
  }
  return { bang, dubtracks }
}
