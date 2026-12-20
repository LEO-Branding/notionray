import type { NgonNguHttp } from './ngonNguHttp.js'

/** Chữ của tin Telegram do server tự gửi, theo `NOTIONRAY_LANG`. Dựng câu ở một chỗ để `soanTin` không rẽ nhánh theo ngôn ngữ. */
export const CHU_TIN: Record<NgonNguHttp, {
  khongTen: string
  dauTin(tieuDe: string, so: number): string
  anDanh: string
  them(n: number): string
  xem(url: string): string
}> = {
  vi: {
    khongTen: 'Trang không tên',
    dauTin: (tieuDe, so) => `Form «${tieuDe}» có ${so} phản hồi mới`,
    anDanh: 'Ẩn danh',
    them: (n) => `+${n} người khác`,
    xem: (url) => `Xem: ${url}`,
  },
  en: {
    khongTen: 'Untitled page',
    dauTin: (tieuDe, so) => `Form «${tieuDe}» has ${so} new ${so === 1 ? 'response' : 'responses'}`,
    anDanh: 'Anonymous',
    them: (n) => `+${n} more`,
    xem: (url) => `View: ${url}`,
  },
}

const TIN_THU: Record<NgonNguHttp, string> = {
  vi: 'Tin thử từ NotionRay — kênh thông báo phản hồi form đã nối.',
  en: 'Test message from NotionRay — the form response notification channel is connected.',
}

export function tinThu(lang: NgonNguHttp): string {
  return TIN_THU[lang]
}
