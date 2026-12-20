import { describe, expect, it } from 'vitest'
import { cellKey, expandRange, formatCellRef, parseCellRef, parseRange } from './cellRef'

describe('parseCellRef', () => {
  it('A1 là ô đầu tiên, đánh số từ 0', () => {
    expect(parseCellRef('A1')).toEqual({ row: 0, col: 0 })
  })

  it('B4 đọc đúng cột và hàng', () => {
    expect(parseCellRef('B4')).toEqual({ row: 3, col: 1 })
  })

  it('cột hai chữ cái: AA1 là cột thứ 27', () => {
    expect(parseCellRef('AA1')).toEqual({ row: 0, col: 26 })
  })

  it('chữ thường vẫn đọc được', () => {
    expect(parseCellRef('b4')).toEqual({ row: 3, col: 1 })
  })

  it('không phải địa chỉ thì trả null', () => {
    expect(parseCellRef('SUM')).toBeNull()
    expect(parseCellRef('A0')).toBeNull()
    expect(parseCellRef('1A')).toBeNull()
    expect(parseCellRef('')).toBeNull()
  })
})

describe('formatCellRef', () => {
  it('là phép nghịch đảo của parseCellRef', () => {
    for (const text of ['A1', 'B4', 'Z9', 'AA1', 'AB12']) {
      expect(formatCellRef(parseCellRef(text)!)).toBe(text)
    }
  })
})

describe('parseRange', () => {
  it('đọc dải trong một cột', () => {
    expect(parseRange('B2:B3')).toEqual({
      from: { row: 1, col: 1 },
      to: { row: 2, col: 1 },
    })
  })

  it('chuẩn hoá dải viết ngược: B3:B2 thành B2:B3', () => {
    expect(parseRange('B3:B2')).toEqual({
      from: { row: 1, col: 1 },
      to: { row: 2, col: 1 },
    })
  })

  it('không phải dải thì trả null', () => {
    expect(parseRange('B2')).toBeNull()
  })
})

describe('expandRange', () => {
  it('trải dải một cột theo thứ tự hàng', () => {
    expect(expandRange(parseRange('B2:B4')!)).toEqual([
      { row: 1, col: 1 },
      { row: 2, col: 1 },
      { row: 3, col: 1 },
    ])
  })

  it('trải dải chữ nhật theo hàng trước, cột sau', () => {
    expect(expandRange(parseRange('A1:B2')!)).toEqual([
      { row: 0, col: 0 },
      { row: 0, col: 1 },
      { row: 1, col: 0 },
      { row: 1, col: 1 },
    ])
  })
})

describe('cellKey', () => {
  it('khoá là chính địa chỉ dạng chữ', () => {
    expect(cellKey({ row: 3, col: 1 })).toBe('B4')
  })
})
