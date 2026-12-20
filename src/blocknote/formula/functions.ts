import { t } from '../../i18n/dich'
import { formatPercent, formatUsd, formatVnd } from './format'
import { MA_LOI_CU_PHAP, MA_LOI_SO, type CellValue, type FormulaErrorCode } from './types'

export class FormulaRuntimeError extends Error {
  // Không dùng parameter property (`readonly code` ngay trong constructor):
  // `erasableSyntaxOnly` (bật ở cả ba tsconfig) cấm cú pháp này vì nó không
  // erasable thuần tuý — phải khai field rồi gán tay trong thân constructor.
  readonly code: FormulaErrorCode

  constructor(code: FormulaErrorCode, message: string) {
    super(message)
    this.code = code
  }
}

/**
 * Một tham số đã tính xong. Dải ô giữ nguyên hình dạng danh sách vì `SUM` và
 * `COUNT` cần biết ô nào rỗng — thông tin sẽ mất nếu ép sớm về number.
 */
export type EvalArg = { kind: 'single'; value: CellValue } | { kind: 'list'; texts: string[] }

function toNumber(value: CellValue): number {
  if (typeof value === 'number') return value
  if (typeof value === 'boolean') return value ? 1 : 0
  throw new FormulaRuntimeError(MA_LOI_SO, t('editor.congThuc.khongPhaiSo', { giaTri: value }))
}

function toBoolean(value: CellValue): boolean {
  if (typeof value === 'boolean') return value
  if (typeof value === 'number') return value !== 0
  throw new FormulaRuntimeError(MA_LOI_SO, t('editor.congThuc.khongPhaiDungSai', { giaTri: value }))
}

/**
 * Trị SỐ của một giá trị đơn, theo đúng luật mà một ô-trong-dải phải chịu:
 * number nhận thẳng, boolean quy đổi, string thử `parseNumber`. Trả `null`
 * khi không đọc được số (ô rỗng hoặc ô chữ).
 *
 * TẠI SAO cần hàm riêng: đối số đơn lẻ (`B2`) và đối số trong dải (`B2:B4`)
 * PHẢI áp cùng một luật. Trước đây nhánh `single` gọi thẳng `toNumber` (ném
 * lỗi với string) trong khi nhánh `list` gọi `parseNumber` (bỏ qua string) —
 * hai luật khác nhau cho cùng một ô khiến `AVERAGE(B2;B5;B8)` ném lỗi oan khi
 * `AVERAGE(B2:B8)` cùng dữ liệu chạy đúng, chỉ vì người dùng gõ tham chiếu
 * rời rạc thay vì viết dải.
 */
function numberOf(value: CellValue, parseNumber: (text: string) => number | null): number | null {
  if (typeof value === 'number') return value
  if (typeof value === 'boolean') return value ? 1 : 0
  return parseNumber(value)
}

/**
 * Gom mọi tham số thành danh sách SỐ, bỏ qua ô rỗng và ô chữ — cả khi tham
 * số là một ô đơn lẻ lẫn khi nó đến từ một dải (xem `numberOf`).
 * `parseNumber` được tiêm vào để `functions.ts` không phụ thuộc `numberParse`
 * — giữ bảng hàm thuần một phía.
 */
function numbersOf(args: EvalArg[], parseNumber: (text: string) => number | null): number[] {
  const numbers: number[] = []
  for (const arg of args) {
    if (arg.kind === 'single') {
      const n = numberOf(arg.value, parseNumber)
      if (n !== null) numbers.push(n)
      continue
    }
    for (const text of arg.texts) {
      const parsed = parseNumber(text)
      if (parsed !== null) numbers.push(parsed)
    }
  }
  return numbers
}

/** Như `numbersOf` nhưng ô chữ/rỗng thành 0 — chỉ `SUM` dùng luật này. */
function numbersOrZero(args: EvalArg[], parseNumber: (text: string) => number | null): number[] {
  const numbers: number[] = []
  for (const arg of args) {
    if (arg.kind === 'single') {
      numbers.push(numberOf(arg.value, parseNumber) ?? 0)
      continue
    }
    for (const text of arg.texts) {
      numbers.push(parseNumber(text) ?? 0)
    }
  }
  return numbers
}

function single(args: EvalArg[], index: number): CellValue {
  const arg = args[index]
  if (arg === undefined) throw new FormulaRuntimeError(MA_LOI_CU_PHAP, t('editor.congThuc.thieuThamSo'))
  if (arg.kind === 'list') throw new FormulaRuntimeError(MA_LOI_CU_PHAP, t('editor.congThuc.khongNhanDai'))
  return arg.value
}

