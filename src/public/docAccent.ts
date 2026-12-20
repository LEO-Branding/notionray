/**
 * Màu chủ đạo của kiểu trình bày tài liệu — phần mà TRANG CÔNG KHAI cần.
 *
 * Hàm thuần, không import gì. File này nằm trên đồ thị import của CẢ trang công
 * khai lẫn bảng chia sẻ trong app, nên mọi thứ khai ở đây đều phải trả giá bằng
 * byte trên đường tải-ngay của khách vãng lai — kể cả những export mà trang
 * công khai không bao giờ gọi: rollup gom phần dùng chung của hai entry vào MỘT
 * chunk (`pageLinkBridge-*.js`, được `modulepreload` trong dist/public.html) và
 * tree-shaking KHÔNG cắt qua ranh giới chunk chung, nên export nào app cần thì
 * chunk đó phải giữ nguyên.
 *
 * Vì vậy `chuanHoaAccent` (chỉ app chính dùng) sống ở `docAccentChuanHoa.ts`.
 * Ranh giới đó có gate canh: `publicBundleIsolation.test.ts`.
 */

/** Navy của bản mẫu. Cố định — đổi giá trị này là đổi diện mạo mọi trang tài
 *  liệu chưa chọn màu riêng. */
export const ACCENT_MAC_DINH = '#002471'

const DANG_HEX = /^#[0-9a-f]{6}$/i

export function laMauHopLe(input: string): boolean {
  return DANG_HEX.test(input)
}
