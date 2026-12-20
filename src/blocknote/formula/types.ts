/** Địa chỉ một ô, đánh số từ 0. `A1` là `{ row: 0, col: 0 }`. */
export interface CellAddress {
  row: number
  col: number
}

/** Dải ô đã chuẩn hoá: `from` luôn ở trên-trái của `to`. */
export interface CellRange {
  from: CellAddress
  to: CellAddress
}

// Mã lỗi là hợp đồng dữ liệu hiển thị trong ô và ghi ra file xuất: không dịch theo ngôn ngữ UI.
export const MA_LOI_CU_PHAP = '#CT'
export const MA_LOI_THAM_CHIEU = '#REF'
export const MA_LOI_VONG = '#VÒNG'
export const MA_LOI_SO = '#SỐ'

export type FormulaErrorCode =
  | typeof MA_LOI_CU_PHAP
  | typeof MA_LOI_THAM_CHIEU
  | typeof MA_LOI_VONG
  | typeof MA_LOI_SO

/** Giá trị một ô có thể mang sau khi tính. */
export type CellValue = number | string | boolean

/**
 * Kết quả tính của một ô công thức. `text` là chuỗi đã định dạng sẵn để hiển
 * thị — tầng ProseMirror không định dạng lại gì cả, nó chỉ đặt chuỗi này vào
 * decoration.
 */
export type CellResult =
  | { kind: 'value'; value: CellValue; text: string }
  | { kind: 'error'; code: FormulaErrorCode; message: string }

/** Lưới text thô đọc từ bảng: `grid[row][col]`. Hàng có thể lệch số cột. */
export type Grid = string[][]
