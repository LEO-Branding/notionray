/**
 * Tone của một thông điệp AI đẩy lên toast. Kiểu này sống ở một file LÁ (không
 * import gì) chứ không ở `lenhBaiViet.ts`, vì `components/Editor.tsx` cũng cần
 * nó mà KHÔNG được phép chạm `lenhBaiViet` — file đó kéo `collab/` + `sync/`
 * vào đồ thị bundle trang công khai và `publicBundleIsolation.test.ts` duyệt
 * đúng đồ thị ấy. Cùng khuôn với `KetQuaTask` ở `guiTaskNen.ts`.
 *
 * Một union chép tay ở nhiều nơi sẽ trôi (bản ở `guiTaskNen.ts` từng là
 * `'ok' | 'loi'`) mà không gì đỏ: tham số hàm là contravariant nên một
 * callback nhận union RỘNG hơn vẫn gán được vào chỗ khai union hẹp. Nghĩa là
 * chiều "thêm tone mới" trôi im lặng — `ai/tone.test.ts` khoá cả hai chiều.
 *
 * - `loi` — thất bại thật, đi đường `baoLoi`.
 * - `ok`  — thành công, toast `success`.
 * - `tin` — thông tin trung tính, KHÔNG phải lỗi cũng KHÔNG phải thành công
 *   (người dùng chủ động dừng lượt AI); toast `info`.
 */
export type ToneThongBao = 'loi' | 'ok' | 'tin'
