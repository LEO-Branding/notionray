import { NGUONG_DAY_LUI_MANH_MS, NGUONG_TANG_TOC_MANH } from './canhBaoLongTieng'
import type { CauDuyet, LoaiCanhBao } from './canhBaoLongTieng'

// Shared by the timeline and the list; its own module so the two components do not import each other.

/** Strength is per warning type: CauDuyet.manh is the OR of both, so a 1.5x / +0.8 s row must not paint its push-back strong. */
export function manhTheoLoai(c: CauDuyet, loai: LoaiCanhBao): boolean {
  if (loai === 'tang_toc') return c.heSo !== null && c.heSo >= NGUONG_TANG_TOC_MANH
  if (loai === 'day_lui') return c.lui !== null && c.lui > NGUONG_DAY_LUI_MANH_MS
  return false
}

export function dinhDangMs(ms: number): string {
  const giay = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(giay / 3600)
  const m = Math.floor((giay % 3600) / 60)
  const s = String(giay % 60).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`
}
