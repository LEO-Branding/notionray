// Pha 2 — đưa mọi loại file nguồn về markdown mà API agent nhận được.

export interface ThamChieu {
  /** Chuỗi y như nó nằm trong markdown (còn mã hoá phần trăm). */
  token: string
  /** Đường dẫn đã giải mã, tương đối so với file chứa. */
  dich: string
}

export interface KetQuaChuyenDoi {
  tieuDe: string
  markdown: string
  media: ThamChieu[]
  lienKet: ThamChieu[]
}

/** API trả 400 khi `title` vượt 200 KÝ TỰ (không phải byte). */
export function catTieuDe(tieuDe: string): string {
  return tieuDe.trim().slice(0, 200)
}

/** Link tới nơi khác trên Internet — giữ nguyên, không phải trang Notion. */
function laUrlNgoai(dich: string): boolean {
  return /^(https?:|data:|mailto:|\/\/)/i.test(dich)
}

/** decodeURIComponent ném khi gặp `%` lẻ (tên file người dùng đặt tay có thể
 *  chứa). Giữ nguyên chuỗi gốc còn hơn làm hỏng cả lượt nhập. */
function giaiMa(dich: string): string {
  try {
    return decodeURIComponent(dich)
  } catch {
    return dich
  }
}

/** File export thật (cả .md lẫn .csv) hay mở đầu bằng BOM U+FEFF — không gỡ
 *  thì nó dính thẳng vào tiêu đề/tên cột đầu tiên, một ký tự vô hình lẫn vào
 *  dữ liệu công khai. */
function goBom(noiDung: string): string {
  return noiDung.replace(/^﻿/, '')
}

