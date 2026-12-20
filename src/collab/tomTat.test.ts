import { describe, it, expect } from 'vitest'
import { TRAN_TOM_TAT, chuanHoaTomTat } from './tomTat'

describe('chuanHoaTomTat — một dòng chỉ mục ≤ 200 ký tự', () => {
  it('trần là 200', () => {
    expect(TRAN_TOM_TAT).toBe(200)
  })

  it('sai kiểu / rỗng / toàn khoảng trắng → undefined (một hình dạng cho "chưa có")', () => {
    expect(chuanHoaTomTat(undefined)).toBeUndefined()
    expect(chuanHoaTomTat(null)).toBeUndefined()
    expect(chuanHoaTomTat(7)).toBeUndefined()
    expect(chuanHoaTomTat('')).toBeUndefined()
    expect(chuanHoaTomTat('  \n\t ')).toBeUndefined()
  })

  it('trim và gộp mọi run khoảng trắng + xuống dòng thành MỘT dấu cách', () => {
    expect(chuanHoaTomTat('  Tóm tắt\n\ncó   xuống\tdòng  ')).toBe('Tóm tắt có xuống dòng')
    expect(chuanHoaTomTat('a\r\nb')).toBe('a b')
  })

  it('cắt về trần SAU khi gộp khoảng trắng (gộp trước để không phí chỗ cho dấu cách thừa)', () => {
    const dai = ('x'.repeat(150) + '   ' + 'y'.repeat(150))
    const ra = chuanHoaTomTat(dai)!
    expect(ra).toHaveLength(TRAN_TOM_TAT)
    expect(ra.startsWith('x'.repeat(150) + ' y')).toBe(true)
  })

  it('giữ nguyên markdown bên trong (không render, không strip)', () => {
    expect(chuanHoaTomTat('**Đậm** và [link](?page=abc)')).toBe('**Đậm** và [link](?page=abc)')
  })
})
