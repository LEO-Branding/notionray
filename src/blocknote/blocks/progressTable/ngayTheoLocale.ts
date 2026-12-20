import { localeHienTai } from '../../../i18n/dich'

const NGAY_ISO = /^(\d{4})-(\d{2})-(\d{2})$/

/**
 * `'2026-02-30'` → `'30/02'` (vi) hoặc `'02/30'` (en); `'dayDu'` thêm năm.
 *
 * Năm, tháng, ngày lấy thẳng từ chuỗi chứ không dựng `Date`: `Date` đẩy 30/02 sang 02/03.
 * Intl chỉ cho biết THỨ TỰ phần theo locale; nối bằng "/" vì vi-VN cho "10-08" khi bỏ năm.
 */
export function ngayTheoLocale(iso: string, kieu: 'ngan' | 'dayDu'): string {
  const khop = NGAY_ISO.exec(iso)
  if (khop === null) return ''
  const phan: Record<string, string> = { year: khop[1], month: khop[2], day: khop[3] }
  // Ngày mốc cố định: chỉ để Intl nói thứ tự, giá trị không dùng.
  const thuTu = new Intl.DateTimeFormat(localeHienTai(), {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'UTC',
  })
    .formatToParts(new Date(Date.UTC(2001, 1, 3)))
    .map((p) => p.type)
    .filter((loai) => loai in phan && (kieu === 'dayDu' || loai !== 'year'))
  return thuTu.map((loai) => phan[loai]).join('/')
}
