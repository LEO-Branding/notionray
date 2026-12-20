/**
 * Trang hiện ra khi một người xem chạm trần rate limit trên `/p/<slug>`.
 *
 * Là HTML tự chứa, KHÔNG tài nguyên ngoài: đây là trang chỉ xuất hiện lúc hệ
 * thống đang chịu tải bất thường, nên nó phải dựng được mà không phụ thuộc bất
 * cứ thứ gì khác còn sống. Cùng lý do không có `<script>`.
 *
 * Đường `/api/public/doc/*` KHÔNG dùng trang này — nó là API, client của nó đọc
 * text/JSON chứ không render HTML.
 */
import type { NgonNguHttp } from './ngonNguHttp.js'

const CHU: Record<NgonNguHttp, { tieuDe: string; cau: (giay: number) => string }> = {
  vi: {
    tieuDe: 'Đang có quá nhiều lượt xem',
    cau: (g) => `Trang này đang nhận nhiều yêu cầu cùng lúc. Thử lại sau khoảng ${g} giây.`,
  },
  en: {
    tieuDe: 'Too many visitors right now',
    cau: (g) => `This page is getting many requests at once. Try again in about ${g} ${g === 1 ? 'second' : 'seconds'}.`,
  },
}

export function trang429Html(retryAfterGiay: number, lang: NgonNguHttp = 'vi'): string {
  const chu = CHU[lang]
  // Số giây đi thẳng vào HTML nên phải là số THẬT: nguồn của nó là phép tính
  // trên đồng hồ tiêm được, một `now()` hỏng sẽ đẩy NaN/Infinity ra tận trang.
  const giay = Number.isFinite(retryAfterGiay) ? Math.max(1, Math.ceil(retryAfterGiay)) : 60
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${chu.tieuDe}</title>
<style>
  :root { color-scheme: light dark; }
  body {
    margin: 0; min-height: 100vh; display: flex; align-items: center;
    justify-content: center; background: #ffffff; color: #1f2328;
    font-family: ui-sans-serif, system-ui, "Segoe UI", Roboto, sans-serif;
    padding: 24px;
  }
  main { max-width: 32rem; text-align: center; }
  h1 { font-size: 1.5rem; margin: 0 0 0.75rem; font-weight: 600; }
  p { margin: 0; line-height: 1.6; color: #57606a; }
  @media (prefers-color-scheme: dark) {
    body { background: #0d1117; color: #e6edf3; }
    p { color: #9198a1; }
  }
</style>
</head>
<body>
<main>
  <h1>${chu.tieuDe}</h1>
  <p>${chu.cau(giay)}</p>
</main>
</body>
</html>`
}
