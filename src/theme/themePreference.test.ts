import { afterEach, describe, expect, it } from 'vitest'
import {
  THEME_STORAGE_KEY,
  nextPreference,
  readThemePreference,
  resolveTheme,
  writeThemePreference,
} from './themePreference'

afterEach(() => localStorage.removeItem(THEME_STORAGE_KEY))

describe('resolveTheme — ma trận 3 pref × 2 system', () => {
  it.each([
    ['light', false, 'light'],
    ['light', true, 'light'],
    ['dark', false, 'dark'],
    ['dark', true, 'dark'],
    ['system', false, 'light'],
    ['system', true, 'dark'],
  ] as const)('(%s, systemDark=%s) → %s', (pref, systemDark, expected) => {
    expect(resolveTheme(pref, systemDark)).toBe(expected)
  })
})

describe('đọc/ghi localStorage', () => {
  it('chưa có khóa / giá trị rác → system', () => {
    expect(readThemePreference()).toBe('system')
    localStorage.setItem(THEME_STORAGE_KEY, 'rac')
    expect(readThemePreference()).toBe('system')
  })
  it('write rồi read tròn vòng; system XÓA khóa (không lưu giá trị thừa)', () => {
    writeThemePreference('dark')
    expect(readThemePreference()).toBe('dark')
    writeThemePreference('system')
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull()
  })
})

describe('nextPreference xoay vòng light → dark → system → light', () => {
  it.each([
    ['light', 'dark'],
    ['dark', 'system'],
    ['system', 'light'],
  ] as const)('%s → %s', (from, to) => expect(nextPreference(from)).toBe(to))
})
