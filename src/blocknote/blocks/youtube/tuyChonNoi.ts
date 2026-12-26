import { RONG_TOI_THIEU } from './youtubeModel'

/**
 * Tuỳ chọn của NGƯỜI XEM cho trình phát nổi: bề rộng khung nổi và phụ đề nào
 * hiện dưới khung. Lưu `localStorage` chứ không vào `props.source`: đây là
 * sở thích của người đang xem, không phải nội dung trang — phải đổi được cả
 * trên trang `/p/` chỉ đọc, và không được kéo theo đồng bộ CRDT sang máy khác.
 * Mọi đường đọc/ghi nuốt lỗi storage (chế độ riêng tư, quota, bị chặn): thiếu
 * tuỳ chọn thì chỉ về mặc định, không được làm hỏng trình phát.
 * Chế độ Xem/Nghe (`cheDo`) cũng là sở thích người xem nên theo cùng lý do trên.
 */

export const KHOA_RONG_NOI = 'youtube.rongNoi'
export const KHOA_PHU_DE = 'youtube.phuDeNoi'
export const KHOA_AM_LUONG_GOC = 'youtube.amLuongGoc'

/**
 * Bề rộng mặc định (px) của khung nổi, đặt inline chứ không trong CSS để test
 * khẳng định được nó không nhỏ hơn `RONG_TOI_THIEU` — cùng lý do mức tối thiểu
 * đó tồn tại: dưới mức này nút play đè lên thanh tiến độ.
 */
export const RONG_NOI = 360

export interface PhuDeNoi { goc: boolean; viet: boolean }

function docChuoi(khoa: string): string | null {
  try {
    return localStorage.getItem(khoa)
  } catch {
    return null
  }
}

function ghiChuoi(khoa: string, gia: string): boolean {
  try {
    localStorage.setItem(khoa, gia)
    return true
  } catch {
    // Không lưu được thì tuỳ chọn chỉ sống trong phiên này.
    return false
  }
}

export const KHOA_CHE_DO = 'youtube.cheDo'
export type CheDoXem = 'xem' | 'nghe'

// Set only while storage rejects writes, so the toggle still works for the session.
let cheDoDuPhong: CheDoXem | null = null
const nguoiNgheCheDo = new Set<() => void>()

export function docCheDo(): CheDoXem {
  return cheDoDuPhong ?? (docChuoi(KHOA_CHE_DO) === 'nghe' ? 'nghe' : 'xem')
}

export function ghiCheDo(c: CheDoXem): void {
  const truoc = docCheDo()
  cheDoDuPhong = ghiChuoi(KHOA_CHE_DO, c) ? null : c
  if (docCheDo() === truoc) return
  // Copy: a listener may unsubscribe while we iterate.
  for (const fn of [...nguoiNgheCheDo]) fn()
}

// `docCheDo` reads storage on every render, so without this another tab's change would show up
// at some unrelated re-render instead of at once. `key === null` is `localStorage.clear()`.
function ngheTabKhac(e: StorageEvent): void {
  if (e.key !== KHOA_CHE_DO && e.key !== null) return
  for (const fn of [...nguoiNgheCheDo]) fn()
}

export function onCheDoDoi(fn: () => void): () => void {
  if (nguoiNgheCheDo.size === 0) window.addEventListener('storage', ngheTabKhac)
  nguoiNgheCheDo.add(fn)
  return () => {
    nguoiNgheCheDo.delete(fn)
    if (nguoiNgheCheDo.size === 0) window.removeEventListener('storage', ngheTabKhac)
  }
}

export function docRongNoi(): number {
  const n = Number(docChuoi(KHOA_RONG_NOI))
  return Number.isFinite(n) && n >= RONG_TOI_THIEU ? Math.round(n) : RONG_NOI
}

export function ghiRongNoi(rong: number): void {
  ghiChuoi(KHOA_RONG_NOI, String(Math.round(rong)))
}

export function docPhuDeNoi(): PhuDeNoi {
  let p: unknown = null
  try {
    p = JSON.parse(docChuoi(KHOA_PHU_DE) ?? 'null')
  } catch {
    p = null
  }
  const o = typeof p === 'object' && p !== null ? (p as Record<string, unknown>) : {}
  return {
    goc: typeof o.goc === 'boolean' ? o.goc : true,
    viet: typeof o.viet === 'boolean' ? o.viet : true,
  }
}

export function ghiPhuDeNoi(p: PhuDeNoi): void {
  ghiChuoi(KHOA_PHU_DE, JSON.stringify(p))
}

export const KHOA_GOC_NOI = 'youtube.gocNoi'
/** Bottom corners only: a top corner would cover the sticky topbar and the /dubbing link field. */
export type GocNoi = 'duoi-phai' | 'duoi-trai'

export function docGocNoi(): GocNoi {
  return docChuoi(KHOA_GOC_NOI) === 'duoi-trai' ? 'duoi-trai' : 'duoi-phai'
}

export function ghiGocNoi(goc: GocNoi): void {
  ghiChuoi(KHOA_GOC_NOI, goc)
}

/**
 * Original-track volume (0–100) while a dub segment speaks. Default 0: the original voice under the
 * dub makes it hard to follow (the YouTube Dubbing extension defaults to 0 too).
 */
export function docAmLuongGoc(): number {
  const tho = docChuoi(KHOA_AM_LUONG_GOC)
  const n = tho === null || tho === '' ? Number.NaN : Number(tho)
  return Number.isFinite(n) && n >= 0 && n <= 100 ? Math.round(n) : 0
}

export function ghiAmLuongGoc(amLuong: number): void {
  ghiChuoi(KHOA_AM_LUONG_GOC, String(Math.round(amLuong)))
}
