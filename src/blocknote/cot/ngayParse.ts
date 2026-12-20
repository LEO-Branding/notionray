/**
 * Đọc ngày trong một ô bảng thành mốc NỬA ĐÊM ĐỊA PHƯƠNG.
 *
 * Nửa đêm địa phương chứ không UTC: luật `truocHomNay` phải đúng với ngày mà
 * người đang đọc trang nhìn thấy trên lịch của họ.
 *
 * Dùng chung cho luật màu (`tinhMauO`) và cho khoảng ngày của trường nhập
 * — một hàm, hai chỗ dùng, không có parser ngày thứ hai trong repo.
 */

const DANG_VIET = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/
const DANG_ISO = /^(\d{4})-(\d{1,2})-(\d{1,2})$/

/**
 * `new Date(2026, 1, 29)` KHÔNG ném — nó cuộn sang 01/03/2026. Nên phải đọc
 * ngược ba thành phần ra và so lại; thiếu bước này thì "29/02" của năm không
 * nhuận âm thầm thành một ngày khác.
 *
 * Quirk JavaScript: `new Date(99, 0, 1).getFullYear()` trả 1999 chứ không phải
 * 99 — năm 0–99 ở constructor được ánh xạ lên 1900–1999. `setFullYear(nam)`
 * sau đó gỡ ánh xạ này, giữ nguyên tháng/ngày/giờ.
 */
function dungNgay(nam: number, thang: number, ngay: number): number | null {
  const d = new Date(nam, thang - 1, ngay)
  d.setFullYear(nam)
  if (d.getFullYear() !== nam || d.getMonth() !== thang - 1 || d.getDate() !== ngay) return null
  return d.getTime()
}

export function parseCellDate(text: string): number | null {
  const s = text.trim()
  if (s === '') return null

  const viet = DANG_VIET.exec(s)
  if (viet !== null) return dungNgay(Number(viet[3]), Number(viet[2]), Number(viet[1]))

  const iso = DANG_ISO.exec(s)
  if (iso !== null) return dungNgay(Number(iso[1]), Number(iso[2]), Number(iso[3]))

  return null
}
