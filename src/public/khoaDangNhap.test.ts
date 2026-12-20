import { afterEach, describe, expect, it, vi } from 'vitest'
import { docKhoaDangNhap, headerBearer } from './khoaDangNhap'
// File TEST được phép import `sync/` (gate publicBundleIsolation chỉ quét đồ thị
// entry) — đây là guard chống "chép tay trôi": khoaDangNhap.ts khai lại tên key
// tại chỗ, đổi SYNC_KEY ở syncStore mà quên bên này thì ca dưới đỏ.
import { updateSyncSettings } from '../sync/syncStore'

describe('khoaDangNhap (bundle công khai chỉ ĐỌC)', () => {
  afterEach(() => localStorage.clear())
  it('không có bản ghi → null, header rỗng', () => {
    expect(docKhoaDangNhap()).toBeNull()
    expect(headerBearer()).toEqual({})
  })
  it('có apiKey → trả key và header Bearer; apiKey null/rỗng → null', () => {
    localStorage.setItem('notion-test:sync', JSON.stringify({ apiKey: 'nk:U:x', apiKeyId: 'i', deviceId: 'd', deviceLabel: null }))
    expect(docKhoaDangNhap()).toBe('nk:U:x')
    expect(headerBearer()).toEqual({ Authorization: 'Bearer nk:U:x' })
    localStorage.setItem('notion-test:sync', JSON.stringify({ apiKey: null, deviceId: 'd' }))
    expect(docKhoaDangNhap()).toBeNull()
    localStorage.setItem('notion-test:sync', JSON.stringify({ apiKey: '', deviceId: 'd' }))
    expect(docKhoaDangNhap()).toBeNull()
  })
  it('JSON hỏng hoặc storage ném → null, không ném', () => {
    localStorage.setItem('notion-test:sync', '{hỏng')
    expect(docKhoaDangNhap()).toBeNull()
    const nem = { getItem: () => { throw new Error('bị chặn') } } as unknown as Storage
    expect(docKhoaDangNhap(nem)).toBeNull()
  })
  // Không được đặt `storage: Storage = localStorage` ở tham số mặc
  // định: trình duyệt chặn storage (Safari chặn cookie bên thứ ba, iframe
  // sandbox) ném SecurityError NGAY KHI chạm `window.localStorage`, trước cả
  // khi vào `try` → mọi trang công khai thành "Không mở được trang".
  it('chính `window.localStorage` ném khi truy cập → null, không ném (không truyền storage)', () => {
    const goc = Object.getOwnPropertyDescriptor(window, 'localStorage')
    Object.defineProperty(window, 'localStorage', { configurable: true, get: () => { throw new Error('SecurityError') } })
    try {
      expect(docKhoaDangNhap()).toBeNull()
      expect(headerBearer()).toEqual({})
    } finally {
      if (goc) Object.defineProperty(window, 'localStorage', goc)
    }
  })
  it('đọc được key mà app ghi bằng syncStore thật (guard tên key khai lại tại chỗ)', () => {
    updateSyncSettings({ apiKey: 'nk:U:that' })
    expect(docKhoaDangNhap()).toBe('nk:U:that')
    vi.restoreAllMocks()
  })
})
