/**
 * Tách slug (và tuỳ chọn pageId trang con) khỏi `location.pathname` của trang
 * công khai.
 *
 * Hàm THUẦN, tách riêng khỏi component để test được mà không phải dựng jsdom
 * history — và để chỗ duy nhất định nghĩa hình dạng URL nằm ở một nơi.
 */

/** Kết quả parse `/p/<slug>` hoặc `/p/<slug>/<pageId>`. */
export interface DuongDanCongKhai {
  slug: string
  /** `null` = đang xem chính trang gắn với slug. */
  pageId: string | null
}

// Hai segment: slug, rồi (tuỳ chọn) id trang con. Ba segment trở lên là URL sai.
const RE = /^\/p\/([^/]+)(?:\/([^/]+))?\/?$/

/**
 * Nghịch đảo của `docSlugFromPath`: dựng `/p/<slug>` (trang gắn slug) hoặc
 * `/p/<slug>/<pageId>` (trang con đọc được theo cây).
 *
 * Ở CÙNG file với regex parse để hai chiều không lệch nhau — mỗi nơi ghép chuỗi một kiểu thì chỉ
 * một nơi nhớ `encodeURIComponent`.
 *
 * Trả đường dẫn tương đối, không kèm origin: app và trang công khai cùng
 * origin, chỗ nào cần URL tuyệt đối thì tự ghép `location.origin`.
 */
export function duongDanCongKhai(slug: string, pageId?: string): string {
  const goc = `/p/${encodeURIComponent(slug)}`
  return pageId === undefined ? goc : `${goc}/${encodeURIComponent(pageId)}`
}

export function docSlugFromPath(pathname: string): DuongDanCongKhai | null {
  const m = RE.exec(pathname)
  if (m === null) return null
  try {
    return {
      slug: decodeURIComponent(m[1]),
      pageId: m[2] === undefined ? null : decodeURIComponent(m[2]),
    }
  } catch {
    // Percent-encoding hỏng — coi như không có slug, để trang hiện màn 404
    // thay vì ném ra giữa lúc render.
    return null
  }
}
