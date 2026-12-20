import { createKeyDb } from './keyAuth.js'
import type { Db } from './db.js'
import { kiemTraUserId } from './userId.js'

/**
 * Khi không bật plugin đăng nhập nào, đây là đường duy nhất để có key đầu tiên.
 * Nhãn 'CLI' cố ý không khớp NHAN_KEY_SSO_TU_DONG_RE nên key này không bao giờ bị thu hồi tự động.
 */
export async function taoKeyDauTien(db: Db, v: { userId: string; email: string; admin: boolean }): Promise<string> {
  // Key của id sai không bao giờ khớp KEY_RE — ném sớm thay vì in ra một key chết.
  if (!kiemTraUserId(v.userId)) throw new Error(`userId không hợp lệ: ${v.userId}`)
  const now = new Date()
  const cu = await db.docNguoiDung(v.userId)
  // upsertNguoiDung ghi đè cả email lẫn role, nên giữ lại giá trị đang có thay vì hạ quyền / xoá email.
  const role = v.admin || cu?.role === 'admin' ? 'admin' : 'user'
  const email = v.email !== '' ? v.email : (cu?.email ?? '')
  await db.upsertNguoiDung({ id: v.userId, email, role }, now)
  return (await createKeyDb(db, v.userId, 'CLI', now)).key
}
