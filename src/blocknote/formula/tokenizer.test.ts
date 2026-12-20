import { describe, expect, it } from 'vitest'
import { FormulaSyntaxError, tokenize } from './tokenizer'

describe('tokenize', () => {
  it('tách lời gọi hàm có dải ô', () => {
    expect(tokenize('SUM(B2:B3)')).toEqual([
      { kind: 'ident', text: 'SUM' },
      { kind: 'lparen' },
      { kind: 'range', text: 'B2:B3' },
      { kind: 'rparen' },
    ])
  })

  it('tách phép nhân hai ô', () => {
    expect(tokenize('B4*C4')).toEqual([
      { kind: 'ref', text: 'B4' },
      { kind: 'op', text: '*' },
      { kind: 'ref', text: 'C4' },
    ])
  })

  it('dấu chấm phẩy là phân tách tham số, dấu chấm là thập phân', () => {
    expect(tokenize('ROUND(A1; 2.5)')).toEqual([
      { kind: 'ident', text: 'ROUND' },
      { kind: 'lparen' },
      { kind: 'ref', text: 'A1' },
      { kind: 'semi' },
      { kind: 'number', value: 2.5 },
      { kind: 'rparen' },
    ])
  })

  it('đọc chuỗi trong ngoặc kép', () => {
    expect(tokenize('"Xong"')).toEqual([{ kind: 'string', value: 'Xong' }])
  })

  it('đọc toán tử so sánh hai ký tự', () => {
    expect(tokenize('A1<=B1')).toEqual([
      { kind: 'ref', text: 'A1' },
      { kind: 'op', text: '<=' },
      { kind: 'ref', text: 'B1' },
    ])
    expect(tokenize('A1<>B1')[1]).toEqual({ kind: 'op', text: '<>' })
  })

  it('bỏ qua khoảng trắng', () => {
    expect(tokenize('  A1  +  B1  ')).toHaveLength(3)
  })

  it('ký tự lạ ném FormulaSyntaxError', () => {
    expect(() => tokenize('A1 # B1')).toThrow(FormulaSyntaxError)
  })

  it('chuỗi không đóng ngoặc kép ném FormulaSyntaxError', () => {
    expect(() => tokenize('"chưa đóng')).toThrow(FormulaSyntaxError)
  })
})
