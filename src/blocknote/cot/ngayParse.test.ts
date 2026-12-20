import { describe, it, expect } from 'vitest'
import { parseCellDate } from './ngayParse'

/** Mốc nửa đêm địa phương, dựng bằng chính API mà hàm phải khớp. */
function nuaDem(nam: number, thang: number, ngay: number): number {
  const d = new Date(nam, thang - 1, ngay)
  d.setFullYear(nam) // Gỡ quirk: năm 0–99 bị ánh xạ lên 1900–1999
  return d.getTime()
}

describe('parseCellDate', () => {
  it('đọc dd/mm/yyyy', () => {
    expect(parseCellDate('15/08/2026')).toBe(nuaDem(2026, 8, 15))
  })

  it('đọc d/m/yyyy không có số 0 đứng đầu', () => {
    expect(parseCellDate('5/8/2026')).toBe(nuaDem(2026, 8, 5))
  })

  it('đọc ISO yyyy-mm-dd', () => {
    expect(parseCellDate('2026-08-15')).toBe(nuaDem(2026, 8, 15))
  })

  it('bỏ khoảng trắng thừa hai đầu', () => {
    expect(parseCellDate('  15/08/2026  ')).toBe(nuaDem(2026, 8, 15))
  })

  it('chuỗi rác → null', () => {
    expect(parseCellDate('hôm qua')).toBeNull()
    expect(parseCellDate('')).toBeNull()
    expect(parseCellDate('15/08')).toBeNull()
  })

  it('ngày không tồn tại → null, KHÔNG tự cuộn sang tháng sau', () => {
    // `new Date(2026, 1, 29)` cho ra 01/03 — im lặng và sai. Phải chặn.
    expect(parseCellDate('29/02/2026')).toBeNull()
    expect(parseCellDate('31/04/2026')).toBeNull()
    expect(parseCellDate('00/01/2026')).toBeNull()
    expect(parseCellDate('15/13/2026')).toBeNull()
  })

  it('năm dưới 100 không bị JavaScript ánh xạ sang thế kỷ 20', () => {
    const moc = parseCellDate('01/01/0099')
    expect(moc).not.toBeNull()
    const d = new Date(moc as number)
    expect(d.getFullYear()).toBe(99)
    expect(d.getMonth()).toBe(0)
    expect(d.getDate()).toBe(1)
    expect(d.getHours()).toBe(0) // vẫn phải là nửa đêm ĐỊA PHƯƠNG
  })

  it('năm dưới 100 dạng ISO cũng không bị ánh xạ', () => {
    const moc = parseCellDate('0099-01-01')
    expect(moc).not.toBeNull()
    const d = new Date(moc as number)
    expect(d.getFullYear()).toBe(99)
    expect(d.getMonth()).toBe(0)
    expect(d.getDate()).toBe(1)
    expect(d.getHours()).toBe(0)
  })

  it('năm nhuận thật thì đọc được', () => {
    expect(parseCellDate('29/02/2024')).toBe(nuaDem(2024, 2, 29))
  })
})
