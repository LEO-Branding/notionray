import { afterEach, describe, expect, it, vi } from 'vitest'
import { PUBLIC_WIDTH_KEY, readPublicFullWidth, writePublicFullWidth } from './publicPrefs'

afterEach(() => {
  localStorage.clear()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('publicPrefs', () => {
  it('mặc định: không full width', () => {
    expect(readPublicFullWidth()).toBe(false)
  })

  it('ghi rồi đọc lại ra đúng giá trị', () => {
    writePublicFullWidth(true)
    expect(localStorage.getItem(PUBLIC_WIDTH_KEY)).toBe('full')
    expect(readPublicFullWidth()).toBe(true)
  })

  it('ghi false thì XOÁ key, không để lại rác', () => {
    writePublicFullWidth(true)
    writePublicFullWidth(false)
    expect(localStorage.getItem(PUBLIC_WIDTH_KEY)).toBeNull()
    expect(readPublicFullWidth()).toBe(false)
  })

  it('localStorage ném khi ĐỌC → trả mặc định, không vỡ trang', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('bị chặn')
    })
    expect(readPublicFullWidth()).toBe(false)
  })

  it('localStorage ném khi GHI → nuốt lỗi, không ném ra ngoài', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('bị chặn')
    })
    expect(() => writePublicFullWidth(true)).not.toThrow()
  })

  it('giá trị lạ trong localStorage → coi như mặc định', () => {
    localStorage.setItem(PUBLIC_WIDTH_KEY, 'rong')
    expect(readPublicFullWidth()).toBe(false)
  })
})
