import { chiSoHangSong } from './timDuLieu'
import type { DoanPhuDe } from './timDuLieu'
import type { DubtrackSegment } from './youtubeModel'

/**
 * Review thresholds, chosen so the owner is not flooded: a real run sped up 35
 * of 89 lines, so anything near 1x must stay quiet. 1.15 is the first speed-up
 * a listener notices; 1.4 is "clearly rushed". 300 ms push-back is above
 * dub-worker's fixed 50 ms gap between clips, so only a real overflow of the
 * previous line counts; 1000 ms is a whole second late.
 */
export const NGUONG_TANG_TOC = 1.15
export const NGUONG_TANG_TOC_MANH = 1.4
export const NGUONG_DAY_LUI_MS = 300
export const NGUONG_DAY_LUI_MANH_MS = 1000
/** A warning jump lands this long before the line so the owner hears its lead-in. */
export const LUI_KHI_NHAY_MS = 1000
/**
 * `[` pressed right after landing on a warning: playback has already moved a
 * few ticks past the landing point, so without this slack "previous" would
 * resolve to the warning we just jumped to and replay it.
 */
export const DUNG_SAI_LUI_MS = 500

export type LoaiCanhBao = 'tang_toc' | 'day_lui' | 'khong_long_tieng'

export interface CauDuyet {
  batDauMs: number
  ketThucMs: number
  goc: string
  viet: string
  segment: DubtrackSegment | null
  /** Null for manifests written before dub-worker recorded heSo: those lines never warn on speed. */
  heSo: number | null
  /** playStart - batDauMs when the segment carries batDauMs (old manifests: null). */
  lui: number | null
  loai: LoaiCanhBao[]
  manh: boolean
  /** Where the line is heard, which is where a click on it seeks. */
  viTriMs: number
}

export function dungCauDuyet(doan: readonly DoanPhuDe[], segments: readonly DubtrackSegment[]): CauDuyet[] {
  const theoHang = new Map<number, DubtrackSegment>()
  // Exact batDauMs matches first: a segment that only matches by playStart must
  // not take a row before that row's own segment is seen.
  const chuaKhop: DubtrackSegment[] = []
  for (const s of segments) {
    const k = s.batDauMs === undefined ? -1 : doan.findIndex((d) => d.batDauMs === s.batDauMs)
    if (k < 0) chuaKhop.push(s)
    else if (!theoHang.has(k)) theoHang.set(k, s)
  }
  for (const s of chuaKhop) {
    const k = chiSoHangSong(doan, s)
    if (k !== null && !theoHang.has(k)) theoHang.set(k, s)
  }
  return doan.map((d, k) => {
    const segment = theoHang.get(k) ?? null
    const heSo = segment?.heSo ?? null
    const lui = segment !== null && segment.batDauMs !== undefined ? segment.playStart - segment.batDauMs : null
    const loai: LoaiCanhBao[] = []
    if (segment === null) loai.push('khong_long_tieng')
    if (heSo !== null && heSo > NGUONG_TANG_TOC) loai.push('tang_toc')
    if (lui !== null && lui > NGUONG_DAY_LUI_MS) loai.push('day_lui')
    const manh = (heSo !== null && heSo >= NGUONG_TANG_TOC_MANH) || (lui !== null && lui > NGUONG_DAY_LUI_MANH_MS)
    return { ...d, segment, heSo, lui, loai, manh, viTriMs: segment?.playStart ?? d.batDauMs }
  })
}

/** Rows are in table order, so landing targets of warnings are ascending. */
export function nhayCanhBao(cau: readonly CauDuyet[], hienTaiMs: number, huong: 1 | -1): number | null {
  const dich = (c: CauDuyet) => Math.max(0, c.viTriMs - LUI_KHI_NHAY_MS)
  if (huong === 1) {
    for (const c of cau) {
      if (c.loai.length > 0 && dich(c) > hienTaiMs) return dich(c)
    }
    return null
  }
  for (let k = cau.length - 1; k >= 0; k--) {
    const c = cau[k]
    if (c.loai.length > 0 && dich(c) < hienTaiMs - DUNG_SAI_LUI_MS) return dich(c)
  }
  return null
}

export function cauTaiThoiDiem(cau: readonly CauDuyet[], ms: number): { goc: number | null; viet: number | null } {
  const goc = cau.findIndex((c) => ms >= c.batDauMs && ms < c.ketThucMs)
  const viet = cau.findIndex((c) => c.segment !== null && ms >= c.segment.playStart && ms < c.segment.playStart + c.segment.playDur)
  const gocK = goc >= 0 ? goc : null
  return { goc: gocK, viet: viet >= 0 ? viet : gocK }
}
