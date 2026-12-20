import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  KHOA_THIET_BI_CHO,
  USER_CODE_RE,
  docBanGhiThietBiCho,
  docMaThietBiTuUrl,
  ghiMaThietBiCho,
  goThamSoThietBi,
  thamSoThietBiSai,
  xoaMaThietBiCho,
} from './thietBiCho'

beforeEach(() => sessionStorage.clear())

describe('USER_CODE_RE', () => {
  // Hand-copied from server/src/thietBi.ts (source of truth) — pins the copy
  // so a future edit to the server regex fails this test instead of drifting
  // silently, as the tone union once did.
  it('mirrors server/src/thietBi.ts USER_CODE_RE', () => {
    expect(USER_CODE_RE.source).toBe('^[A-HJ-KM-NP-Z2-9]{4}-[A-HJ-KM-NP-Z2-9]{4}$')
  })
})

describe('docMaThietBiTuUrl', () => {
  it('accepts only XXXX-XXXX from the device alphabet', () => {
    expect(docMaThietBiTuUrl('?thietBi=ABCD-2345')).toBe('ABCD-2345')
    expect(docMaThietBiTuUrl('?thietBi=abcd-2345')).toBeNull()
    expect(docMaThietBiTuUrl('?thietBi=ABCD-01IO')).toBeNull()
    expect(docMaThietBiTuUrl('?page=x')).toBeNull()
  })
})

describe('goThamSoThietBi', () => {
  it('strips only the thietBi param and keeps the others', () => {
    history.replaceState(null, '', '/?page=p1&thietBi=ABCD-2345')
    goThamSoThietBi()
    expect(window.location.search).toBe('?page=p1')
  })
})

describe('thamSoThietBiSai', () => {
  it('true only when ?thietBi= is present and fails the device alphabet', () => {
    expect(thamSoThietBiSai('?thietBi=abcd-2345')).toBe(true)
    expect(thamSoThietBiSai('?thietBi=ABCD-01IO')).toBe(true)
    expect(thamSoThietBiSai('?thietBi=ABCD-2345')).toBe(false)
    expect(thamSoThietBiSai('?page=x')).toBe(false)
    expect(thamSoThietBiSai('')).toBe(false)
  })
})

describe('ghiMaThietBiCho', () => {
  it('returns true and persists on a normal write', () => {
    expect(ghiMaThietBiCho('ABCD-2345', 1_000)).toBe(true)
    expect(JSON.parse(sessionStorage.getItem(KHOA_THIET_BI_CHO) ?? '{}')).toMatchObject({ code: 'ABCD-2345', luc: 1_000 })
  })
  // Safari chế độ riêng tư: setItem ném (quota 0) — caller
  // dùng giá trị trả về để cảnh báo NGAY, vì bản ghi sẽ không sống sót qua SSO.
  it('returns false when sessionStorage.setItem throws (Safari private mode)', () => {
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('vượt quota', 'QuotaExceededError')
    })
    expect(ghiMaThietBiCho('ABCD-2345')).toBe(false)
    spy.mockRestore()
  })
})

describe('docBanGhiThietBiCho', () => {
  it('no record at all → khong-co, nothing to clear', () => {
    expect(docBanGhiThietBiCho()).toEqual({ trangThai: 'khong-co' })
  })
  it('xoaMaThietBiCho clears a valid record → khong-co', () => {
    ghiMaThietBiCho('ABCD-2345')
    xoaMaThietBiCho()
    expect(docBanGhiThietBiCho()).toEqual({ trangThai: 'khong-co' })
  })
  it('valid record within TTL → co + code', () => {
    ghiMaThietBiCho('ABCD-2345', 1_000)
    expect(docBanGhiThietBiCho(1_000 + 9 * 60 * 1000)).toEqual({ trangThai: 'co', code: 'ABCD-2345' })
  })
  // Distinct from "khong-co": DuyetThietBi toasts "expired" for this one
  // instead of staying silent as if no code had ever existed.
  it('expired record → het-han-hoac-hong, and clears the stale record', () => {
    ghiMaThietBiCho('ABCD-2345', 1_000)
    expect(docBanGhiThietBiCho(1_000 + 10 * 60 * 1000 + 1)).toEqual({ trangThai: 'het-han-hoac-hong' })
    expect(sessionStorage.getItem(KHOA_THIET_BI_CHO)).toBeNull()
  })
  it('corrupt record → het-han-hoac-hong, and clears it', () => {
    sessionStorage.setItem(KHOA_THIET_BI_CHO, '{oops')
    expect(docBanGhiThietBiCho()).toEqual({ trangThai: 'het-han-hoac-hong' })
    expect(sessionStorage.getItem(KHOA_THIET_BI_CHO)).toBeNull()
  })
})
