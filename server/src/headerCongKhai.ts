/**
 * Header dùng chung cho MỌI response của các route công khai hoặc mang dữ liệu
 * riêng tư (vỏ `/p/*`, JSON `/api/public/doc/*`, nộp/đọc phản hồi form, chia sẻ
 * đích danh) — 200, 4xx LẪN 503.
 *
 * `no-store`: thu hồi link/mất quyền phải có hiệu lực TỨC THÌ, và chiều ngược
 * lại cũng vậy — một trang vừa được kéo vào cây, hoặc vừa khôi phục khỏi thùng
 * rác, không được kẹt ở 404 trong cache của trình duyệt người xem. Header nằm một chỗ
 * để các route không khai mỗi nơi một bản.
 */
export const headerCongKhai = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
} as const
