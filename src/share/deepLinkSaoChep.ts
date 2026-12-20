/**
 * Deep link sao chép trang được chia sẻ: `/?saoChep=<slug>[&trang=<pageId>]`
 * — do nút "Sao chép" ở `/p/` (bundle công khai, không ghi được IndexedDB) và
 * modal "Được chia sẻ với tôi" phát ra; `SaoChepTrang` ở App tiêu thụ.
 * `trang` chỉ có khi sao chép một trang CON đang xem (route 2 segment 404 với form).
 */
export const THAM_SO_SAO_CHEP = 'saoChep'
export const THAM_SO_TRANG = 'trang'

export function docYeuCauSaoChep(search: string): { slug: string; pageId: string | null } | null {
  const q = new URLSearchParams(search)
  const slug = q.get(THAM_SO_SAO_CHEP)
  if (slug === null || slug === '') return null
  const pageId = q.get(THAM_SO_TRANG)
  return { slug, pageId: pageId === null || pageId === '' ? null : pageId }
}

/** Gỡ cả hai param — tải lại trang không sao chép lần nữa (cùng khuôn `goThamSoPhanHoi`). */
export function goThamSoSaoChep(): void {
  const url = new URL(window.location.href)
  if (!url.searchParams.has(THAM_SO_SAO_CHEP) && !url.searchParams.has(THAM_SO_TRANG)) return
  url.searchParams.delete(THAM_SO_SAO_CHEP)
  url.searchParams.delete(THAM_SO_TRANG)
  history.replaceState(null, '', url)
}
