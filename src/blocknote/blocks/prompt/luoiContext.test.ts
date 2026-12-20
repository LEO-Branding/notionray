import { describe, expect, it, vi } from 'vitest'
import { coLuoi, dangKyLuoi, onLuoiDoi } from './luoiContext'

describe('luoiContext', () => {
  it('a registered grid marks its own editor only', () => {
    const a = {}
    const b = {}
    const huy = dangKyLuoi(a)
    expect(coLuoi(a)).toBe(true)
    expect(coLuoi(b)).toBe(false)
    huy()
    expect(coLuoi(a)).toBe(false)
  })

  it('two grids on one page: unmounting one keeps the flag', () => {
    const e = {}
    const huy1 = dangKyLuoi(e)
    const huy2 = dangKyLuoi(e)
    huy1()
    expect(coLuoi(e)).toBe(true)
    huy2()
    expect(coLuoi(e)).toBe(false)
  })

  it('unregistering twice does not drop another grid registration', () => {
    const e = {}
    const huy1 = dangKyLuoi(e)
    const huy2 = dangKyLuoi(e)
    huy1()
    huy1()
    expect(coLuoi(e)).toBe(true)
    huy2()
  })

  it('notifies listeners on register and unregister', () => {
    const nghe = vi.fn()
    const thoi = onLuoiDoi(nghe)
    const huy = dangKyLuoi({})
    expect(nghe).toHaveBeenCalledTimes(1)
    huy()
    expect(nghe).toHaveBeenCalledTimes(2)
    thoi()
    dangKyLuoi({})()
    expect(nghe).toHaveBeenCalledTimes(2)
  })
})
