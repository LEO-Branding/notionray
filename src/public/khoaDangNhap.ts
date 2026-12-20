/**
 * NGOẠI LỆ CÓ CHỦ ĐÍCH của bundle công khai: đọc ĐÚNG MỘT key
 * từ localStorage của app để gửi Bearer — không IndexedDB, không WebSocket,
 * không import `sync/` (hằng tên key khai lại tại chỗ, cùng cách PublicPage khai
 * lại type thay vì import PageMeta). Chỉ ĐỌC; parse khoan dung: JSON hỏng hay
 * storage bị chặn (Safari private) → null, khách vãng lai như cũ.
 */
const SYNC_KEY = 'notion-test:sync'

export function docKhoaDangNhap(storage?: Storage): string | null {
  try {
    // `localStorage` chạm TRONG try: trình duyệt chặn storage ném ngay khi
    // truy cập thuộc tính, không đợi tới `getItem` (cùng khuôn publicPrefs).
    const raw = (storage ?? localStorage).getItem(SYNC_KEY)
    if (raw === null) return null
    const p = JSON.parse(raw) as { apiKey?: unknown }
    return typeof p.apiKey === 'string' && p.apiKey !== '' ? p.apiKey : null
  } catch {
    return null
  }
}

/** `{}` khi không có key — fetch không mang header Authorization nào. */
export function headerBearer(): Record<string, string> {
  const key = docKhoaDangNhap()
  return key === null ? {} : { Authorization: `Bearer ${key}` }
}
