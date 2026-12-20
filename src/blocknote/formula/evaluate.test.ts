import { describe, expect, it } from 'vitest'
import { evaluateFormula, FormulaRuntimeError, type EvalContext } from './evaluate'
import { parseFormula } from './parser'
import { cellKey } from './cellRef'
import type { CellAddress } from './types'

/** Dựng ngữ cảnh từ một bảng viết thẳng: luoi['B2'] = '8'. */
function ctxFrom(cells: Record<string, string>): EvalContext {
  return {
    // Lưới "vô hạn" cho các ca ở file này: chúng đo BIỂU THỨC, không đo biên
    // lưới. Ranh giới lưới thật do `computeGrid` dựng và `computeGrid.test.ts`
    // đo — hai ca ngay dưới đây chỉ khoá đúng phần evaluate chịu trách nhiệm.
    trongLuoi: () => true,
    readCell: (addr: CellAddress) => cells[cellKey(addr)] ?? '',
  }
}

/** Ngữ cảnh có lưới hữu hạn: chỉ những ô được liệt kê mới nằm trong lưới. */
function ctxHuuHan(cells: Record<string, string>): EvalContext {
  return {
    trongLuoi: (addr: CellAddress) => cellKey(addr) in cells,
    readCell: (addr: CellAddress) => cells[cellKey(addr)] ?? '',
  }
}

describe('biên lưới', () => {
  it('ô đơn ngoài lưới ném #REF', () => {
    expect(() => evaluateFormula(parseFormula('Z9'), ctxHuuHan({ A1: '1' }))).toThrow(
      FormulaRuntimeError,
    )
  })

  it('dải ô CÓ giao với lưới thì tính phần giao, không ném', () => {
    expect(evaluateFormula(parseFormula('SUM(A1:A9)'), ctxHuuHan({ A1: '10', A2: '20' }))).toBe(30)
  })

  it('dải ô giao RỖNG mới ném #REF', () => {
    try {
      evaluateFormula(parseFormula('SUM(Z1:Z9)'), ctxHuuHan({ A1: '10' }))
      throw new Error('đáng lẽ phải ném')
    } catch (error) {
      expect(error).toBeInstanceOf(FormulaRuntimeError)
      expect((error as FormulaRuntimeError).code).toBe('#REF')
    }
  })
})

function run(source: string, cells: Record<string, string> = {}) {
  return evaluateFormula(parseFormula(source), ctxFrom(cells))
}

describe('số học', () => {
  it('cộng trừ nhân chia', () => {
    expect(run('2+3*4')).toBe(14)
    expect(run('(2+3)*4')).toBe(20)
    expect(run('10/4')).toBe(2.5)
    expect(run('2^10')).toBe(1024)
  })

  it('đọc ô theo địa chỉ', () => {
    expect(run('B2*C2', { B2: '8', C2: '500000' })).toBe(4000000)
  })

  it('đọc số kiểu Việt trong ô', () => {
    expect(run('A1+A2', { A1: '1.000', A2: '2.000' })).toBe(3000)
  })

  it('chia cho 0 ném lỗi #SỐ', () => {
    expect(() => run('1/0')).toThrow(FormulaRuntimeError)
    try {
      run('1/0')
    } catch (error) {
      expect((error as FormulaRuntimeError).code).toBe('#SỐ')
    }
  })

  it('cộng ô chữ ném lỗi #SỐ', () => {
    expect(() => run('A1+1', { A1: 'xin chào' })).toThrow(FormulaRuntimeError)
  })
})

describe('SUM', () => {
  it('cộng một dải', () => {
    expect(run('SUM(B2:B4)', { B2: '8', B3: '20', B4: '2' })).toBe(30)
  })

  it('coi ô chữ và ô rỗng là 0', () => {
    expect(run('SUM(B2:B4)', { B2: '8', B3: 'chưa rõ' })).toBe(8)
  })

  it('nhận nhiều tham số lẫn số lẻ', () => {
    expect(run('SUM(B2:B3; 5)', { B2: '1', B3: '2' })).toBe(8)
  })
})

