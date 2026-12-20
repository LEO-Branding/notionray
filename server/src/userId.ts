/**
 * Định danh người dùng = `user.id` của better-auth (nhà cung cấp SSO), dùng
 * NGUYÊN VĂN làm tiền tố tên Y.Doc và cột owner/username ở mọi bảng.
 *
 * Bảng chữ rộng hơn id thật (32 ký tự chữ-số) để không phải sửa lại khi
 * nhà cung cấp SSO đổi cách sinh id; vẫn cấm '/' và ':' vì '/' tách owner khỏi tên
 * doc, ':' tách các phần của API key `nk:<id>:<hex>`.
 *
 * Ba chỗ dùng cùng phần regex này: keyAuth.ts, collab.ts (server) và
 * src/collab/connection.ts (client, literal có test khoá trong userId.test.ts).
 */
export const USER_ID_PHAN = '[A-Za-z0-9._-]{1,64}'
export const USER_ID_RE = new RegExp(`^${USER_ID_PHAN}$`)

export function kiemTraUserId(s: string): boolean {
  // '.' và '..' khớp bảng chữ (mỗi ký tự '.' đều hợp lệ riêng lẻ) nhưng
  // NGUYÊN VĂN là hai tên đặc biệt của mọi hệ thống file — chặn tay ở đây,
  // đừng siết lại bảng chữ USER_ID_PHAN (sẽ cấm luôn id thật bắt đầu/kết
  // thúc bằng '.', vốn hợp lệ theo better-auth).
  return USER_ID_RE.test(s) && s !== '.' && s !== '..'
}
