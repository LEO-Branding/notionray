import { describe, expect, it } from 'vitest'
import { shiftFormulaRows } from './cellRef'

/** Chèn một hàng tại vị trí `at`: mọi hàng từ `at` trở xuống dịch xuống 1. */
function insertAt(at: number) {
  return (oldRow: number) => (oldRow >= at ? oldRow + 1 : oldRow)
}

/** Xoá hàng `at`: hàng đó biến mất, các hàng dưới dịch lên 1. */
function deleteAt(at: number) {
  return (oldRow: number) => {
    if (oldRow === at) return null
    return oldRow > at ? oldRow - 1 : oldRow
  }
}

describe('shiftFormulaRows — chèn hàng', () => {
  it('chèn TRÊN dải thì cả dải dịch xuống', () => {
    // =SUM(B2:B3), chèn hàng tại chỉ số 0 (trước hàng 1)
    expect(shiftFormulaRows('=SUM(B2:B3)', insertAt(0))).toBe('=SUM(B3:B4)')
  })

  it('chèn GIỮA dải thì dải giãn ra', () => {
    // =SUM(B2:B4) tức hàng 1..3; chèn tại chỉ số 2 → hàng 1..4
    expect(shiftFormulaRows('=SUM(B2:B4)', insertAt(2))).toBe('=SUM(B2:B5)')
  })

  it('chèn DƯỚI dải thì dải giữ nguyên', () => {
    expect(shiftFormulaRows('=SUM(B2:B3)', insertAt(5))).toBe('=SUM(B2:B3)')
  })

  it('tham chiếu đơn cũng dịch', () => {
    expect(shiftFormulaRows('=B4*C4', insertAt(0))).toBe('=B5*C5')
  })
})

describe('shiftFormulaRows — xoá hàng', () => {
  it('xoá hàng DƯỚI dải thì dải giữ nguyên', () => {
    expect(shiftFormulaRows('=SUM(B2:B3)', deleteAt(5))).toBe('=SUM(B2:B3)')
  })

  it('xoá hàng TRONG dải thì dải co lại', () => {
    // =SUM(B2:B4) là hàng 1..3; xoá hàng chỉ số 2 → còn hàng 1..2
    expect(shiftFormulaRows('=SUM(B2:B4)', deleteAt(2))).toBe('=SUM(B2:B3)')
  })

  it('xoá hàng là BIÊN ĐẦU của dải thì dải co từ trên', () => {
    // =SUM(B2:B4) là hàng 1..3; xoá hàng 1 → còn hàng 1..2 (các hàng dưới dịch lên)
    expect(shiftFormulaRows('=SUM(B2:B4)', deleteAt(1))).toBe('=SUM(B2:B3)')
  })

  it('xoá đúng hàng bị trỏ TRỰC TIẾP ra #REF', () => {
    expect(shiftFormulaRows('=B4*C4', deleteAt(3))).toBe('=#REF*#REF')
  })

  it('xoá hết dải ra #REF', () => {
    // =SUM(B2:B2) chỉ trỏ hàng 1; xoá hàng 1 thì dải không còn gì
    expect(shiftFormulaRows('=SUM(B2:B2)', deleteAt(1))).toBe('=SUM(#REF)')
  })
})

describe('shiftFormulaRows — không đụng thứ không phải địa chỉ', () => {
  it('giữ nguyên tên hàm và chuỗi', () => {
    expect(shiftFormulaRows('=IF(A1>0; "Xong A1"; "Chưa")', insertAt(0))).toBe(
      '=IF(A2>0; "Xong A1"; "Chưa")',
    )
  })

  it('ô không phải công thức trả về nguyên vẹn', () => {
    expect(shiftFormulaRows('B4 là ô quan trọng', insertAt(0))).toBe('B4 là ô quan trọng')
  })
})

describe('shiftFormulaRows — không ăn nhầm tên hàm dạng Chữ+Số', () => {
  it('LOG10(A1) — tên hàm giữ nguyên, chỉ A1 dịch', () => {
    expect(shiftFormulaRows('=LOG10(A1)', insertAt(0))).toBe('=LOG10(A2)')
  })

  it('LOG2(A1) — một chữ số cũng không bị ăn', () => {
    expect(shiftFormulaRows('=LOG2(A1)', insertAt(0))).toBe('=LOG2(A2)')
  })

  it('ATAN2(A1;B2) — tên hàm giữ nguyên, cả hai địa chỉ dịch đúng', () => {
    expect(shiftFormulaRows('=ATAN2(A1;B2)', insertAt(0))).toBe('=ATAN2(A2;B3)')
  })
})

describe('shiftFormulaRows — chuỗi trích dẫn mồ côi', () => {
  it('số lẻ dấu ngoặc kép thì trả về nguyên vẹn, không dịch gì', () => {
    const source = '=IF(A1>0; "chưa đóng B2 text)'
    expect(shiftFormulaRows(source, insertAt(0))).toBe(source)
  })
})

describe('shiftFormulaRows — mapRow trả giá trị rác', () => {
  it('mapRow trả số âm thì coi như hàng đã bị xoá', () => {
    expect(shiftFormulaRows('=B4', () => -1)).toBe('=#REF')
  })

  it('mapRow trả số không nguyên thì coi như hàng đã bị xoá', () => {
    expect(shiftFormulaRows('=B4', () => 0.5)).toBe('=#REF')
  })
})
