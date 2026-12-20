import { describe, expect, it } from 'vitest'
import { homNayISO } from './today'

describe('homNayISO', () => {
  it('trả về chuỗi đúng dạng YYYY-MM-DD', () => {
    expect(homNayISO()).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  it('dùng ngày theo giờ ĐỊA PHƯƠNG, không phải UTC', () => {
    const now = new Date()
    const mong = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
      now.getDate(),
    ).padStart(2, '0')}`
    expect(homNayISO()).toBe(mong)
  })
})
