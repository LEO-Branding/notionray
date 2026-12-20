import { describe, expect, it } from 'vitest'
import { parseCellNumber } from './numberParse'

describe('parseCellNumber', () => {
  it('luật 1 — có cả chấm và phẩy: chấm là nhóm nghìn, phẩy là thập phân', () => {
    expect(parseCellNumber('1.234.567,89')).toBe(1234567.89)
    expect(parseCellNumber('1.000,5')).toBe(1000.5)
  })

  it('luật 2 — chỉ có phẩy: phẩy là thập phân', () => {
    expect(parseCellNumber('12,5')).toBe(12.5)
    expect(parseCellNumber('0,25')).toBe(0.25)
  })

  it('luật 3a — chỉ có chấm, khớp mẫu nhóm nghìn: là nhóm nghìn', () => {
    expect(parseCellNumber('1.234')).toBe(1234)
    expect(parseCellNumber('1.234.567')).toBe(1234567)
  })

  it('luật 3b — chỉ có chấm, KHÔNG khớp mẫu nhóm nghìn: là thập phân', () => {
    expect(parseCellNumber('1.5')).toBe(1.5)
    expect(parseCellNumber('1.23')).toBe(1.23)
    expect(parseCellNumber('1.2345')).toBe(1.2345)
  })

  it('số nguyên trần', () => {
    expect(parseCellNumber('500000')).toBe(500000)
    expect(parseCellNumber('0')).toBe(0)
  })

  it('số âm', () => {
    expect(parseCellNumber('-1.234')).toBe(-1234)
    expect(parseCellNumber('-12,5')).toBe(-12.5)
  })

  it('bỏ qua ký hiệu tiền tệ và khoảng trắng hai đầu', () => {
    expect(parseCellNumber('500.000 ₫')).toBe(500000)
    expect(parseCellNumber(' 1.234 ')).toBe(1234)
    expect(parseCellNumber('$1,234.56')).toBe(1234.56)
  })

  it('luật 3c — nhóm nghìn KHÔNG bắt đầu bằng 0, nên 0.125 là thập phân', () => {
    // Không nhóm nghìn nào viết là `0.125`. Mẫu cũ nhận cả nhóm đầu bằng 0 nên
    // hệ số/tỉ lệ chiết khấu dán từ nguồn tiếng Anh (`0.125`) đọc ra 125 — sai
    // ĐÚNG 1000 LẦN, và 125 vẫn là số hợp lệ nên không mã lỗi nào chặn lại.
    expect(parseCellNumber('0.125')).toBe(0.125)
    expect(parseCellNumber('0.500')).toBe(0.5)
    expect(parseCellNumber('-0.750')).toBe(-0.75)
    // Nhóm nghìn thật vẫn phải đọc đúng như cũ.
    expect(parseCellNumber('1.234')).toBe(1234)
    expect(parseCellNumber('100.125')).toBe(100125)
  })

  it('phần trăm đọc ra TỈ LỆ, không phải con số đứng trước dấu %', () => {
    // Vế đọc ngược của `formatPercent`, vốn nhân 100 rồi mới gắn `%`. Chỉ gỡ
    // dấu `%` mà quên chia 100 thì `62%` thành 62 — sai đúng 100 lần, và sai
    // lặng lẽ vì 62 vẫn là một con số hợp lệ.
    expect(parseCellNumber('62%')).toBe(0.62)
    expect(parseCellNumber('62,5%')).toBe(0.625)
    expect(parseCellNumber('1.234%')).toBe(12.34)
    expect(parseCellNumber('-50%')).toBe(-0.5)
  })

  it('luật 4 — không khớp gì thì không phải số', () => {
    expect(parseCellNumber('abc')).toBeNull()
    expect(parseCellNumber('12abc')).toBeNull()
    expect(parseCellNumber('1.2.3,4,5')).toBeNull()
  })

  it('ô rỗng KHÁC số 0 — trả null để AVERAGE bỏ qua được', () => {
    expect(parseCellNumber('')).toBeNull()
    expect(parseCellNumber('   ')).toBeNull()
  })
})
