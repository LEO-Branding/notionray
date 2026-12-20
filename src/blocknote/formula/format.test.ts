import { describe, expect, it } from 'vitest'
import { formatDefault, formatPercent, formatUsd, formatValue, formatVnd } from './format'

describe('formatDefault', () => {
  it('nhóm nghìn kiểu Việt bằng dấu chấm', () => {
    expect(formatDefault(1234567)).toBe('1.234.567')
  })

  it('cắt đuôi thập phân khi số tròn', () => {
    expect(formatDefault(1000)).toBe('1.000')
  })

  it('giữ tối đa 2 chữ số thập phân, dùng dấu phẩy', () => {
    expect(formatDefault(1234.5)).toBe('1.234,5')
    expect(formatDefault(1234.567)).toBe('1.234,57')
  })

  it('số âm giữ dấu', () => {
    expect(formatDefault(-1234)).toBe('-1.234')
  })
})

describe('formatVnd', () => {
  it('nhóm nghìn kiểu Việt kèm ký hiệu đồng', () => {
    expect(formatVnd(14000000)).toBe('14.000.000 ₫')
  })
})

describe('formatUsd', () => {
  it('dùng chuẩn Mỹ: phẩy nhóm nghìn, chấm thập phân, luôn 2 số lẻ', () => {
    expect(formatUsd(1234.56)).toBe('$1,234.56')
    expect(formatUsd(1000)).toBe('$1,000.00')
  })
})

describe('formatPercent', () => {
  it('nhân 100 và thêm dấu phần trăm', () => {
    expect(formatPercent(0.62)).toBe('62%')
  })

  it('làm tròn tới 2 chữ số thập phân', () => {
    expect(formatPercent(0.6234)).toBe('62,34%')
  })
})

describe('formatValue', () => {
  it('số đi qua formatDefault', () => {
    expect(formatValue(1234567)).toBe('1.234.567')
  })

  it('chuỗi giữ nguyên', () => {
    expect(formatValue('Xong')).toBe('Xong')
  })

  it('boolean hiện tiếng Việt', () => {
    expect(formatValue(true)).toBe('ĐÚNG')
    expect(formatValue(false)).toBe('SAI')
  })

  it('chuỗi đã định dạng sẵn đi qua nguyên vẹn', () => {
    expect(formatValue('14.000.000 ₫')).toBe('14.000.000 ₫')
  })
})
