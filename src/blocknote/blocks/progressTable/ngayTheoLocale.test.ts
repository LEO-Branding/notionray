import { afterEach, describe, expect, it } from 'vitest'
import { dungNgonNgu } from '../../../test/ngonNgu'
import { formatNgay } from './progressModel'
import { ngayTheoLocale } from './ngayTheoLocale'

afterEach(() => dungNgonNgu('vi'))

describe('ngayTheoLocale', () => {
  it('vi: ngày không tồn tại không bị Date đẩy sang tháng sau', async () => {
    await dungNgonNgu('vi')
    expect(ngayTheoLocale('2026-02-30', 'ngan')).toBe('30/02')
    expect(formatNgay('2026-08-10')).toBe('10/08/2026')
  })

  it('en: tháng trước ngày', async () => {
    await dungNgonNgu('en')
    expect(ngayTheoLocale('2026-08-10', 'ngan')).toBe('08/10')
    expect(ngayTheoLocale('2026-08-10', 'dayDu')).toBe('08/10/2026')
    expect(formatNgay('2026-08-10')).toBe('08/10/2026')
  })

  it('chuỗi sai dạng trả rỗng', async () => {
    await dungNgonNgu('vi')
    expect(formatNgay('abc')).toBe('')
    expect(ngayTheoLocale('abc', 'ngan')).toBe('')
    expect(ngayTheoLocale('2026-08-10xyz', 'dayDu')).toBe('')
  })
})
