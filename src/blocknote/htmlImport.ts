import { BlockNoteEditor } from '@blocknote/core';
import { schema } from './schema';
import type { PartialBlock } from './schema';

// Chiều IMPORT cho HTML — anh em của `markdownImport.ts` (đọc comment dài ở đó
// về vì sao editor headless module-scope là an toàn: không mount, và
// `tryParseHTMLToBlocks` — cùng ExportManager với `tryParseMarkdownToBlocks`,
// đã kiểm ở BlockNoteEditor.d.ts:733 (@blocknote/core 0.52.1): ĐỒNG BỘ, trả
// `Block[]`, không ghi vào document của editor).
//
// CỐ Ý tách `htmlImportEditor` riêng thay vì dùng chung `importEditor` của
// markdownImport.ts — giữ đúng tiền lệ "mỗi hướng chuyển đổi tự chứa" đã ghi
// trong comment của cả markdownImport.ts lẫn markdownExport.ts; đổi lại một
// object editor headless không mount, không giữ DOM.
/** @internal chỉ export để test ghim 2 invariant trên — code sản xuất gọi `importHtmlToBlocks`. */
export const htmlImportEditor = BlockNoteEditor.create({ schema });

/** Element bị xoá NGUYÊN CÂY: hoặc chạy được code (script/iframe/object/embed),
 *  hoặc rò metadata/style toàn cục vào tài liệu (style/link/meta).
 *  CHỮ THƯỜNG và so bằng `localName`: element trong namespace SVG/MathML giữ
 *  `tagName` chữ thường (`<svg><script>` → tagName 'script', KHÔNG phải
 *  'SCRIPT') — so `tagName` với danh sách chữ hoa là cho chúng lọt nguyên văn. */
const DANGEROUS_TAGS = new Set(['script', 'style', 'iframe', 'object', 'embed', 'link', 'meta']);

/** URL scheme chạy được code khi gán vào href/src. So khớp trên chuỗi ĐÃ LỌC
 *  control char + whitespace (xem `stripUrlNoise`), nên không cần `^\s*`. */
const DANGEROUS_URL = /^(javascript:|data:text\/html)/i;

/** Trình duyệt BỎ QUA TAB/newline/control char (C0) khi phân giải scheme, nên
 *  `java\tscript:alert(1)` chạy y như `javascript:` — phải lọc các ký tự đó ra
 *  TRƯỚC khi so regex, nếu không kẻ chèn một TAB giữa scheme là lách được.
 *  (Cùng lớp lỗi mà `stripControlChars` trong lib/safeUrl.ts xử lý cho đường
 *  normalize block — nhắc lại ở đây vì hàm này lọc để LÀM SẠCH giá trị trả về,
 *  còn bên kia chỉ lọc để SOI scheme.) */
function stripUrlNoise(value: string): string {
  // eslint-disable-next-line no-control-regex -- lọc C0 là mục đích của hàm
  return value.replace(/[\u0000-\u0020]/g, '');
}

/**
 * Lọc HTML ngoài trước khi parse — DEFENSE-IN-DEPTH, không phải lá chắn duy
 * nhất: BlockNote 0.52.1 parse HTML trong document RỜI/inert
 * (`document.implementation.createHTMLDocument`, xem nestedLists.ts của
 * thư viện — chính họ ghi "prevent XSS"), và `normalizeImportedBlocks` phía
 * sau còn có `normalizeUrlProp` chặn URL nguy hiểm lần nữa. Vẫn lọc ở đây vì:
 * (a) không có gì đảm bảo mọi phiên bản BlockNote tương lai giữ nguyên cách
 * parse inert đó, và (b) dữ liệu HTML ngoài thì LUÔN nên lọc tại ranh giới
 * vào, không dựa vào nội tình của thư viện.
 */
export function sanitizeImportedHtml(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  // Chụp danh sách trước khi xoá — xoá trong lúc duyệt TreeWalker là tự cưa cành.
  for (const el of Array.from(doc.body.querySelectorAll('*'))) {
    if (DANGEROUS_TAGS.has(el.localName)) {
      el.remove();
      continue;
    }
    for (const attr of Array.from(el.attributes)) {
      if (/^on/i.test(attr.name)) {
        el.removeAttribute(attr.name);
      } else if (
        (attr.name === 'href' || attr.name === 'src') &&
        DANGEROUS_URL.test(stripUrlNoise(attr.value))
      ) {
        el.removeAttribute(attr.name);
      }
    }
  }
  return doc.body.innerHTML;
}

/**
 * Parse HTML thành danh sách block. Fence `<pre><code data-language="mermaid">`
 * tự thành custom block mermaid/chart — KHÔNG phải nhờ code ở đây mà nhờ hook
 * `parse` (kèm `runsBefore: ['codeBlock']`) trong schema.ts, vốn chạy đúng ở
 * tầng HTML→block này; vì vậy cũng KHÔNG cần `convertCustomFences` như đường
 * markdown.
 *
 * KHÔNG chuẩn hoá CRLF (ngược với `importMarkdownToBlocks` — đọc lý do bên đó):
 * markdown cắt dòng bằng `split("\n")` nên `\r` sót phá cú pháp; parser HTML
 * gộp `\r` vào whitespace theo chuẩn, còn bên trong `<pre>` thì `\r` LÀ nội
 * dung thật — chuẩn hoá ở đây là sửa dữ liệu của người dùng.
 *
 * Lưu ý môi trường: cần `document`/`DOMParser` toàn cục (trình duyệt hoặc
 * jsdom) — ràng buộc nằm ở lúc GỌI, không phải lúc import module.
 */
export function importHtmlToBlocks(html: string): PartialBlock[] {
  return htmlImportEditor.tryParseHTMLToBlocks(sanitizeImportedHtml(html));
}
