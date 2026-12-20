import { describe, expect, it } from 'vitest'
import { parseFormula } from './parser'
import { FormulaSyntaxError } from './tokenizer'

describe('parseFormula', () => {
  it('nhân chia ưu tiên hơn cộng trừ', () => {
    expect(parseFormula('1+2*3')).toEqual({
      kind: 'binary',
      op: '+',
      left: { kind: 'number', value: 1 },
      right: {
        kind: 'binary',
        op: '*',
        left: { kind: 'number', value: 2 },
        right: { kind: 'number', value: 3 },
      },
    })
  })

  it('ngoặc đảo được thứ tự', () => {
    const ast = parseFormula('(1+2)*3')
    expect(ast).toMatchObject({ kind: 'binary', op: '*' })
  })

  it('cộng trừ kết hợp trái: 10-3-2 là (10-3)-2', () => {
    expect(parseFormula('10-3-2')).toEqual({
      kind: 'binary',
      op: '-',
      left: {
        kind: 'binary',
        op: '-',
        left: { kind: 'number', value: 10 },
        right: { kind: 'number', value: 3 },
      },
      right: { kind: 'number', value: 2 },
    })
  })

  it('dấu trừ một ngôi', () => {
    expect(parseFormula('-A1')).toEqual({
      kind: 'unary',
      op: '-',
      operand: { kind: 'ref', addr: { row: 0, col: 0 } },
    })
  })

  it('gọi hàm với nhiều tham số ngăn bằng chấm phẩy', () => {
    expect(parseFormula('ROUND(A1; 2)')).toEqual({
      kind: 'call',
      name: 'ROUND',
      args: [
        { kind: 'ref', addr: { row: 0, col: 0 } },
        { kind: 'number', value: 2 },
      ],
    })
  })

  it('gọi hàm không tham số', () => {
    expect(parseFormula('SUM()')).toEqual({ kind: 'call', name: 'SUM', args: [] })
  })

  it('dải ô thành node range', () => {
    expect(parseFormula('SUM(B2:B3)')).toEqual({
      kind: 'call',
      name: 'SUM',
      args: [
        {
          kind: 'range',
          range: { from: { row: 1, col: 1 }, to: { row: 2, col: 1 } },
        },
      ],
    })
  })

  it('so sánh có ưu tiên thấp nhất', () => {
    expect(parseFormula('A1+1>B1')).toMatchObject({ kind: 'binary', op: '>' })
  })

  it('thiếu ngoặc đóng là lỗi cú pháp', () => {
    expect(() => parseFormula('SUM(B2:B3')).toThrow(FormulaSyntaxError)
  })

  it('toán tử thừa là lỗi cú pháp', () => {
    expect(() => parseFormula('1+')).toThrow(FormulaSyntaxError)
  })

  it('token thừa sau biểu thức là lỗi cú pháp', () => {
    expect(() => parseFormula('1 2')).toThrow(FormulaSyntaxError)
  })
})