describe('AVERAGE và COUNT', () => {
  it('AVERAGE bỏ qua ô rỗng, KHÔNG tính vào mẫu số', () => {
    // 3 ô có số, 1 ô rỗng: trung bình là 30/3 chứ không phải 30/4.
    expect(run('AVERAGE(B1:B4)', { B1: '10', B2: '10', B3: '10' })).toBe(10)
  })

  it('COUNT chỉ đếm ô là số', () => {
    expect(run('COUNT(B1:B4)', { B1: '10', B2: 'chữ', B3: '20' })).toBe(2)
  })

  it('COUNTA đếm mọi ô không rỗng', () => {
    expect(run('COUNTA(B1:B4)', { B1: '10', B2: 'chữ', B3: '20' })).toBe(3)
  })

  it('AVERAGE trên dải toàn ô rỗng ném #SỐ chứ không trả 0', () => {
    expect(() => run('AVERAGE(B1:B4)')).toThrow(FormulaRuntimeError)
  })
})

describe('MIN MAX ROUND ABS', () => {
  it('MIN và MAX bỏ qua ô rỗng', () => {
    expect(run('MIN(B1:B3)', { B1: '5', B3: '2' })).toBe(2)
    expect(run('MAX(B1:B3)', { B1: '5', B3: '2' })).toBe(5)
  })

  it('ROUND làm tròn tới số chữ số cho trước', () => {
    expect(run('ROUND(2.345; 2)')).toBe(2.35)
    expect(run('ROUND(2.5)')).toBe(3)
  })

  it('ABS lấy trị tuyệt đối', () => {
    expect(run('ABS(0-7)')).toBe(7)
  })
})

describe('IF AND OR NOT', () => {
  it('IF chọn nhánh theo điều kiện', () => {
    expect(run('IF(A1>5; "Cao"; "Thấp")', { A1: '9' })).toBe('Cao')
    expect(run('IF(A1>5; "Cao"; "Thấp")', { A1: '1' })).toBe('Thấp')
  })

  it('so sánh bằng dùng một dấu bằng', () => {
    expect(run('IF(A1=100; "Xong"; "Chưa")', { A1: '100' })).toBe('Xong')
  })

  it('so sánh khác dùng <>', () => {
    expect(run('IF(A1<>100; "Chưa"; "Xong")', { A1: '99' })).toBe('Chưa')
  })

  it('AND OR NOT', () => {
    expect(run('AND(1>0; 2>1)')).toBe(true)
    expect(run('OR(1>2; 2>1)')).toBe(true)
    expect(run('NOT(1>2)')).toBe(true)
  })
})

describe('hàm định dạng', () => {
  it('VND trả chuỗi đã định dạng', () => {
    expect(run('VND(B2*C2)', { B2: '8', C2: '500000' })).toBe('4.000.000 ₫')
  })

  it('USD dùng chuẩn Mỹ', () => {
    expect(run('USD(1234.56)')).toBe('$1,234.56')
  })

  it('PCT nhân trăm', () => {
    expect(run('PCT(A1/A2)', { A1: '62', A2: '100' })).toBe('62%')
  })
})

describe('tên hàm lạ', () => {
  it('ném #CT', () => {
    try {
      run('KHONGCO(1)')
      throw new Error('đáng lẽ phải ném')
    } catch (error) {
      expect((error as FormulaRuntimeError).code).toBe('#CT')
    }
  })
})

