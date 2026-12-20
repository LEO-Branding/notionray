import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { dungNgonNgu } from '../test/ngonNgu'
import { dinhDangNgay, nhanMoc } from './dinhDangThoiGian'

// Múi giờ máy chạy test không cố định → dựng mốc bằng giờ ĐỊA PHƯƠNG.
const luc = (y: number, m: number, d: number, h: number, mi = 0) => new Date(y, m - 1, d, h, mi)
const bayGio = luc(2026, 9, 10, 15, 30)

describe('dinhDangNgay', () => {
  it('ISO hợp lệ → d/m/yyyy theo vi-VN (đúng chuỗi TrashModal/ApiKeyModal đang hiện)', () => {
    // `toLocaleDateString('vi-VN')` của Node 22 KHÔNG pad 0 ("3/9/2026") — chốt
    // đúng chuỗi thật để refactor hai modal không đổi hiển thị. KHÔNG tự pad tay.
    expect(dinhDangNgay(luc(2026, 9, 3, 12).toISOString())).toBe('3/9/2026')
  })
  it('chuỗi hỏng → rỗng, không ném', () => {
    expect(dinhDangNgay('không phải ngày')).toBe('')
  })
})

describe('nhanMoc', () => {
  it('cùng ngày địa phương → "Hôm nay HH:mm"', () => {
    expect(nhanMoc(luc(2026, 9, 10, 9, 5).toISOString(), bayGio)).toBe('Hôm nay 09:05')
  })
  it('hôm qua theo NGÀY địa phương, kể cả cách nhau dưới 24 giờ', () => {
    expect(nhanMoc(luc(2026, 9, 9, 23, 0).toISOString(), bayGio)).toBe('Hôm qua 23:00')
  })
  it('cùng năm, ngày khác → "dd/mm HH:mm"', () => {
    expect(nhanMoc(luc(2026, 9, 3, 14, 0).toISOString(), bayGio)).toBe('03/09 14:00')
  })
  it('khác năm → có năm', () => {
    expect(nhanMoc(luc(2025, 12, 31, 8, 0).toISOString(), bayGio)).toBe('31/12/2025 08:00')
  })
  it('hỏng → rỗng', () => {
    expect(nhanMoc('x', bayGio)).toBe('')
  })
})

describe('theo ngôn ngữ en', () => {
  beforeEach(() => dungNgonNgu('en'))
  afterEach(() => dungNgonNgu('vi'))

  it('cùng ngày / hôm qua dùng nhãn tiếng Anh', () => {
    expect(nhanMoc(luc(2026, 9, 10, 9, 5).toISOString(), bayGio)).toBe('Today 09:05')
    expect(nhanMoc(luc(2026, 9, 9, 23, 0).toISOString(), bayGio)).toBe('Yesterday 23:00')
  })
  it('ngày cũ hơn theo thứ tự tháng/ngày của en-US', () => {
    expect(nhanMoc(luc(2026, 9, 3, 14, 0).toISOString(), bayGio)).toBe('09/03 14:00')
    expect(nhanMoc(luc(2025, 12, 31, 8, 0).toISOString(), bayGio)).toBe('12/31/2025 08:00')
  })
  it('dinhDangNgay khớp toLocaleDateString en-US', () => {
    const iso = luc(2026, 9, 3, 12).toISOString()
    expect(dinhDangNgay(iso)).toBe(new Date(iso).toLocaleDateString('en-US'))
  })
})
