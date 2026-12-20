/**
 * Biến ngữ cảnh Hono dùng chung cho mọi nhóm route.
 *
 * `username` do `bearer` (app.ts) đặt — Bearer BẮT BUỘC. `nguoiGoi` do
 * `keyAuthTuyChon` (chiaSeDichDanh.ts) đặt trên các route CÔNG KHAI: `null` =
 * không có header Authorization (khách vãng lai); có header thì key phải hợp lệ
 * (sai → 401, không rơi về khách). Trước F2 mỗi file khai một `type Env` giống
 * hệt nhau — gom về đây để thêm một biến không phải sửa bốn chỗ.
 *
 * `email` là claim SSO THÔ (có thể viết hoa/thừa khoảng trắng); DB luôn lưu
 * thường. MỌI phép so khớp email — với `chia_se_dich_danh`, `nguoi_dung`, hay
 * bảng nào thêm sau — phải đi qua `chuanHoaEmail` (chiaSeDichDanh.ts) ở CẢ hai
 * vế; so thẳng `nguoiGoi.email` là một người được mời bị 403 im lặng.
 */
export type NguoiGoi = { id: string; email: string | null } | null

/**
 * `nguoiGoi` là TUỲ CHỌN trong kiểu: chỉ route đã gắn
 * `keyAuthTuyChon` mới `set` nó; các nhóm route khác dùng chung `Env` này chưa
 * bao giờ set → Hono trả `undefined` thật ở runtime. Caller vì thế PHẢI
 * `c.get('nguoiGoi') ?? null` (fail-closed về khách) — kiểu bắt buộc điều đó
 * thay vì hứa "luôn có" rồi để mỗi chỗ tự nhớ.
 */
export type Env = { Variables: { username: string; nguoiGoi?: NguoiGoi } }
