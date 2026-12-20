import { urlServer } from '../lib/gocServer'
import { readSyncSettings } from '../sync/syncStore'

/**
 * Đọc trần số trang của tài khoản hiện tại từ `GET /api/me` — CHỈ dùng để
 * hiện đúng con số trong toast "đã chạm trần" (`appShell/useBaoQuaTran.ts` qua `onQuaTran`,
 * xem `src/collab/connection.ts`). `null` khi chưa có khoá API hoặc lời gọi
 * hỏng (mất mạng, khoá hết hạn, quá 3s, thân JSON méo) — nơi gọi PHẢI có câu
 * dự phòng không cần số, không được để một lần fetch lỗi/chậm chặn mất toast
 * chính (đây vốn đã là đường lỗi phụ của một sự kiện lỗi khác — hai tầng lỗi
 * cộng dồn không được biến thành "không báo gì cả").
 *
 * `AbortSignal.timeout(3000)`: route này không nằm trên đường thao tác chính
 * (chỉ đọc thêm một con số để câu toast cụ thể hơn), nên không đáng để một
 * request treo (mạng chập chờn) giữ toast lơ lửng quá lâu — 3s là đủ cho một
 * lượt round-trip bình thường, timeout thì rơi về câu không số như mọi lỗi khác.
 */
export async function layTranTrang(): Promise<number | null> {
  const { apiKey } = readSyncSettings()
  if (apiKey === null) return null
  try {
    const res = await fetch(urlServer('/api/me'), {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(3000),
    })
    if (!res.ok) return null
    const body = (await res.json()) as { tran?: { trang?: unknown } }
    const trang = body.tran?.trang
    return typeof trang === 'number' ? trang : null
  } catch {
    return null
  }
}
