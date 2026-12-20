import type { CellAddress, CellRange } from './types'

const REF_PATTERN = /^([A-Za-z]+)([1-9][0-9]*)$/

/** `A` → 0, `Z` → 25, `AA` → 26. Hệ 26 không có chữ số 0. */
function lettersToCol(letters: string): number {
  let col = 0
  for (const ch of letters.toUpperCase()) {
    col = col * 26 + (ch.charCodeAt(0) - 64)
  }
  return col - 1
}

function colToLetters(col: number): string {
  let rest = col + 1
  let letters = ''
  while (rest > 0) {
    const remainder = (rest - 1) % 26
    letters = String.fromCharCode(65 + remainder) + letters
    rest = Math.floor((rest - remainder) / 26)
  }
  return letters
}

export function parseCellRef(text: string): CellAddress | null {
  const match = REF_PATTERN.exec(text)
  if (match === null) return null
  return { row: Number(match[2]) - 1, col: lettersToCol(match[1]) }
}

export function formatCellRef(addr: CellAddress): string {
  return `${colToLetters(addr.col)}${addr.row + 1}`
}

export function cellKey(addr: CellAddress): string {
  return formatCellRef(addr)
}

export function parseRange(text: string): CellRange | null {
  const parts = text.split(':')
  if (parts.length !== 2) return null
  const a = parseCellRef(parts[0])
  const b = parseCellRef(parts[1])
  if (a === null || b === null) return null
  // Chuẩn hoá ngay tại đây: mọi chỗ dùng dải sau này được quyền giả định
  // `from` ở trên-trái. Không chuẩn hoá thì `B3:B2` lặng lẽ trải ra rỗng.
  return {
    from: { row: Math.min(a.row, b.row), col: Math.min(a.col, b.col) },
    to: { row: Math.max(a.row, b.row), col: Math.max(a.col, b.col) },
  }
}

export function expandRange(range: CellRange): CellAddress[] {
  const cells: CellAddress[] = []
  for (let row = range.from.row; row <= range.to.row; row += 1) {
    for (let col = range.from.col; col <= range.to.col; col += 1) {
      cells.push({ row, col })
    }
  }
  return cells
}

/** Ánh xạ chỉ số hàng cũ → mới. `null` nghĩa là hàng đó đã bị xoá. */
export type RowMap = (oldRow: number) => number | null

/**
 * Token địa chỉ MỘT ô: Chữ+Số, nhưng chỉ được công nhận khi KHÔNG có chữ, số
 * hay `(` bám ngay sau nó. Không có ranh giới này thì tên hàm dạng Chữ+Số
 * (`LOG10`, `ATAN2`, `LOG2`...) khớp y hệt cấu trúc địa chỉ ô ("cột LOG,
 * hàng 10") và bị viết đè thành một địa chỉ dịch chuyển vô nghĩa.
 *
 * CHỈ chặn `(?!\()` (loại mỗi dấu mở ngoặc) là KHÔNG đủ: khi lookahead đó
 * chặn ở độ dài khớp đầy đủ (`LOG10` đứng trước `(`), `[0-9]*` sẽ tự lùi để
 * khớp một chữ số ngắn hơn (`LOG10` → `LOG1`) — và ký tự kế lúc đó là `0`,
 * không phải `(`, nên lookahead hẹp vẫn cho qua, chỉ đổi kiểu hỏng (ăn nhầm
 * `LOG1`) chứ không hết hỏng. Đưa CẢ chữ CẢ số vào tập bị chặn thì mọi đường
 * lùi của `[0-9]*` đều đụng ngay một chữ số còn lại phía sau (chính chữ số
 * vừa bị nhả ra); khi số đã lùi tới mức tối thiểu, đường lùi tiếp theo (nhả
 * bớt chữ cái) lại đụng một CHỮ CÁI ngay sau — không bao giờ thoả được ngữ
 * pháp `[1-9]` cần một chữ số ở đó. Toàn bộ nhánh vì vậy thất bại hẳn tại vị
 * trí bắt đầu thay vì lùi ra một khớp sai: token không match, không vào
 * callback, không có gì để ghi đè — `LOG10(` giữ nguyên vẹn.
 */
const REF_TOKEN = '[A-Za-z]+[1-9][0-9]*(?![0-9A-Za-z(])'

/** Địa chỉ ô hoặc dải, nhưng KHÔNG nằm trong chuỗi trích dẫn. */
const REF_IN_FORMULA = new RegExp(`"[^"]*"|(${REF_TOKEN})(:(${REF_TOKEN}))?`, 'g')

/**
 * `mapRow` chỉ được coi là hợp lệ khi trả về số nguyên không âm. Giá trị rác
 * (âm, thập phân, NaN...) bị coi như hàng đã bị xoá — đổi một lỗi vô hình
 * (sinh địa chỉ kiểu `B0`/`B1.5` mà `parseCellRef` không đọc lại nổi, hỏng
 * công thức vĩnh viễn) thành `#REF` thấy được ngay.
 */
