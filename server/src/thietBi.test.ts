import { describe, expect, it } from 'vitest'
import { BANG_CHU_USER_CODE, USER_CODE_RE, chuanHoaHostname, nhanKeyThietBi, taoUserCode } from './thietBi.js'

describe('taoUserCode', () => {
  it('formats 8 chars from the unambiguous alphabet as XXXX-XXXX', () => {
    const code = taoUserCode()
    expect(code).toMatch(USER_CODE_RE)
    for (const ch of code.replace('-', '')) expect(BANG_CHU_USER_CODE).toContain(ch)
  })
  it('maps random bytes onto the alphabet deterministically (byte mod 31)', () => {
    const bytes = new Uint8Array([0, 1, 2, 3, 30, 31, 32, 255])
    // 31 % 31 = 0 → 'A', 32 % 31 = 1 → 'B', 255 % 31 = 7 → 'H'
    expect(taoUserCode(() => bytes)).toBe('ABCD-9ABH')
  })
  it('never contains ambiguous glyphs 0 O 1 I L', () => {
    expect(BANG_CHU_USER_CODE).not.toMatch(/[0OI1L]/)
    expect(BANG_CHU_USER_CODE).toHaveLength(31)
  })
  it('USER_CODE_RE rejects L (outside the alphabet) alongside the other ambiguous glyphs', () => {
    expect('ABCL-2345').not.toMatch(USER_CODE_RE)
  })
})

describe('chuanHoaHostname', () => {
  it('keeps [A-Za-z0-9.-], caps at 40, falls back when empty or not a string', () => {
    expect(chuanHoaHostname('LEO-PC.local')).toBe('LEO-PC.local')
    expect(chuanHoaHostname('máy của tôi!')).toBe('mycati')
    expect(chuanHoaHostname('a'.repeat(50))).toHaveLength(40)
    expect(chuanHoaHostname('')).toBe('may-khong-ten')
    expect(chuanHoaHostname(undefined)).toBe('may-khong-ten')
    expect(chuanHoaHostname('!!!')).toBe('may-khong-ten')
  })
})

describe('nhanKeyThietBi', () => {
  it('is "MCP <hostname> <YYYY-MM-DD>"', () => {
    expect(nhanKeyThietBi('LEO-PC', new Date('2026-09-19T10:00:00Z'))).toBe('MCP LEO-PC 2026-09-19')
  })
})
