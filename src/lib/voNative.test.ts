import { afterEach, describe, expect, it } from 'vitest'
import { laVoNative, nenNative } from './voNative'

afterEach(() => { delete window.Capacitor })

describe('voNative', () => {
  it('không có window.Capacitor thì là web', () => {
    expect(laVoNative()).toBe(false)
    expect(nenNative()).toBeNull()
  })
  it('đọc nền tảng từ cầu native', () => {
    window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android' }
    expect(laVoNative()).toBe(true)
    expect(nenNative()).toBe('android')
  })
  it('nền tảng web của Capacitor không phải native', () => {
    window.Capacitor = { isNativePlatform: () => false, getPlatform: () => 'web' }
    expect(laVoNative()).toBe(false)
    expect(nenNative()).toBeNull()
  })
  it('isNativePlatform ném lỗi thì coi là web', () => {
    window.Capacitor = { isNativePlatform: () => { throw new Error('x') }, getPlatform: () => { throw new Error('x') } }
    expect(laVoNative()).toBe(false)
    expect(nenNative()).toBeNull()
  })
})
