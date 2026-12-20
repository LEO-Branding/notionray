import { t } from '../../i18n/dich'
import { cellKey } from './cellRef'
import { evaluateFormula, FormulaRuntimeError, type EvalContext } from './evaluate'
import { formatValue } from './format'
import { formatNumberForReparse } from './numberParse'
import { parseFormula } from './parser'
import { FormulaSyntaxError } from './tokenizer'
import {
  MA_LOI_CU_PHAP,
  MA_LOI_THAM_CHIEU,
  MA_LOI_VONG,
  type CellAddress,
  type CellResult,
  type Grid,
} from './types'

/**
 * Sau dấu `=` phải là thứ có thể MỞ ĐẦU một công thức.
 *
 * Chỉ xét `startsWith('=')` thì `=> ưu tiên cao` — ký hiệu người Việt hay gõ
 * trong bảng — lọt vào diện công thức, tokenizer vấp ký tự kế tiếp, và ô bị
 * GHI ĐÈ bằng `#CT` khi xuất file: câu văn biến mất khỏi PDF, không hoàn tác
 * được. Cùng lối đó nuốt luôn `=Ăn trưa 50k` và mọi ghi chú mở đầu bằng `=`.
 *
 * `#` nằm trong tập hợp lệ vì `shiftFormulaRows` ghi literal `#REF` vào chính
 * text công thức khi hàng bị trỏ đã bị xoá (`=#REF+B1`) — loại nó ra là ô đó
 * hiện nguyên văn thay vì mã lỗi đúng.
 */
