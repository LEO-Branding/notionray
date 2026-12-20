import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { dungNgonNgu } from '../../test/ngonNgu'
import { computeGrid } from './computeGrid'
import type { CellResult } from './types'

/** Kết quả lỗi của ô đầu tiên (A1) hoặc ô chỉ định. */
function loiCuaO(grid: string[][], row = 0, col = 0): Extract<CellResult, { kind: 'error' }> {
  const result = computeGrid(grid).get(`${String.fromCharCode(65 + col)}${row + 1}`)
  if (result === undefined || result.kind !== 'error') throw new Error('ô này đáng lẽ phải lỗi')
  return result
}

describe('thông báo lỗi công thức theo ngôn ngữ UI', () => {
  beforeEach(() => dungNgonNgu('en'))
  afterEach(() => dungNgonNgu('vi'))

  const CA_LOI: ReadonlyArray<{ ten: string; luoi: string[][]; code: string; message: string }> = [
    { ten: 'ngoặc thiếu', luoi: [['=(1 2']], code: '#CT', message: 'Missing closing parenthesis' },
    {
      ten: 'địa chỉ sai',
      luoi: [['=A0']],
      code: '#CT',
      message: 'An opening parenthesis must follow A',
    },
    { ten: 'hàm không tồn tại', luoi: [['=FOO(1)']], code: '#CT', message: 'No function named FOO' },
    {
      ten: 'tham chiếu vòng',
      luoi: [['=A2'], ['=A1']],
      code: '#VÒNG',
      message: 'The formula refers to itself in a loop',
    },
    {
      ten: 'dải ô quá trần',
      luoi: [['=SUM(A1:A99999)']],
      code: '#REF',
      message: 'Range too large: over the limit of 10000 cells',
    },
    { ten: 'không phải số', luoi: [['=ROUND("x";2)']], code: '#SỐ', message: 'Not a number: x' },
    { ten: 'ký tự lạ', luoi: [['=1 @ 2']], code: '#CT', message: 'Unrecognized character: @' },
    { ten: 'chuỗi chưa đóng', luoi: [['=SUM("abc']], code: '#CT', message: 'Unclosed string: closing quote missing' },
    { ten: 'chia cho 0', luoi: [['=1/0']], code: '#SỐ', message: 'Division by zero' },
    { ten: 'địa chỉ ngoài bảng', luoi: [['=A5']], code: '#REF', message: 'Address points outside the table' },
  ]

  it.each(CA_LOI)('$ten: message tiếng Anh, đủ tham số, code giữ nguyên', ({ luoi, code, message }) => {
    const loi = loiCuaO(luoi)
    expect(loi.code).toBe(code)
    expect(loi.message).toBe(message)
    expect(loi.message).not.toMatch(/[{}]/)
    expect(loi.message).not.toMatch(/editor\./)
  })

  it('ô trỏ tới ô lỗi nêu địa chỉ ô đó', () => {
    const loi = loiCuaO([['=1/0'], ['=A1+1']], 1)
    expect(loi.code).toBe('#SỐ')
    expect(loi.message).toBe('Cell A1 has an error')
  })

  it('cùng công thức ở UI vi vẫn ra thông báo tiếng Việt', async () => {
    await dungNgonNgu('vi')
    expect(loiCuaO([['=1/0']]).message).toBe('Chia cho 0')
  })
})
