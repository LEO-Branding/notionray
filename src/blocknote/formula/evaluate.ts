import { t } from '../../i18n/dich'
import { expandRange } from './cellRef'
import { FUNCTIONS, FormulaRuntimeError, type EvalArg } from './functions'
import { parseCellNumber } from './numberParse'
import type { FormulaNode } from './parser'
import {
  MA_LOI_CU_PHAP,
  MA_LOI_SO,
  MA_LOI_THAM_CHIEU,
  type CellAddress,
  type CellValue,
} from './types'

export { FormulaRuntimeError } from './functions'

export interface EvalContext {
  /** Text thô của một ô. Ô rỗng TRONG lưới trả chuỗi rỗng. */
  readCell(addr: CellAddress): string
  /**
   * Địa chỉ có nằm trong lưới không.
   *
   * Bảng của BlockNote hữu hạn, khác bảng tính vô hạn của Sheets: một địa chỉ
   * ngoài lưới là lỗi gõ nhầm chứ không phải một ô trống hợp lệ, và trả 0 cho
   * nó là để người dùng nhận một con số trông như thật.
   */
  trongLuoi(addr: CellAddress): boolean
}

const FUNCTION_CONTEXT = { parseNumber: parseCellNumber }

/**
 * Trần số ô một dải được phép trải ra. Không có trần thì `=SUM(A1:A99999999)`
 * dựng mảng gần trăm triệu phần tử — mà plugin decoration tính lại trên MỖI
 * transaction, nên đó là treo editor sau từng phím gõ chứ không phải một lần chậm.
 * `#REF` là đúng mã: spec xếp "địa chỉ trỏ ra ngoài bảng" vào mã này.
 */
const MAX_RANGE_CELLS = 10_000

function readValue(ctx: EvalContext, addr: CellAddress): CellValue {
  const text = ctx.readCell(addr)
  const parsed = parseCellNumber(text)
  return parsed === null ? text : parsed
}

function compare(op: string, left: CellValue, right: CellValue): boolean {
  if (op === '=') return left === right
  if (op === '<>') return left !== right
  if (typeof left !== 'number' || typeof right !== 'number') {
    throw new FormulaRuntimeError(MA_LOI_SO, t('editor.congThuc.soSanhCanSo'))
  }
  if (op === '<') return left < right
  if (op === '>') return left > right
  if (op === '<=') return left <= right
  if (op === '>=') return left >= right
  // KHÔNG để `>=` làm nhánh mặc định. Danh sách toán tử so sánh đang bị chép
  // tay ở ba chỗ (`COMPARE_OPS` trong parser, mảng literal ngay dưới đây, và
  // chuỗi `if` này) mà không type nào ép chúng khớp nhau; thêm một toán tử mà
  // quên một chỗ thì nó rơi vào nhánh mặc định và bị tính NHẦM thành `>=` —
  // ra kết quả sai, không mã lỗi, không cảnh báo biên dịch. Ném `#CT` để ca đó
  // lộ ra ngay thay vì âm thầm trả một phép so sánh khác.
  throw new FormulaRuntimeError(MA_LOI_CU_PHAP, t('editor.congThuc.khongCoToanTuSoSanh', { toanTu: op }))
}