const FORMULA_START = /^=\s*[A-Za-z0-9(+\-."'#]/

export function isFormula(text: string): boolean {
  return FORMULA_START.test(text.trimStart())
}

function rawCell(grid: Grid, addr: CellAddress): string {
  return grid[addr.row]?.[addr.col] ?? ''
}

/**
 * Trần ĐỘ SÂU đệ quy của `resultOf` — không phải trần số Ô trong bảng.
 *
 * Chuỗi phụ thuộc THUẬN chiều (ô sau trỏ ô trước) dài bao nhiêu cũng không
 * vỡ ngăn xếp: đã đo, 200.000 ô thuận chiều chạy trơn tru, vì vòng lặp `for`
 * ở cuối hàm quét đúng thứ tự phụ thuộc nên mỗi ô chỉ đệ quy sâu 1 cấp. Chỉ
 * chuỗi NGƯỢC chiều (ô đầu chờ ô cuối, ví dụ `A(i) = A(i+1)+1`) mới đệ quy
 * thật sâu qua `resultOf → evaluateCell → evaluateFormula → ctx.readCell →
 * resultOf`. Và ngăn xếp phải tính an toàn theo ngăn xếp BROWSER — nơi engine
 * này chạy thật — chứ không phải ngăn xếp Node lúc chạy test, vốn cao hơn
 * đáng kể. 200 cấp là biên an toàn còn rất rộng cho bảng báo giá thật (sâu
 * chừng 3-5 cấp).
 *
 * Mã lỗi dùng `#REF` để nhất quán với `MAX_RANGE_CELLS` ở `evaluate.ts` —
 * cũng là một trần tài nguyên. KHÔNG dùng `#VÒNG`: chuỗi sâu không phải một
 * vòng lặp, gắn nhãn đó sẽ khiến người dùng đi tìm một vòng không tồn tại.
 */
const MAX_DEPTH = 200

/**
 * Tính mọi ô công thức của một bảng.
 *
 * `message` lỗi đi qua `t()` theo ngôn ngữ UI. Engine cũng chạy headless trong
 * `formulaResolveBlocks` khi xuất markdown, nơi `message` không vào output (chỉ
 * `text`/`code`), nên `t()` trả tên khoá ở server là chấp nhận được.
 *
 * Không dựng đồ thị phụ thuộc trước rồi sắp thứ tự tô-pô: thay vào đó tính
 * ĐỆ QUY theo nhu cầu, mỗi ô nhớ kết quả, và một tập `đang tính` bắt vòng lặp.
 * Ít mã hơn hẳn, và bắt được cả vòng gián tiếp lẫn vòng qua dải ô mà không cần
 * xử lý riêng.
 */
export function computeGrid(grid: Grid): Map<string, CellResult> {
  const results = new Map<string, CellResult>()
  const inProgress = new Set<string>()
  // Độ sâu đệ quy HIỆN TẠI của resultOf, đếm bằng số lời gọi đang nằm trên
  // ngăn xếp — không phải đếm ô, không phải đếm gì khác. Tăng khi vào, giảm
  // khi ra (kể cả trên đường ném lỗi, xem try/finally bên dưới) — lệch một
  // trong hai chiều là bộ đếm trôi và các ô sau bị báo #REF oan.
  let depth = 0

  function resultOf(addr: CellAddress): CellResult {
    const key = cellKey(addr)
    const cached = results.get(key)
    if (cached !== undefined) return cached

    if (inProgress.has(key)) {
      const cyclic: CellResult = {
        kind: 'error',
        code: MA_LOI_VONG,
        message: t('editor.congThuc.thamChieuVong'),
      }
      // Ghi ngay để mọi ô trên vòng cùng nhận #VÒNG chứ không phải chỉ ô đầu.
      results.set(key, cyclic)
      return cyclic
    }

    if (depth >= MAX_DEPTH) {
      const tooDeep: CellResult = {
        kind: 'error',
        code: MA_LOI_THAM_CHIEU,
        message: t('editor.congThuc.chuoiQuaSau', { tran: MAX_DEPTH }),
      }
      // Ghi ngay, y hệt nhánh #VÒNG ở trên: không ghi thì vòng quét cuối hàm
      // gặp lại ĐÚNG ô này với `depth` đã về 0 (mỗi lời gọi resultOf từ
      // ngoài vòng đệ quy đều khởi động lại độ sâu) và tính trót lọt — ô báo
      // "quá sâu" biến mất, ô ngay tại điểm chặn lại hiện giá trị bình
      // thường, mâu thuẫn ngay trong cùng một lần tính.
      results.set(key, tooDeep)
      return tooDeep
    }

    inProgress.add(key)
    depth += 1
    let computed: CellResult
    try {
      computed = evaluateCell(addr)
    } finally {
      depth -= 1
      inProgress.delete(key)
    }
    // Nhánh vòng ở trên có thể đã ghi #VÒNG cho ô này; đừng đè lên.
    const existing = results.get(key)
    if (existing !== undefined && existing.kind === 'error' && existing.code === MA_LOI_VONG) {
      return existing
    }
    results.set(key, computed)
    return computed
  }

  function evaluateCell(addr: CellAddress): CellResult {
    const source = rawCell(grid, addr).trimStart()
    // `shiftFormulaRows` ghi literal '#REF' vào chính TEXT công thức khi hàng
    // được trỏ đã bị xoá. Phải bắt TRƯỚC khi parse: tokenizer không hiểu ký tự
    // '#' nên nếu để nó chạy tiếp, ô hiện '#CT' kèm tooltip "Ký tự không hiểu
    // được: #" — tức mã '#REF' không bao giờ tới được màn hình qua đúng con
    // đường spec định nghĩa cho nó, còn người dùng thì vừa xoá một hàng đã bị
    // chỉ đi tìm một ký tự họ không hề gõ.
    //
    // Nhận diện bằng chuỗi con chứ không parse: '#' không nằm trong bảng chữ
    // cái của ngôn ngữ công thức, nên ca duy nhất bị bắt oan là người dùng tự
    // gõ '#REF' vào trong một chuỗi trích dẫn — chấp nhận, đổi lấy việc mã
    // đúng tới đúng chỗ trong ca thật sự xảy ra.
    if (source.includes(MA_LOI_THAM_CHIEU)) {
      return { kind: 'error', code: MA_LOI_THAM_CHIEU, message: t('editor.congThuc.hangDaXoa') }
    }
    try {
      const ast = parseFormula(source.slice(1))
      const value = evaluateFormula(ast, ctx)
      return { kind: 'value', value, text: formatValue(value) }
    } catch (error) {
      if (error instanceof FormulaSyntaxError) {
        return { kind: 'error', code: MA_LOI_CU_PHAP, message: error.message }
      }
      if (error instanceof FormulaRuntimeError) {
        return { kind: 'error', code: error.code, message: error.message }
      }
      // Không nuốt lỗi lạ thành kết quả trông-như-đúng: hiện #CT và giữ thông
      // điệp gốc để còn lần ra được.
      return {
        kind: 'error',
        code: MA_LOI_CU_PHAP,
        message: error instanceof Error ? error.message : t('editor.congThuc.loiKhongRo'),
      }
    }
  }

  // Kích thước lưới: số hàng, và số cột của hàng DÀI NHẤT. Lấy hàng dài nhất
  // chứ không phải hàng đầu: bảng dán từ nơi khác có thể lệch số ô giữa các
  // hàng, và một ô nằm trong bề rộng chung nhưng thiếu ở hàng của nó vẫn là ô
  // rỗng hợp lệ, không phải địa chỉ sai.
  const soHang = grid.length
  const soCot = grid.reduce((max, row) => Math.max(max, row.length), 0)

  const ctx: EvalContext = {
    trongLuoi: (addr) => addr.row >= 0 && addr.row < soHang && addr.col >= 0 && addr.col < soCot,
    readCell: (addr) => {
      const raw = rawCell(grid, addr)
      if (!isFormula(raw)) return raw
      const result = resultOf(addr)
      if (result.kind === 'error') {
        throw new FormulaRuntimeError(result.code, t('editor.congThuc.oDangLoi', { o: cellKey(addr) }))
      }
      // Trả GIÁ TRỊ ĐẦY ĐỦ chứ KHÔNG phải chuỗi hiển thị. `result.text` đã đi
      // qua `formatValue` với trần 2 chữ số thập phân, nên nếu trả nó thì hai
      // chữ số đó là TẤT CẢ những gì ô sau nhận được: `=A1/B1` rồi `=A2*3` trên
      // (10, 3) ra 9,99 thay vì 10, và (6234, 10000) nhân lên triệu lệch 3.400
      // trên 623.400 — không mã lỗi, không dấu hiệu, và sai số theo cả vào file
      // xuất qua `resolveFormulasInBlocks`.
      //
      // Chỉ đổi đường đi của SỐ. Kết quả chuỗi định dạng (`VND`, `USD`, `PCT`)
      // không có "giá trị đầy đủ" nào khác ngoài chính chuỗi đó, nên giữ
      // nguyên `result.text` — `parseCellNumber` gỡ lại được ký hiệu tiền tệ
      // lẫn dấu phần trăm ở đầu bên kia.
      if (typeof result.value === 'number') return formatNumberForReparse(result.value)

      // ĐÚNG/SAI phải đi qua đường SỐ chứ không phải đường chuỗi. `numberOf`
      // có sẵn nhánh quy boolean về 1/0, nhưng nhánh đó không bao giờ chạy tới
      // khi giá trị đến từ ô KHÁC: chuỗi hiển thị 'ĐÚNG' không đọc ra số nào,
      // nên `SUM`/`COUNT` lặng lẽ bỏ ô đi và một cột so sánh cộng lại ra 0.
      // Chỉ đổi thứ ô SAU nhận được — ô hiện tại vẫn hiện 'ĐÚNG'/'SAI' vì
      // decoration đọc `result.text`, không đọc đường này.
      if (typeof result.value === 'boolean') return result.value ? '1' : '0'

      return result.text
    },
  }

  for (let row = 0; row < grid.length; row += 1) {
    const cells = grid[row] ?? []
    for (let col = 0; col < cells.length; col += 1) {
      if (isFormula(cells[col])) resultOf({ row, col })
    }
  }

  return results
}
