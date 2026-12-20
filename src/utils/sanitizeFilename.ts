/** Làm sạch tên file cho Windows/macOS: thay ký tự cấm bằng '-', trim; rỗng → 'trang'. */
export function sanitizeFilename(name: string): string {
  // Ký tự cấm Windows + mọi ký tự điều khiển (charCode < 32) → '-'
  const cleaned = Array.from(name)
    .map((ch) => (ch.charCodeAt(0) < 32 || '<>:"/\\|?*'.includes(ch) ? '-' : ch))
    .join('')
    .trim()
    // Windows lược dấu chấm và khoảng trắng ở cuối tên, nên "ghi chú..." tạo ra
    // file tên "ghi chú" — bỏ sẵn ở đây để tên file khớp với thứ người dùng thấy.
    .replace(/[. ]+$/, '')
  if (cleaned === '') return 'trang'
  return cleaned
}
