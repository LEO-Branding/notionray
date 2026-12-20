// src/utils/dinhDangThoiGian.ts
//
// Định dạng ngày giờ theo ngôn ngữ giao diện. Không dùng date library (repo
// không có) — mọi phép so sánh theo NGÀY ĐỊA PHƯƠNG của máy người dùng.

import { localeHienTai, ngonNguHienTai, t } from '../i18n'

const hai = (n: number) => String(n).padStart(2, '0')

/** Theo `toLocaleDateString(localeHienTai())` (vi-VN trên Node: '3/9/2026', không pad 0); chuỗi hỏng → '' (không ném). */
export function dinhDangNgay(iso: string): string {
  const ms = Date.parse(iso)
  if (Number.isNaN(ms)) return ''
  return new Date(ms).toLocaleDateString(localeHienTai())
}

/**
 * Nhãn ngắn cho một mốc thời gian, so với `bayGio` theo NGÀY địa phương (không
 * phải "24 giờ trôi"): 23:00 hôm qua vẫn là "Hôm qua" dù cách 16 giờ.
 * - cùng ngày → 'Hôm nay HH:mm' (en: 'Today HH:mm')
 * - ngày liền trước → 'Hôm qua HH:mm' (en: 'Yesterday HH:mm')
 * - cùng năm → 'dd/mm HH:mm' (en: 'mm/dd HH:mm')
 * - khác năm → 'dd/mm/yyyy HH:mm' (en: 'mm/dd/yyyy HH:mm')
 * `bayGio` tiêm vào để test không phụ thuộc đồng hồ máy.
 */
export function nhanMoc(iso: string, bayGio: Date): string {
  const ms = Date.parse(iso)
  if (Number.isNaN(ms)) return ''
  const d = new Date(ms)
  const gio = `${hai(d.getHours())}:${hai(d.getMinutes())}`
  const homNay = new Date(bayGio.getFullYear(), bayGio.getMonth(), bayGio.getDate())
  const ngayD = new Date(d.getFullYear(), d.getMonth(), d.getDate())
  const lechNgay = Math.round((homNay.getTime() - ngayD.getTime()) / 86_400_000)
  if (lechNgay === 0) return t('chung.homNay', { gio })
  if (lechNgay === 1) return t('chung.homQua', { gio })
  // Tự ghép thay vì toLocaleDateString: vi-VN của Intl cho '03-09' khi bỏ năm, lệch chuỗi đang hiện.
  const ngay = hai(d.getDate())
  const thang = hai(d.getMonth() + 1)
  const ngayThang = ngonNguHienTai() === 'en' ? `${thang}/${ngay}` : `${ngay}/${thang}`
  if (d.getFullYear() === bayGio.getFullYear()) return `${ngayThang} ${gio}`
  return `${ngayThang}/${d.getFullYear()} ${gio}`
}