// Nhóm URL trong `![]()`/`[]()`, chấp nhận dấu ngoặc đơn theo BA dạng, THỬ
// THEO ĐÚNG THỨ TỰ dưới (alternation ưu tiên nhánh đứng trước):
//   1. `\([^()]*\)`  — một CẶP ngoặc CÂN BẰNG, nuốt trọn cả cặp. Notion mã hoá
//      khoảng trắng thành `%20` nhưng KHÔNG mã hoá `(`/`)` trong tên thư
//      mục/tệp, nên bản `[^)\s]+` cũ cắt cụt token tại dấu `)` ĐẦU TIÊN gặp
//      phải, vd `Upsell%20(between%20checkout%20&%20thank%20you)%2037d283f0/…`
//      (đo trên 708 file thật: 9 ảnh bị cắt cụt trước bản vá này).
//   2. `\(`          — một dấu `(` ĐƠN LẺ, không cần `)` đóng cân bằng. Notion
//      CẮT NGẮN tên thư mục dài (giữ hash ở cuối) và có thể cắt đứt mất dấu
//      `)` đóng, để lại `(` mồ côi giữa đường dẫn — nếu bắt buộc ngoặc phải
//      luôn cân bằng (bỏ nhánh này), alternation không khớp được KÝ TỰ NÀO ở
//      vị trí đó nên toàn bộ `!\[...\]\(...\)` FAIL, mất TRẮNG ảnh (đã tự đo:
//      một file 13 ảnh còn 0 khi chỉ dùng nhánh 1+3, không có nhánh này).
//   3. `[^()\s]`     — ký tự thường, không phải ngoặc/khoảng trắng.
// Dấu `)` KHÔNG BAO GIỜ được nuốt một mình (chỉ nuốt được khi đi kèm `(` mở
// ngay trước nó trong nhánh 1) — nhờ vậy dấu `)` đóng markdown luôn được dành
// đúng chỗ, kể cả khi có nhiều `![]()` liền nhau không cách nhau bằng khoảng
// trắng.
const MAU_ANH = /!\[[^\]]*\]\(((?:\([^()]*\)|\(|[^()\s])+)(?:\s+"[^"]*")?\)/g
const MAU_LINK = /(?<!!)\[[^\]]*\]\(((?:\([^()]*\)|\(|[^()\s])+)(?:\s+"[^"]*")?\)/g

/** Quét một markdown đã dựng xong để thu ảnh cục bộ + link chéo sang trang
 *  khác. DÙNG CHUNG cho cả `chuyenDoiMarkdown` lẫn `chuyenDoiHtml`: nếu hai
 *  hàm đó CHÉP TAY hai vòng lặp gần giống hệt nhau thì một chỉnh sửa
 *  (vd cho phép anchor `#...` sau đuôi file) dễ chỉ theo sang một
 *  bản — bản kia lệch mà không ai biết cho tới khi đo trên dữ liệu thật. Gộp
 *  vào một chỗ để không còn "hai vòng lặp phải nhớ sửa cùng lúc". */
function thuThamChieu(markdown: string): { media: ThamChieu[]; lienKet: ThamChieu[] } {
  const media: ThamChieu[] = []
  for (const khop of markdown.matchAll(MAU_ANH)) {
    if (laUrlNgoai(khop[1])) continue
    media.push({ token: khop[1], dich: giaiMa(khop[1]) })
  }
  const lienKet: ThamChieu[] = []
  for (const khop of markdown.matchAll(MAU_LINK)) {
    if (laUrlNgoai(khop[1])) continue
    // Notion sinh link chéo trỏ tới heading của trang khác, ví dụ
    // `Trang khac.md#mot-de-muc` — cho phép anchor sau đuôi file.
    if (!/\.(md|html|csv)(#.*)?$/i.test(khop[1])) continue
    // `dich` dùng để TRA FILE theo tên ở pha sau nên phải bỏ anchor: không
    // file thật nào có `#...` trong tên, giữ lại sẽ làm mọi lượt tra khớp
    // trượt. Vị trí heading trong trang đích không được giữ lại ở đây.
    const duongDanKhongAnchor = khop[1].replace(/#.*$/, '')
    // F1 — exportBlocksToMarkdown của app thoát ký tự markdown trong URL, nên
    // link tới trang có `(`/`)` trong tên ra dạng `Health \(sức khoẻ\)
    // 3a15….html`. `dich` dùng để TRA FILE bằng path.resolve so với tên file
    // THẬT trên đĩa (vốn không có backslash) — không gỡ thì 38/884 link chéo
    // trên 707 trang HTML thật trượt tra lặng lẽ (xem test bên dưới). Chỉ gỡ
    // ở `dich`, giữ `token` y nguyên vì nó phải khớp đúng văn bản gốc để
    // `vaLienKetMarkdown` thay thế được.
    const khongEscape = duongDanKhongAnchor.replace(/\\(.)/g, '$1')
    lienKet.push({ token: khop[1], dich: giaiMa(khongEscape) })
  }
  return { media, lienKet }
}

export function chuyenDoiMarkdown(noiDung: string, tenDuPhong: string): KetQuaChuyenDoi {
  // CRLF → LF trước mọi thứ: parser markdown của app không gỡ `\r`, để lọt thì
  // chỉ dòng cuối mỗi khối được hiểu đúng.
  const than = goBom(noiDung).replace(/\r\n/g, '\n')
  const dongDau = /^#\s+(.+)$/m.exec(than.split('\n\n')[0] ?? '')
  const coH1 = than.startsWith('# ')
  // I4 — dòng `# ` CÓ MẶT nhưng chỉ toàn khoảng trắng sau đó (`#  \n`, hai
  // dấu cách trở lên) vẫn khớp `(.+)` của regex trên (khoảng trắng cũng là
  // "một ký tự bất kỳ"), nên trước bản vá `catTieuDe` trim ra chuỗi RỖNG mà
  // KHÔNG rơi về `tenDuPhong` — API từ chối title rỗng bằng 400 (đo trên 813
  // trang thật: 13 trang dính, xem chuyenDoiHtml bên dưới cho ca HTML).
  const tieuDeH1 = coH1 && dongDau !== null ? dongDau[1].trim() : ''
  const tieuDe = catTieuDe(tieuDeH1 === '' ? tenDuPhong : tieuDeH1)
  const markdown = (coH1 ? than.replace(/^#\s+.+\n?/, '') : than).trim()
  const { media, lienKet } = thuThamChieu(markdown)
  return { tieuDe, markdown, media, lienKet }
}

/** Parser CSV theo RFC 4180: ngoặc kép bao ô, `""` là một dấu ngoặc kép, ô
 *  trong ngoặc kép được phép chứa xuống dòng. Tự viết vì cần đúng 30 dòng và
 *  không đáng kéo thêm dependency vào một script chạy một lần. */
export function phanTichCsv(noiDung: string): string[][] {
  const hang: string[][] = []
  let dong: string[] = []
  let o = ''
  let trongNgoac = false
  const van = goBom(noiDung).replace(/\r\n/g, '\n')

  for (let i = 0; i < van.length; i += 1) {
    const c = van[i]
    if (trongNgoac) {
      if (c === '"') {
        if (van[i + 1] === '"') { o += '"'; i += 1 } else { trongNgoac = false }
      } else { o += c }
      continue
    }
    if (c === '"') { trongNgoac = true; continue }
    if (c === ',') { dong.push(o); o = ''; continue }
    if (c === '\n') { dong.push(o); hang.push(dong); dong = []; o = ''; continue }
    o += c
  }
  if (o !== '' || dong.length > 0) { dong.push(o); hang.push(dong) }
  // Chỉ bỏ dòng trắng Ở CUỐI mảng (dòng trắng cuối file) — một hàng rỗng nằm
  // GIỮA file có thể là record thật, lọc trên toàn mảng sẽ mất dữ liệu.
  while (hang.length > 0) {
    const cuoi = hang[hang.length - 1]
    if (cuoi.length === 1 && cuoi[0] === '') { hang.pop(); continue }
    break
  }
  return hang
}

/** Ô bảng markdown không chịu được `|` lẫn xuống dòng — thoát cái đầu, gộp cái sau. */
function thoatOBang(o: string): string {
  return o.replace(/\|/g, '\\|').replace(/\n+/g, ' ').trim()
}

export function chuyenDoiCsv(noiDung: string, tenDuPhong: string): KetQuaChuyenDoi {
  const hang = phanTichCsv(noiDung)
  if (hang.length === 0) {
    return { tieuDe: catTieuDe(tenDuPhong), markdown: '*(Bảng rỗng trong bản export.)*', media: [], lienKet: [] }
  }
  const soCot = Math.max(...hang.map((d) => d.length))
  const dongBang = (o: string[]) =>
    `| ${Array.from({ length: soCot }, (_, i) => thoatOBang(o[i] ?? '')).join(' | ')} |`
  const dong = [
    dongBang(hang[0]),
    `| ${Array.from({ length: soCot }, () => '---').join(' | ')} |`,
    ...hang.slice(1).map(dongBang),
  ]
  return { tieuDe: catTieuDe(tenDuPhong), markdown: dong.join('\n'), media: [], lienKet: [] }
}

/** Lấy nội dung một thẻ theo class, không cần DOM — chỉ dùng cho HTML do
 *  chính Notion sinh ra, cấu trúc cố định. */
function trichTheo(html: string, mau: RegExp): string | null {
  const khop = mau.exec(html)
  return khop === null ? null : khop[1]
}

function goThe(html: string): string {
  return html.replace(/<[^>]*>/g, '')
}

function giaiMaThucThe(van: string): string {
  return van
    // Thực thể số HỆ HEX (`&#x27;`) — Notion phát dạng này cho dấu nháy đơn
    // trong tiêu đề (đo trên 708 file: 3 file dùng `&#x27;`, không file nào
    // dùng `&#39;` thập phân). Phải chạy TRƯỚC lượt thay `&amp;` bên dưới —
    // nếu không, `&amp;#x27;` (nếu có) sẽ bị `&amp;` nuốt mất `&` trước khi
    // tới lượt hex, làm chuỗi hex còn sót lại nửa vời.
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
}

/** BlockNote import KHÔNG có mapping cho `<figcaption>` — hễ nó xuất hiện
 *  bên trong `<figure>`, cả khối `<figure>...</figure>` bị nhả NGUYÊN VĂN
 *  làm HTML thô vào markdown thay vì ra `![]()` (I3, đo trên 708 file thật:
 *  245 ảnh cục bộ trong page-body → 216 ra đúng, 24 nhả HTML thô ở 16 file,
 *  5 mất hẳn — đã tự kiểm bằng bundle thật, không suy đoán từ đọc mã nguồn).
 *  `<figure><a><img></a></figure>` MỘT MÌNH (không figcaption) đã hoạt động
 *  đúng, kể cả có `<a>` bọc `<img>` — nên chỉ cần kéo `<figcaption>` RA
 *  NGOÀI `<figure>`, đổi thành `<p>` ngay sau, không cần đụng gì khác bên
 *  trong (đã đối chứng cả trường hợp figcaption chứa link: link đó vẫn ra
 *  đúng markdown sau khi kéo ra `<p>`). */
function haFigcaption(html: string): string {
  return html.replace(
    /(<figure\b[^>]*>[\s\S]*?)<figcaption[^>]*>([\s\S]*?)<\/figcaption>([\s\S]*?<\/figure>)/gi,
    (_, truoc: string, noiDung: string, sau: string) => `${truoc}${sau}<p>${noiDung}</p>`,
  )
}

/**
 * `doiSangMarkdown` được TIÊM chứ không import: bản thật kéo cả cây BlockNote
 * và chỉ chạy được sau khi vite bundle (xem htmlSangMarkdown.ts), trong khi
 * module này phải nạp được bằng `tsx` thuần và test được không cần DOM.
 */
export function chuyenDoiHtml(
  html: string,
  tenDuPhong: string,
  doiSangMarkdown: (html: string) => string,
): KetQuaChuyenDoi {
  const tieuDeTho = trichTheo(html, /<h1[^>]*class="[^"]*page-title[^"]*"[^>]*>([\s\S]*?)<\/h1>/i)
  // I4 — Notion vẫn ghi `<h1 class="page-title"></h1>` RỖNG cho trang không
  // đặt tên (thẻ CÓ MẶT, không phải thiếu thẻ), nên `tieuDeTho === null` một
  // mình không đủ để bắt ca này — coi chuỗi rỗng/toàn khoảng trắng sau khi
  // giải mã như "không tìm thấy" để cùng rơi về `tenDuPhong` (đo trên 813
  // trang thật: 13 trang dính, title rỗng bị API từ chối 400).
  const tieuDeGiaiMa = tieuDeTho === null ? '' : giaiMaThucThe(goThe(tieuDeTho)).trim()
  const tieuDe = catTieuDe(tieuDeGiaiMa === '' ? tenDuPhong : tieuDeGiaiMa)
  const thanTho = trichTheo(html, /<div[^>]*class="[^"]*page-body[^"]*"[^>]*>([\s\S]*)<\/div>/i) ?? html
  const markdown = doiSangMarkdown(haFigcaption(thanTho)).trim()
  const { media, lienKet } = thuThamChieu(markdown)
  return { tieuDe, markdown, media, lienKet }
}
