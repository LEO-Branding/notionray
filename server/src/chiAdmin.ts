import type { MiddlewareHandler } from 'hono'
import type { Db } from './db.js'
import type { Env } from './env.js'

export const THONG_DIEP_CHI_ADMIN = 'This feature is for administrators only.'

/**
 * Danh sách DUY NHẤT các route rời cổng chiAdmin để user thường lồng tiếng qua
 * cờ `DUBBING_MO_CHO_USER`. Ba route `/api/agent/*`: tạo task, đọc đúng một
 * task, đọc danh sách giọng local. Một route `/api/ai/*`: danh sách task của
 * trang (`GET /api/ai/tasks`, chỉ đọc, theo chủ) — block YouTube dùng nó để
 * nối lại lượt lồng tiếng đang chạy sau khi remount, thiếu nó nút bấm mở lại và
 * đốt trần ngày. Một route `/api/dubbing/*`: `GET /api/dubbing/oembed` (tiêu đề
 * video cho bookmark, không tốn token LLM). Khớp chính xác method + path — mọi
 * route khác (liệt kê task của worker, nhan / tien-do / xong / loi, ghi
 * giong-local, pages, ai/stream…) vẫn admin-only. Chỉ áp khi cờ bật: app.ts gọi
 * hàm này sau khi kiểm cờ, cờ tắt thì cả năm vẫn qua chiAdmin.
 */
export function laRouteMoChoUser(method: string, path: string): boolean {
  if (method === 'POST') return path === '/api/agent/tasks'
  if (method === 'GET') {
    return path === '/api/agent/giong-local' || path === '/api/ai/tasks' || path === '/api/dubbing/oembed' || /^\/api\/agent\/tasks\/[^/]+$/.test(path)
  }
  return false
}

/**
 * Chỉ admin (role lấy từ SSO) mới được gọi AI và API
 * agent — hai đường tốn token LLM. Đọc role từ bảng mỗi lượt thay vì nhúng vào
 * key: đổi role bên nhà cung cấp SSO chỉ cần đăng nhập lại là có hiệu lực, và key
 * cũ không mang theo đặc quyền cũ. Đặt SAU middleware bearer.
 */
export function taoChiAdmin(db: Pick<Db, 'docNguoiDung'>): MiddlewareHandler<Env> {
  return async (c, next) => {
    const nd = await db.docNguoiDung(c.get('username'))
    if (nd?.role !== 'admin') {
      return c.json({ error: 'forbidden', message: THONG_DIEP_CHI_ADMIN }, 403)
    }
    await next()
  }
}
