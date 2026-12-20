/**
 * Ô và hàng của bảng trong template.
 *
 * Tách ra khỏi `dacTaTinhNang.ts` khi mẫu thứ hai cần đến: ô của `tableContent`
 * là MỘT MẢNG inline content chứ không phải một chuỗi, và hình dạng đó dễ viết
 * sai ở mỗi bản sao. Hình dạng lấy từ `formulaResolveBlocks.test.ts`, nơi bảng
 * được dựng đúng như BlockNote đọc ra.
 */
export interface InlineText {
  type: 'text'
  text: string
  styles: Record<string, never>
}

/** Nội dung một ô. Ô rỗng là MẢNG RỖNG — xem test để biết vì sao. */
export function o(text: string): InlineText[] {
  return text === '' ? [] : [{ type: 'text', text, styles: {} }]
}

/**
 * Một hàng bảng, các ô theo thứ tự trái sang phải.
 *
 * `texts.map(o)` an toàn vì `o` nhận ĐÚNG một tham số. Thêm tham số thứ hai cho
 * `o` (kiểu chữ, style) mà giữ nguyên dòng này thì `Array.map` lặng lẽ đẩy
 * INDEX vào đó — cùng lớp lỗi đã cắn `inlineText` một lần. Có test canh.
 */
export function hang(...texts: string[]): { cells: InlineText[][] } {
  return { cells: texts.map(o) }
}
