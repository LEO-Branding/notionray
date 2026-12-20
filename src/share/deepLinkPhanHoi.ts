/**
 * Deep link mở panel phản hồi: tin Telegram trỏ `/?page=<id>&phanHoi=1`.
 * `page` đã là deep link sẵn có của App; chỉ thêm cờ.
 */
export const THAM_SO_PHAN_HOI = 'phanHoi'

export function docYeuCauPhanHoi(search: string): { pageId: string } | null {
  const q = new URLSearchParams(search)
  const pageId = q.get('page')
  return q.get(THAM_SO_PHAN_HOI) === '1' && pageId !== null && pageId !== '' ? { pageId } : null
}

/** Gỡ cờ khỏi URL để tải lại trang không tự bật panel lần nữa. */
export function goThamSoPhanHoi(): void {
  const url = new URL(window.location.href)
  if (!url.searchParams.has(THAM_SO_PHAN_HOI)) return
  url.searchParams.delete(THAM_SO_PHAN_HOI)
  history.replaceState(null, '', url)
}
