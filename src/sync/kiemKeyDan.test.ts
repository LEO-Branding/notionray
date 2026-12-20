import { describe, expect, it } from 'vitest'
import { chuanHoaKeyDan } from './kiemKeyDan'

const KEY = 'nk:u1:' + 'a'.repeat(64)

describe('chuanHoaKeyDan', () => {
  it('trim khoảng trắng và xuống dòng quanh key hợp lệ', () => {
    expect(chuanHoaKeyDan('  ' + KEY + '\n')).toBe(KEY)
  })

  it('từ chối key sai định dạng', () => {
    expect(chuanHoaKeyDan('nk:u1:xyz')).toBeNull()
    expect(chuanHoaKeyDan('')).toBeNull()
    expect(chuanHoaKeyDan('nk:u1:' + 'A'.repeat(64))).toBeNull()
    expect(chuanHoaKeyDan('nk:u1:' + 'a'.repeat(65))).toBeNull()
    expect(chuanHoaKeyDan('xx:u1:' + 'a'.repeat(64))).toBeNull()
  })

  it('từ chối key có khoảng trắng hoặc dấu hai chấm trong userId', () => {
    expect(chuanHoaKeyDan('nk:u 1:' + 'a'.repeat(64))).toBeNull()
    expect(chuanHoaKeyDan('nk:u:1:' + 'a'.repeat(64))).toBeNull()
  })
})
