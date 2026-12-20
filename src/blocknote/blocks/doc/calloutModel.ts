/**
 * Model của block `callout`.
 *
 * KHÁC bốn block template tài liệu: callout không có prop `data` JSON nào cả.
 * Nội dung là inline content THẬT của ProseMirror (`content: 'inline'` trong
 * `schema.ts`), nên nó tự hưởng in đậm/nghiêng/link/`@trang` và tự hoà vào CRDT
 * ở mức ký tự — hai người sửa hai câu khác nhau trong cùng một callout không đè
 * nhau, khác hẳn đánh đổi "cả bảng là MỘT giá trị" của bốn block kia.
 *
 * Prop duy nhất là `tone`, một enum ba giá trị.
 *
 * `chuanHoaTone` KHOAN DUNG có chủ đích: `tone` tới từ CRDT, từ thao tác dán,
 * từ một bản schema cũ — không giá trị nào được kiểm chứng runtime. Sắc thái
 * hỏng chỉ được phép rơi về "Thông tin", không được ném và làm trắng trang.
 */

import { t } from '../../../i18n/dich'

export type CalloutTone = 'info' | 'ok' | 'warn'

/**
 * Ba sắc thái. THỨ TỰ có nghĩa: đây cũng là thứ tự ba nút đổi sắc thái hiện ra
 * trong block. `nhan` dùng cho cả chữ trên nút lẫn `aria-label` của nó.
 *
 * Hai màu xanh lá / cam CỐ ĐỊNH theo nghĩa (kết quả / lưu ý) và KHÔNG suy từ
 * màu chủ đạo của trang — đổi chúng theo màu thương hiệu là mất chính cái nghĩa
 * mà sắc thái mang. Riêng "Thông tin" mang màu chủ đạo, vì nó đúng là sắc thái
 * trung tính của tài liệu đó.
 */
export const TONES: readonly { id: CalloutTone; nhan: string }[] = [
  // Getter: nhãn tra lúc đọc, vì module này nạp trước khi catalog nạp xong.
  { id: 'info', get nhan() { return t('editor.doc.callout.tone.info') } },
  { id: 'ok', get nhan() { return t('editor.doc.callout.tone.ok') } },
  { id: 'warn', get nhan() { return t('editor.doc.callout.tone.warn') } },
]

const HOP_LE: ReadonlySet<string> = new Set(TONES.map((t) => t.id))

/**
 * Sắc thái đã kiểm. Mọi giá trị lạ về `'info'`, kể cả `'INFO'` viết hoa: so
 * khớp CÓ phân biệt hoa/thường, cùng luật với `parseCodeFenceAs` trong
 * `schema.ts`. Nới lỏng ở đây không mua được gì — `tone` không do người dùng gõ
 * ra, nó chỉ tới từ ba cái nút.
 */
export function chuanHoaTone(value: unknown): CalloutTone {
  return typeof value === 'string' && HOP_LE.has(value) ? (value as CalloutTone) : 'info'
}
