import { describe, expect, it } from 'vitest'
import { chonNgonNguHttp } from './ngonNguHttp.js'

const url = (q = '') => new URL(`https://x.test/p/abc${q}`)

describe('chonNgonNguHttp', () => {
  it('thiếu header → en', () => {
    expect(chonNgonNguHttp(url(), undefined)).toBe('en')
    expect(chonNgonNguHttp(url(), '')).toBe('en')
  })

  it('có thẻ vi bất kỳ → vi, không phân biệt hoa thường', () => {
    expect(chonNgonNguHttp(url(), 'vi-VN')).toBe('vi')
    expect(chonNgonNguHttp(url(), 'en-US,en;q=0.9,VI;q=0.8')).toBe('vi')
  })

  it('thẻ bắt đầu bằng vi (kể cả vie) → vi, như client', () => {
    expect(chonNgonNguHttp(url(), 'vie')).toBe('vi')
    expect(chonNgonNguHttp(url(), 'en;q=0.5, vie-VN;q=0.4')).toBe('vi')
  })

  it('thẻ vi có q=0 bị bỏ', () => {
    expect(chonNgonNguHttp(url(), 'vi;q=0, en')).toBe('en')
    expect(chonNgonNguHttp(url(), 'vi;q=0.0')).toBe('en')
  })

  it('không có vi → en', () => {
    expect(chonNgonNguHttp(url(), 'fr-FR,de;q=0.8')).toBe('en')
  })

  it('?lang= thắng header', () => {
    expect(chonNgonNguHttp(url('?lang=en'), 'vi-VN')).toBe('en')
    expect(chonNgonNguHttp(url('?lang=vi'), 'en-US')).toBe('vi')
  })

  it('?lang= lạ bị bỏ qua, rơi về header', () => {
    expect(chonNgonNguHttp(url('?lang=fr'), 'vi')).toBe('vi')
    expect(chonNgonNguHttp(url('?lang=fr'), undefined)).toBe('en')
  })
})