export interface FunctionContext {
  parseNumber: (text: string) => number | null
}

type FormulaFunction = (args: EvalArg[], ctx: FunctionContext) => CellValue

export const FUNCTIONS: Record<string, FormulaFunction> = {
  SUM: (args, ctx) => numbersOrZero(args, ctx.parseNumber).reduce((sum, n) => sum + n, 0),

  AVERAGE: (args, ctx) => {
    const numbers = numbersOf(args, ctx.parseNumber)
    // Mẫu số là số ô CÓ số, không phải số ô trong dải: thêm một hàng trống
    // không được kéo tụt trung bình.
    if (numbers.length === 0) throw new FormulaRuntimeError(MA_LOI_SO, t('editor.congThuc.khongCoOTrungBinh'))
    return numbers.reduce((sum, n) => sum + n, 0) / numbers.length
  },

  MIN: (args, ctx) => {
    const numbers = numbersOf(args, ctx.parseNumber)
    if (numbers.length === 0) throw new FormulaRuntimeError(MA_LOI_SO, t('editor.congThuc.khongCoOSo'))
    return Math.min(...numbers)
  },

  MAX: (args, ctx) => {
    const numbers = numbersOf(args, ctx.parseNumber)
    if (numbers.length === 0) throw new FormulaRuntimeError(MA_LOI_SO, t('editor.congThuc.khongCoOSo'))
    return Math.max(...numbers)
  },

  COUNT: (args, ctx) => numbersOf(args, ctx.parseNumber).length,

  COUNTA: (args) => {
    let count = 0
    for (const arg of args) {
      if (arg.kind === 'single') {
        // Cùng luật với nhánh `list` bên dưới: một ô đơn lẻ đang RỖNG (string
        // rỗng, vì `readValue` trả '' cho ô ngoài bảng/không có nội dung)
        // không được tính là "không rỗng" chỉ vì nó đứng một mình thay vì
        // trong dải — `COUNTA(A1)` với A1 rỗng phải ra 0 như `COUNTA(A1:A1)`.
        const isEmptyText = typeof arg.value === 'string' && arg.value.trim() === ''
        if (!isEmptyText) count += 1
        continue
      }
      count += arg.texts.filter((text) => text.trim() !== '').length
    }
    return count
  },

  ROUND: (args) => {
    const value = toNumber(single(args, 0))
    const digits = args.length > 1 ? toNumber(single(args, 1)) : 0
    const factor = 10 ** digits
    // `Math.round` trên số đã nhân: làm tròn nửa LÊN, khớp kỳ vọng của người
    // dùng bảng tính (và khớp `quoteCalc.ts` đang dùng cho tiền).
    const result = Math.round(value * factor) / factor
    // Số chữ số quá lớn làm `factor` tràn thành `Infinity`, rồi phép chia lại
    // ra `NaN` (0 nhân Infinity, hoặc Infinity chia Infinity) — gác kết quả
    // để `NaN` không lọt vào ô bảng, cùng lý do với `arithmetic()`.
    if (!Number.isFinite(result)) {
      throw new FormulaRuntimeError(MA_LOI_SO, t('editor.congThuc.roundKhongHuuHan'))
    }
    return result
  },

  ABS: (args) => Math.abs(toNumber(single(args, 0))),

  IF: (args) => {
    const condition = toBoolean(single(args, 0))
    if (condition) return single(args, 1)
    return args.length > 2 ? single(args, 2) : false
  },

  AND: (args) => args.every((_, index) => toBoolean(single(args, index))),
  OR: (args) => args.some((_, index) => toBoolean(single(args, index))),
  NOT: (args) => !toBoolean(single(args, 0)),

  VND: (args) => formatVnd(toNumber(single(args, 0))),
  USD: (args) => formatUsd(toNumber(single(args, 0))),
  PCT: (args) => formatPercent(toNumber(single(args, 0))),
}

/**
 * NGUỒN CHÂN LÝ DUY NHẤT cho tên hàm. Mọi chỗ cần danh sách hàm (gợi ý, tài
 * liệu, kiểm tra) đọc từ đây — thêm hàm mà phải sửa hai chỗ là thiết kế sai.
 */
export const FUNCTION_NAMES: readonly string[] = Object.keys(FUNCTIONS)
