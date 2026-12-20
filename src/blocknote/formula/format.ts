import type { CellValue } from './types'

// Dùng Intl chứ không tự nối chuỗi: quy tắc nhóm nghìn và dấu thập phân theo
// locale là thứ dễ viết sai bằng tay và không ai phát hiện cho tới khi số lệch.
const VI = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 })
const VI_CURRENCY = new Intl.NumberFormat('vi-VN', {
  style: 'currency',
  currency: 'VND',
  maximumFractionDigits: 0,
})
const US_CURRENCY = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

export function formatDefault(value: number): string {
  return VI.format(value)
}

export function formatVnd(value: number): string {
  // `Intl` trả về chuỗi nối dấu cách KHÔNG NGẮT (mã điểm U+00A0, khác dấu
  // cách thường U+0020) rồi tới ký hiệu tiền tệ. Dùng escape mã điểm tường
  // minh trong regex thay vì dán ký tự thật vào source: hai loại khoảng
  // trắng nhìn giống hệt nhau bằng mắt, dán ký tự thật rất dễ bị biến thành
  // dấu cách thường qua nhiều tầng copy/paste, lúc đó .replace() thầm lặng
  // thành no-op và chuỗi vẫn dính khoảng trắng hẹp không hiển thị được.
  return VI_CURRENCY.format(value).replace(/\u00A0/g, ' ')
}

export function formatUsd(value: number): string {
  return US_CURRENCY.format(value)
}

export function formatPercent(value: number): string {
  return `${VI.format(value * 100)}%`
}

/** Định dạng mặc định khi công thức không bọc hàm định dạng nào. */
export function formatValue(value: CellValue): string {
  if (typeof value === 'number') return formatDefault(value)
  if (typeof value === 'boolean') return value ? 'ĐÚNG' : 'SAI'
  return value
}