describe('đối số ô đơn lẻ theo cùng luật với dải', () => {
  // Bẫy đã đo: nhánh `single` từng gọi thẳng `toNumber`/ luôn `count += 1`,
  // trong khi nhánh `list` áp luật bỏ-qua-ô-rỗng-và-chữ qua `parseNumber`.
  // Hai luật khác nhau cho CÙNG một ô khiến kết quả đổi chỉ vì người dùng gõ
  // tham chiếu rời rạc (`B2;B5;B8`) thay vì viết dải (`B2:B8`). Mỗi test bên
  // dưới kiểm cả hai cách viết cho ra CÙNG một kết quả — đó là bất biến.

  it('COUNTA trên ô rỗng ra 0, khớp dạng dải', () => {
    expect(run('COUNTA(A1)', {})).toBe(0)
    expect(run('COUNTA(A1:A1)', {})).toBe(0)
  })

  it('AVERAGE bỏ qua ô rỗng khi liệt kê rời rạc, khớp dạng dải', () => {
    const cells = { B2: '10', B4: '20' } // B3 rỗng
    expect(run('AVERAGE(B2;B3;B4)', cells)).toBe(15)
    expect(run('AVERAGE(B2:B4)', cells)).toBe(15)
  })

  it('SUM coi ô rỗng và ô chữ là 0 khi liệt kê rời rạc, khớp dạng dải', () => {
    const cells = { B2: '8', B3: 'chưa rõ' } // B4 rỗng
    expect(run('SUM(B2;B3;B4)', cells)).toBe(8)
    expect(run('SUM(B2:B4)', cells)).toBe(8)
  })

  it('COUNT chỉ đếm ô là số khi liệt kê rời rạc, khớp dạng dải', () => {
    const cells = { A1: '10', A2: 'chữ', A3: '20' }
    expect(run('COUNT(A1;A2;A3)', cells)).toBe(2)
    expect(run('COUNT(A1:A3)', cells)).toBe(2)
  })
})

describe('tràn số và giá trị không hữu hạn', () => {
  // Bẫy đã đo: `Number.isNaN` chỉ gác ĐẦU VÀO của phép tính, không gác KẾT
  // QUẢ. `10^1000` là hai số hữu hạn nhưng ra `Infinity`; `Infinity - Infinity`
  // ra `NaN` — và `formatValue` sẽ in thẳng chuỗi tiếng Anh "NaN"/"∞" vào ô
  // bảng báo giá tiếng Việt nếu không chặn ở đây.

  it('luỹ thừa tràn số ném #SỐ thay vì trả Infinity', () => {
    try {
      run('10^1000')
      throw new Error('đáng lẽ phải ném')
    } catch (error) {
      expect(error).toBeInstanceOf(FormulaRuntimeError)
      expect((error as FormulaRuntimeError).code).toBe('#SỐ')
    }
  })

  it('Infinity trừ Infinity ném #SỐ thay vì trả NaN', () => {
    try {
      run('(10^1000)-(10^1000)')
      throw new Error('đáng lẽ phải ném')
    } catch (error) {
      expect(error).toBeInstanceOf(FormulaRuntimeError)
      expect((error as FormulaRuntimeError).code).toBe('#SỐ')
    }
  })

  it('ROUND với số chữ số quá lớn ném #SỐ thay vì trả NaN', () => {
    try {
      run('ROUND(1; 500)')
      throw new Error('đáng lẽ phải ném')
    } catch (error) {
      expect(error).toBeInstanceOf(FormulaRuntimeError)
      expect((error as FormulaRuntimeError).code).toBe('#SỐ')
    }
  })
})

describe('dải ô quá lớn', () => {
  it('SUM trên dải vượt trần số ô ném #REF thay vì trải mảng khổng lồ', () => {
    // A1:A99999999 là gần trăm triệu ô. Không có trần thì expandRange dựng
    // mảng khổng lồ ngay trong evalArg — và plugin decoration tính
    // lại trên MỖI transaction, nên đây là treo editor sau từng phím gõ.
    try {
      run('SUM(A1:A99999999)')
      throw new Error('đáng lẽ phải ném')
    } catch (error) {
      expect(error).toBeInstanceOf(FormulaRuntimeError)
      expect((error as FormulaRuntimeError).code).toBe('#REF')
    }
  })
})
