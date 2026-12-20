/**
 * Chèn tiêu đề + thẻ Open Graph theo slug vào vỏ HTML của trang công khai.
 *
 * THUẦN CHUỖI có chủ đích: không biết Hono, không biết Db, không đọc env,
 * không chạm đĩa. Vào là vỏ + meta, ra là HTML. Nhờ vậy toàn bộ logic escape —
 * phần rủi ro nhất — test được mà không dựng gì.
 */

import type { NgonNguHttp } from './ngonNguHttp.js'

/**
 * `trong`, `khongTimThay`, `loi` khớp từng byte src/i18n/{vi,en}/congKhai.ts (test chẵn lẻ
 * ở publicShell.test.ts). `chiaSeRieng`: tiêu đề CHUNG cho vỏ HTML của link `dich_danh` —
 * không được lộ title/icon thật (xem app.ts).
 */
export const TIEU_DE: Record<NgonNguHttp, { trong: string; khongTimThay: string; chiaSeRieng: string; loi: string; loiMoTa: string }> = {
  vi: {
    trong: 'Trang không tên',
    khongTimThay: 'Không tìm thấy trang',
    chiaSeRieng: 'Trang được chia sẻ riêng — NotionRay',
    loi: 'Không mở được trang',
    loiMoTa: 'Tạm thời không tải được trang. Hãy thử lại sau ít phút.',
  },
  en: {
    trong: 'Untitled page',
    khongTimThay: 'Page not found',
    chiaSeRieng: 'Privately shared page — NotionRay',
    loi: 'Could not open the page',
    loiMoTa: 'The page could not be loaded right now. Try again in a few minutes.',
  },
}
export const TIEU_DE_TRONG = TIEU_DE.vi.trong
export const TIEU_DE_KHONG_TIM_THAY = TIEU_DE.vi.khongTimThay
export const TIEU_DE_CHIA_SE_RIENG = TIEU_DE.vi.chiaSeRieng

export interface ShellMeta {
  /** Tiêu đề thô từ bảng public_links. Chuỗi rỗng là hợp lệ (publicLinks.ts). */
  title: string
  icon: string | null
  /** URL tuyệt đối của trang. `null` → KHÔNG sinh thẻ og nào (ca 404). */
  ogUrl: string | null
}

/**
 * HTML trả về khi không đọc được DB hoặc không đọc được vỏ.
 *
 * TỰ CHỨA hoàn toàn: nhánh này chạy đúng lúc ta không biết bundle nào đang
 * hiện hành, nên mọi tham chiếu `/assets/*` đều có thể 404. Không nhúng chi
 * tiết lỗi và không nhúng slug — trang này phục vụ người lạ.
 */
export function htmlLoiToiGian(lang: NgonNguHttp): string {
  const t = TIEU_DE[lang]
  return `<!doctype html>
<html lang="${lang}">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="robots" content="noindex" />
    <title>${t.loi}</title>
  </head>
  <body>
    <p>${t.loiMoTa}</p>
  </body>
</html>`
}
export const HTML_LOI_TOI_GIAN = htmlLoiToiGian('vi')

/** Escape cho NỘI DUNG phần tử (giữa <title> và </title>). */
function escapeText(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

/** Escape cho GIÁ TRỊ THUỘC TÍNH (bên trong content="..."). */
function escapeAttr(s: string): string {
  return escapeText(s).replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}

export function renderShell(shell: string, meta: ShellMeta, lang: NgonNguHttp = 'vi'): string {
  if (!shell.includes('</head>')) {
    throw new Error('HTML shell has no </head>: nowhere to insert the meta tags')
  }

  const tieuDe = meta.title === '' ? TIEU_DE[lang].trong : meta.title
  const nhan = meta.icon === null ? tieuDe : `${meta.icon} ${tieuDe}`

  const the = [`    <title>${escapeText(nhan)}</title>`]
  if (meta.ogUrl !== null) {
    the.push(
      `    <meta property="og:title" content="${escapeAttr(nhan)}">`,
      `    <meta property="og:type" content="article">`,
      `    <meta property="og:url" content="${escapeAttr(meta.ogUrl)}">`,
      `    <meta name="twitter:card" content="summary">`,
    )
  }

  // Gỡ <title> sẵn có RỒI chèn cả khối trước </head>: chỉ cần MỘT mốc bắt buộc
  // thay vì hai, nên vỏ đổi bố cục sau này cũng không làm hỏng chỗ này. Cả hai
  // phép đều nhắm lần xuất hiện ĐẦU TIÊN để hành vi luôn xác định.
  const khongTitle = shell.replace(/[ \t]*<title>[\s\S]*?<\/title>\r?\n?/i, '')
  // Dùng dạng HÀM cho tham số 2: String.replace diễn giải $&, $`, $', $$ trong
  // replacement STRING kể cả khi pattern là chuỗi thường (không phải regex).
  // Tiêu đề người dùng nằm trong chuỗi thay thế và escapeText/escapeAttr
  // không đụng ký tự $ — dạng hàm không diễn giải gì nên chặn đứt kênh này.
  const voKhongTitle = khongTitle.replace('</head>', () => `${the.join('\n')}\n  </head>`)
  // Vỏ build mang lang cố định; trình đọc màn hình và công cụ tìm kiếm cần lang khớp chữ thật của trang.
  return voKhongTitle.replace(/(<html\b[^>]*?\blang=")[^"]*(")/i, (_m, a: string, b: string) => `${a}${lang}${b}`)
}
