/**
 * Chuẩn hoá màu chủ đạo cho đủ tương phản — CHỈ app chính dùng.
 *
 * VÌ SAO TÁCH KHỎI `docAccent.ts`: file kia nằm trên đồ thị import của cả hai
 * entry, nên rollup đặt nó vào chunk DÙNG CHUNG và phải giữ mọi export mà app
 * cần — tree-shaking không cắt qua ranh giới chunk. Đo trên `dist/`:
 * khi `chuanHoaAccent` còn nằm chung file, nguyên thân hàm có mặt
 * trong `pageLinkBridge-*.js`, tức ≈150 B gzip trên đường tải-ngay của khách
 * vãng lai — những người không bao giờ chạy tới nó.
 *
 * Ràng buộc của file này: CHỈ được import từ `./docAccent`, không gì khác, và
 * chỉ được app chính (`SharePopover`) gọi tới. Lọt vào đồ thị import của
 * `src/public/main-public.tsx` là mất đúng phần vừa tiết kiệm —
 * `publicBundleIsolation.test.ts` canh chuyện đó.
 */
import { laMauHopLe } from './docAccent'

/** Ngưỡng WCAG AA cho chữ thường trên nền trắng. */
const NGUONG_TUONG_PHAN = 4.5

function doSangKenh(v: number): number {
  const x = v / 255
  return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4
}

function tuongPhanVoiTrang(rgb: readonly number[]): number {
  const L = 0.2126 * doSangKenh(rgb[0]) + 0.7152 * doSangKenh(rgb[1]) + 0.0722 * doSangKenh(rgb[2])
  return 1.05 / (L + 0.05)
}

/**
 * Trả màu đã bảo đảm tương phản ≥ 4.5:1 với nền trắng, kèm cờ báo có phải sửa
 * hay không — người dùng gõ một mã màu thì phải biết nếu app không dùng đúng
 * mã đó, chứ không âm thầm đổi.
 *
 * `null` = đầu vào không phải dạng #rrggbb.
 *
 * Vòng lặp có TRẦN (60 lần): kể cả khi công thức bị sửa sai trong tương lai,
 * hàm vẫn thoát chứ không treo tab người dùng. 60 lần × hệ số 0.92 đưa mọi kênh
 * về gần 0 (0.92^60 ≈ 0.007), tức luôn đạt ngưỡng trước khi hết vòng.
 */
export function chuanHoaAccent(input: string): { mau: string; daChinh: boolean } | null {
  const goc = input.trim().toLowerCase()
  if (!laMauHopLe(goc)) return null
  let rgb = [1, 3, 5].map((i) => parseInt(goc.slice(i, i + 2), 16))
  let daChinh = false
  for (let i = 0; i < 60 && tuongPhanVoiTrang(rgb) < NGUONG_TUONG_PHAN; i += 1) {
    rgb = rgb.map((v) => Math.floor(v * 0.92))
    daChinh = true
  }
  const mau = `#${rgb.map((v) => v.toString(16).padStart(2, '0')).join('')}`
  return { mau, daChinh }
}