function isValidRow(row: number): boolean {
  return Number.isInteger(row) && row >= 0
}

function shiftOne(text: string, mapRow: RowMap): string | null {
  const addr = parseCellRef(text)
  if (addr === null) return text
  const row = mapRow(addr.row)
  if (row === null || !isValidRow(row)) return null
  return formatCellRef({ row, col: addr.col })
}

/**
 * Đi từ `startRow` về phía `endRow`, trả hàng MỚI của ô đầu tiên còn sống.
 * `null` nếu cả đoạn từ `startRow` đến `endRow` đều đã bị xoá.
 */
function firstSurviving(startRow: number, endRow: number, mapRow: RowMap): number | null {
  const step = startRow <= endRow ? 1 : -1
  for (let row = startRow; step > 0 ? row <= endRow : row >= endRow; row += step) {
    const mapped = mapRow(row)
    if (mapped !== null && isValidRow(mapped)) return mapped
  }
  return null
}

/**
 * Viết lại các địa chỉ trong một công thức sau khi bảng thêm/bớt hàng.
 *
 * Vế đầu của regex (`"[^"]*"`) khớp chuỗi trích dẫn và được trả lại nguyên
 * vẹn — nếu không, `=IF(A1>0; "Xong A1"; ...)` sẽ bị sửa cả phần chữ mà người
 * dùng viết cho người đọc.
 *
 * Với dải ô, hai đầu co VÀO TRONG dải một cách ĐỘC LẬP — đầu trên tìm hàng
 * sống gần nhất đi XUỐNG (`from.row` → `to.row`), đầu dưới tìm hàng sống gần
 * nhất đi LÊN (`to.row` → `from.row`) — thay vì mượn đầu kia khi một đầu mất.
 * Nhờ độc lập nên: chèn vào GIỮA dải chỉ đầu dưới dịch xuống (dải giãn); chèn
 * DƯỚI dải thì không đầu nào đổi; xoá một hàng biên chỉ làm dải NGẮN đi một
 * hàng chứ không sập về một ô — mượn đầu kia sẽ làm dải ba hàng co còn một ô
 * dù chỉ mất một hàng biên, sai với cách Google Sheet co dải.
 *
 * Nếu số dấu `"` trong `source` là SỐ LẺ — người dùng đang gõ dở, chuỗi trích
 * dẫn chưa đóng — hàm trả nguyên `source`, không dịch gì cả. Không có ranh
 * giới đóng thì `"[^"]*"` không khớp được, và phần còn lại của regex sẽ tràn
 * qua dấu `"` mồ côi rồi ăn nhầm địa chỉ nằm trong đoạn người dùng định làm
 * chuỗi (`"chưa đóng B2` → `B2` bị viết đè dù đang nằm trong ngoặc kép dở).
 * Công thức số lẻ ngoặc kép vốn đã ra `#CT` ở bước tokenize (chuỗi chưa đóng)
 * nên không dịch ở đây cũng không mất thông tin gì thêm.
 *
 * Đánh đổi đã cân và CHẤP NHẬN: nếu người dùng đóng ngoặc kép SAU khi bảng đã
 * chèn/xoá hàng, các ref bên trong công thức đó sẽ trỏ hàng cũ (không được
 * dịch qua lần thay đổi bảng khi công thức còn dở). Chấp nhận vì giữ nguyên
 * đúng text người dùng đang gõ tốt hơn hẳn mutate nó theo cách không hoàn
 * tác được, và cửa sổ "đang gõ dở" này rất hẹp.
 */
export function shiftFormulaRows(source: string, mapRow: RowMap): string {
  if (!source.trimStart().startsWith('=')) return source

  const quoteCount = (source.match(/"/g) ?? []).length
  if (quoteCount % 2 !== 0) return source

  return source.replace(REF_IN_FORMULA, (match, single, _colon, tail) => {
    if (single === undefined) return match // chuỗi trích dẫn

    if (tail === undefined) {
      return shiftOne(single, mapRow) ?? '#REF'
    }

    const from = parseCellRef(single)
    const to = parseCellRef(tail)
    // regex đã đảm bảo cả hai vế khớp REF_PATTERN nên không thể null ở đây,
    // nhưng giữ kiểm tra để không âm thầm bung lỗi nếu regex đổi sau này.
    if (from === null || to === null) return match

    const newFromRow = firstSurviving(from.row, to.row, mapRow)
    const newToRow = firstSurviving(to.row, from.row, mapRow)
    if (newFromRow === null || newToRow === null) return '#REF'

    const head = formatCellRef({ row: newFromRow, col: from.col })
    const tailRef = formatCellRef({ row: newToRow, col: to.col })
    return `${head}:${tailRef}`
  })
}
