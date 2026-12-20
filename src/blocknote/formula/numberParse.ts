/**
 * Mẫu nhóm nghìn kiểu Việt: 1.234 · 1.234.567 nhưng KHÔNG phải 1.23 hay 1.2345.
 *
 * Nhóm đầu KHÔNG được bắt đầu bằng `0`: không ai viết `0.125` để chỉ 125, còn
 * `0.125` viết theo kiểu Anh (hệ số, tỉ lệ chiết khấu) thì rất hay được dán vào
 * bảng. Cho `\d{1,3}` khớp cả nhóm đầu bằng 0 làm nó đọc ra 125 — sai đúng 1000
 * lần, và 125 vẫn là số hợp lệ nên không mã lỗi nào chặn lại.
 */
const THOUSANDS_PATTERN = /^[1-9]\d{0,2}(\.\d{3})+$/

/** Ký hiệu tiền tệ và khoảng trắng được phép bám quanh con số. */
const TRIM_PATTERN = /[\s₫$đĐ]|VND|USD/g

/**
 * Đọc một số từ text người dùng gõ trong ô bảng.
 *
 * Trả `null` khi ô KHÔNG phải số — và `null` này khác số 0 một cách có chủ đích:
 * `AVERAGE` phải bỏ qua ô rỗng chứ không được tính nó là 0, nếu không thì thêm
 * một hàng trống vào cuối bảng sẽ kéo tụt trung bình, một cái bẫy im lặng.
 */
export function parseCellNumber(text: string): number | null {
  const trimmed = text.replace(TRIM_PATTERN, '')

  // Phần trăm là vế ĐỌC NGƯỢC của `formatPercent`, và nó nhân 100 trước khi
  // gắn `%`. Nên chỉ gỡ dấu là sai đúng 100 lần: `62%` phải ra 0,62 chứ không
  // phải 62 — mà 62 vẫn là số hợp lệ nên không mã lỗi nào chặn lại. Cùng lý do
  // với `₫`/`$` ở `TRIM_PATTERN`, nhưng KHÔNG gộp được vào đó vì nó còn phải
  // đổi cả trị số, không chỉ cắt ký tự.
  const isPercent = trimmed.endsWith('%')
  const cleaned = isPercent ? trimmed.slice(0, -1) : trimmed
  if (cleaned === '') return null

  const lastDot = cleaned.lastIndexOf('.')
  const lastComma = cleaned.lastIndexOf(',')

  let normalized: string
  if (lastDot >= 0 && lastComma >= 0) {
    // Luật 1 (mở rộng): dấu nào đứng SAU là dấu thập phân. Bao được cả
    // `1.234.567,89` (kiểu Việt) lẫn `$1,234.56` (kiểu Mỹ, người dùng dán vào).
    const decimalSep = lastDot > lastComma ? '.' : ','
    const groupSep = decimalSep === '.' ? ',' : '.'
    normalized = cleaned.split(groupSep).join('').replace(decimalSep, '.')
  } else if (lastComma >= 0) {
    // Luật 2 — chỉ có phẩy: thập phân.
    normalized = cleaned.replace(',', '.')
  } else if (lastDot >= 0) {
    // Luật 3 — chỉ có chấm: nhóm nghìn nếu khớp mẫu, ngược lại là thập phân.
    const unsigned = cleaned.startsWith('-') ? cleaned.slice(1) : cleaned
    normalized = THOUSANDS_PATTERN.test(unsigned) ? cleaned.split('.').join('') : cleaned
  } else {
    normalized = cleaned
  }

  // Luật 4: `Number` nhận cả chuỗi rỗng và khoảng trắng thành 0, nên phải tự
  // kiểm hình dạng trước chứ không tin mỗi `Number.isFinite`.
  if (!/^-?\d+(\.\d+)?$/.test(normalized)) return null
  const value = Number(normalized)
  if (!Number.isFinite(value)) return null
  return isPercent ? value / 100 : value
}

// Dùng một instance dựng sẵn ở tầng module, không gọi `toLocaleString` mỗi lần:
// hàm dưới chạy cho MỌI ô công thức được ô khác trỏ tới, trên MỖI transaction.
const REPARSE_FORMAT = new Intl.NumberFormat('vi-VN', {
  useGrouping: false,
  // Kịch trần cho phép. Đủ để mọi số thực tế trong bảng báo giá đi qua chuỗi
  // mà không rơi chữ số nào.
  maximumFractionDigits: 20,
})

/**
 * Viết một số thành text để một ô KHÁC đọc lại bằng `parseCellNumber`.
 *
 * Sống ngay cạnh `parseCellNumber` một cách có chủ đích: hai hàm là hai vế của
 * cùng một vòng ghi-rồi-đọc. Sửa luật đọc ở trên mà không nhìn xuống đây (hoặc
 * ngược lại) là cách sinh ra sai số lặng lẽ. Đây KHÔNG phải chuỗi cho người
 * đọc — chuỗi hiển thị nằm ở `format.ts` và cố tình làm tròn 2 chữ số thập phân.
 *
 * Ba ràng buộc, phá cái nào cũng hỏng ÂM THẦM (ra số sai, không ra mã lỗi):
 *
 * 1. Dấu thập phân phải là PHẨY. `en-US` (dấu chấm) nhìn "trung tính" hơn
 *    nhưng `0.125` khớp ĐÚNG mẫu nhóm nghìn kiểu Việt ở đầu file, nên
 *    `parseCellNumber` đọc ngược ra 125 — lệch 1000 lần. Đã đo trên đúng hàm
 *    này, không phải suy đoán.
 * 2. KHÔNG dạng mũ. `String(1e21)` ra `'1e+21'`, và regex hình dạng ở Luật 4
 *    không có chỗ cho `e` → ô đọc lại đổ `#SỐ` dù chuỗi tính trước đó vẫn tốt.
 * 3. KHÔNG nhóm nghìn: `parseCellNumber` hiểu được nhóm nghìn, nhưng chuỗi
 *    không nhóm chỉ cần đi qua Luật 2/Luật 4 — ít nhánh thì ít chỗ sai.
 */
export function formatNumberForReparse(value: number): string {
  return REPARSE_FORMAT.format(value)
}
