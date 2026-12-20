// Cú pháp markdown của inline `@trang` (pageLink): `[Tên trang](?page=<id>)`.
//
// Vì sao là `?page=<id>` chứ không phải scheme riêng kiểu `page:<id>`: parser
// markdown của BlockNote 0.52.1 TƯỚC BỎ link có scheme lạ (`page:`, `notion://`,
// `page://` — đã đo: chỉ còn chữ, link mất) nhưng GIỮ link tương
// đối. `?page=<id>` lại đúng là cách App phản chiếu trang đang mở lên URL
// (`src/App.tsx`, `url.searchParams.set('page', id)`), nên link agent ghi ra
// mở được thật trong app — không phải mã hoá bịa.
//
// Hai hàm này là NƠI DUY NHẤT biết cú pháp đó: chiều export (`PageLinkSpec.tsx`,
// `toExternalHTML`) và chiều import (`markdownImport.ts`) đều gọi vào đây, nên
// đổi cú pháp là đổi một chỗ, hai chiều không thể lệch nhau.

const TIEN_TO = '?page='

// Id trang: UUID hoặc `id-<base36>-<base36>` (xem `src/utils/id.ts`) — đều chỉ
// gồm chữ, số, `-`, `_`. Chặt ở đây để `?page=abc&x=1` hay id rỗng không bị
// nhận nhầm thành liên kết nội bộ.
const ID_HOP_LE = /^[A-Za-z0-9_-]+$/

/** href tương đối trỏ tới một trang trong app. */
export function hrefTrang(pageId: string): string {
  return `${TIEN_TO}${pageId}`
}

/**
 * Trích `pageId` từ href nếu đó là liên kết nội bộ `?page=<id>` (chấp nhận thêm
 * dấu `/` đầu vì một số nguồn chuẩn hoá link tương đối thành `/?page=`).
 * Trả `null` cho mọi href khác — link ngoài phải giữ nguyên là link thường.
 */
export function pageIdTuHref(href: string): string | null {
  const goc = href.startsWith('/') ? href.slice(1) : href
  if (!goc.startsWith(TIEN_TO)) return null
  const id = goc.slice(TIEN_TO.length)
  return ID_HOP_LE.test(id) ? id : null
}