function arithmetic(op: string, left: CellValue, right: CellValue): number {
  const a = typeof left === 'number' ? left : Number.NaN
  const b = typeof right === 'number' ? right : Number.NaN
  if (Number.isNaN(a) || Number.isNaN(b)) {
    throw new FormulaRuntimeError(MA_LOI_SO, t('editor.congThuc.phepTinhCanHaiSo'))
  }
  let result: number
  if (op === '+') result = a + b
  else if (op === '-') result = a - b
  else if (op === '*') result = a * b
  else if (op === '^') result = a ** b
  else {
    if (b === 0) throw new FormulaRuntimeError(MA_LOI_SO, t('editor.congThuc.chiaCho0'))
    result = a / b
  }
  // Gác KẾT QUẢ chứ không chỉ đầu vào: `10^1000` là hai số hữu hạn nhưng ra
  // `Infinity`, và `Infinity - Infinity` ra `NaN`. Không gác ở đây thì hai
  // giá trị này lọt thẳng vào ô bảng — `formatValue` in `NaN`/`∞` tiếng Anh
  // thô ra bảng báo giá tiếng Việt, phá hợp đồng "mọi kết quả không hợp lệ
  // phải mang một trong bốn mã lỗi".
  if (!Number.isFinite(result)) {
    throw new FormulaRuntimeError(MA_LOI_SO, t('editor.congThuc.ketQuaKhongHuuHan'))
  }
  return result
}

function evalArg(node: FormulaNode, ctx: EvalContext): EvalArg {
  if (node.kind === 'range') {
    // Đếm bằng phép nhân số hàng × số cột — KHÔNG trải ra rồi mới đếm, vì
    // trải ra chính là điều ta đang tránh (xem ghi chú MAX_RANGE_CELLS).
    const rows = node.range.to.row - node.range.from.row + 1
    const cols = node.range.to.col - node.range.from.col + 1
    if (rows * cols > MAX_RANGE_CELLS) {
      throw new FormulaRuntimeError(MA_LOI_THAM_CHIEU, t('editor.congThuc.daiQuaLon', { tran: MAX_RANGE_CELLS }))
    }
    // Dải bị biên lưới cắt thì lấy phần GIAO — `=SUM(A1:A9)` trên bảng 2 hàng
    // là cách viết bình thường khi người dùng chừa chỗ thêm hàng. Chỉ khi
    // KHÔNG ô nào của dải nằm trong lưới thì đó mới là địa chỉ sai.
    const trongLuoi = expandRange(node.range).filter((addr) => ctx.trongLuoi(addr))
    if (trongLuoi.length === 0) {
      throw new FormulaRuntimeError(MA_LOI_THAM_CHIEU, t('editor.congThuc.daiNgoaiBang'))
    }
    return { kind: 'list', texts: trongLuoi.map((addr) => ctx.readCell(addr)) }
  }
  return { kind: 'single', value: evaluateFormula(node, ctx) }
}

export function evaluateFormula(ast: FormulaNode, ctx: EvalContext): CellValue {
  switch (ast.kind) {
    case 'number':
      return ast.value
    case 'string':
      return ast.value
    case 'ref':
      if (!ctx.trongLuoi(ast.addr)) {
        throw new FormulaRuntimeError(MA_LOI_THAM_CHIEU, t('editor.congThuc.diaChiNgoaiBang'))
      }
      return readValue(ctx, ast.addr)
    case 'range':
      // Dải ô đứng một mình (ngoài lời gọi hàm) không có nghĩa.
      throw new FormulaRuntimeError(MA_LOI_CU_PHAP, t('editor.congThuc.daiChiTrongHam'))
    case 'unary': {
      const operand = evaluateFormula(ast.operand, ctx)
      if (typeof operand !== 'number') {
        throw new FormulaRuntimeError(MA_LOI_SO, t('editor.congThuc.dauTruChiVoiSo'))
      }
      return -operand
    }
    case 'binary': {
      const left = evaluateFormula(ast.left, ctx)
      const right = evaluateFormula(ast.right, ctx)
      if (['=', '<>', '<', '>', '<=', '>='].includes(ast.op)) {
        return compare(ast.op, left, right)
      }
      return arithmetic(ast.op, left, right)
    }
    case 'call': {
      const fn = FUNCTIONS[ast.name]
      if (fn === undefined) throw new FormulaRuntimeError(MA_LOI_CU_PHAP, t('editor.congThuc.khongCoHam', { ten: ast.name }))
      return fn(
        ast.args.map((arg) => evalArg(arg, ctx)),
        FUNCTION_CONTEXT,
      )
    }
  }
}
