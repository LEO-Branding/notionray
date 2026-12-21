export const THAM_SO_THIET_BI = 'thietBi'
/** Set by the mobile app when it opens the approval page, so the page words itself for the app and links back to it. */
export const THAM_SO_TU_APP = 'tuApp'
export const KHOA_THIET_BI_CHO = 'notion-test:thiet-bi-cho'
/** Mirrors server/src/thietBi.ts USER_CODE_RE (unambiguous alphabet, XXXX-XXXX). */
export const USER_CODE_RE = /^[A-HJ-KM-NP-Z2-9]{4}-[A-HJ-KM-NP-Z2-9]{4}$/
export const TUOI_MA_MS = 10 * 60 * 1000

export function docMaThietBiTuUrl(search: string): string | null {
  const code = new URLSearchParams(search).get(THAM_SO_THIET_BI)
  return code !== null && USER_CODE_RE.test(code) ? code : null
}

export function docTuAppTuUrl(search: string): boolean {
  return new URLSearchParams(search).get(THAM_SO_TU_APP) === '1'
}

/**
 * `?thietBi=` is present but does not match the device-code alphabet (e.g. a
 * mail client lower-cased the link) — distinct from "no param at all" so
 * `DuyetThietBi` can tell the user instead of silently showing nothing.
 */
export function thamSoThietBiSai(search: string): boolean {
  const code = new URLSearchParams(search).get(THAM_SO_THIET_BI)
  return code !== null && !USER_CODE_RE.test(code)
}

export function goThamSoThietBi(): void {
  const url = new URL(window.location.href)
  if (!url.searchParams.has(THAM_SO_THIET_BI) && !url.searchParams.has(THAM_SO_TU_APP)) return
  url.searchParams.delete(THAM_SO_THIET_BI)
  url.searchParams.delete(THAM_SO_TU_APP)
  history.replaceState(null, '', url)
}

// The code must survive the SSO round-trip (SSO provider → ?sso= → reload);
// the SSO nonce's returnTo is restricted to /p/… on purpose, so keep our own record.
// `false` when `setItem` throws (Safari private mode): the caller must warn
// NOW, while the code is still in memory — after the SSO round-trip there is
// nothing left to warn about.
export function ghiMaThietBiCho(code: string, luc = Date.now(), tuApp = false): boolean {
  try {
    sessionStorage.setItem(KHOA_THIET_BI_CHO, JSON.stringify({ code, luc, tuApp }))
    return true
  } catch {
    return false
  }
}

export type KetQuaBanGhiThietBiCho =
  | { trangThai: 'co'; code: string; tuApp: boolean }
  | { trangThai: 'khong-co' }
  | { trangThai: 'het-han-hoac-hong' }

/**
 * Reads and validates the sessionStorage record ONCE and returns the reason
 * when there is no usable code. Presence and reason must come from a single
 * call: this function clears an expired/corrupt record as a side effect, so a
 * second reader would always see "nothing there".
 */
export function docBanGhiThietBiCho(now = Date.now()): KetQuaBanGhiThietBiCho {
  let raw: string | null
  try {
    raw = sessionStorage.getItem(KHOA_THIET_BI_CHO)
  } catch {
    return { trangThai: 'khong-co' }
  }
  if (raw === null) return { trangThai: 'khong-co' }
  try {
    const p = JSON.parse(raw) as { code?: unknown; luc?: unknown; tuApp?: unknown }
    if (typeof p.code === 'string' && USER_CODE_RE.test(p.code) && typeof p.luc === 'number' && now - p.luc <= TUOI_MA_MS) {
      return { trangThai: 'co', code: p.code, tuApp: p.tuApp === true }
    }
  } catch { /* corrupt → same branch as expired */ }
  xoaMaThietBiCho()
  return { trangThai: 'het-han-hoac-hong' }
}

export function xoaMaThietBiCho(): void {
  try { sessionStorage.removeItem(KHOA_THIET_BI_CHO) } catch { /* nothing to clear */ }
}
