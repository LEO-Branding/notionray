/**
 * Title của trang → slug dùng trong URL công khai `/p/<slug>`.
 *
 * BỎ DẤU là chủ đích: URL có dấu bị percent-encode khi copy ra ngoài, dán vào
 * chat thành một dãy `%E1%BB%A9...` dài ngoằng — mất đúng cái lợi mà slug sinh
 * ra để có.
 *
 * `đ`/`Đ` (U+0111/U+0110) KHÔNG phân rã qua NFD như các nguyên âm có dấu, nên
 * phải map tay TRƯỚC khi lọc dải dấu thanh. Thiếu bước này "đơn hàng" ra
 * "-n-h-ng" vì cả hai ký tự đó rơi vào nhánh "không phải a-z0-9".
 */
export function slugify(title: string): string {
  const s = title
    .toLowerCase()
    .normalize('NFD')
    .replace(/đ/g, 'd')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '')
  return s === '' ? 'trang' : s
}
