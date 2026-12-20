import { describe, expect, it } from 'vitest'
import { slugify } from './slugify.js'

describe('slugify', () => {
  it('bỏ dấu tiếng Việt', () => {
    expect(slugify('Ghi chú họp thứ hai')).toBe('ghi-chu-hop-thu-hai')
  })

  // đ/Đ KHÔNG phân rã qua NFD — thiếu bước map tay thì "đơn hàng" ra "-n-h-ng".
  it('xử lý đ và Đ', () => {
    expect(slugify('Đơn hàng')).toBe('don-hang')
    expect(slugify('đường dẫn')).toBe('duong-dan')
  })

  it('gộp ký tự lạ thành một dấu gạch, không để gạch thừa hai đầu', () => {
    expect(slugify('  Báo cáo — Q3 / 2026!!  ')).toBe('bao-cao-q3-2026')
  })

  it('title rỗng hoặc không còn ký tự nào dùng được → "trang"', () => {
    expect(slugify('')).toBe('trang')
    expect(slugify('🎉🎉🎉')).toBe('trang')
  })

  it('cắt 60 ký tự và không để lại dấu gạch ở cuối', () => {
    const s = slugify('a'.repeat(58) + ' bcd')
    expect(s.length).toBeLessThanOrEqual(60)
    expect(s.endsWith('-')).toBe(false)
  })
})
