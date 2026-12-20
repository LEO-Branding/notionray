import { Font } from '@react-pdf/renderer';
import monoRegular from './fonts/JetBrainsMono-Regular.ttf?inline';
import monoItalic from './fonts/JetBrainsMono-Italic.ttf?inline';

// ---------------------------------------------------------------------------
// Font monospace cho code trong PDF — thay GeistMono của
// `@blocknote/xl-pdf-exporter`.
//
// VÌ SAO PHẢI TỰ NHÚNG: exporter hardcode `fontFamily: "GeistMono"` ở HAI chỗ
// (`defaultSchema/blocks.tsx` cho block codeBlock, `defaultSchema/styles.tsx`
// cho style `code` inline) và không có option nào để đổi — đường duy nhất là
// ghi đè mapping, mà ghi đè mapping thì phải có font riêng để trỏ tới.
//
// VÌ SAO KHÔNG DÙNG ĐƯỢC GeistMono: nó THIẾU glyph tiếng Việt. Đo bằng fontkit
// trên đúng TTF mà thư viện bundle: thiếu `ệ ư ờ ắ ễ Ơ ả ạ`, và thiếu cả dấu
// hỏi (U+0309) lẫn dấu nặng (U+0323) dạng combining — nên react-pdf không còn
// đường nào ghép chữ ra. Kết quả trên giấy: code/comment tiếng Việt mất chữ
// loang lổ. Bất biến "font phải đủ dấu" được khoá bằng `pdfFonts.test.ts`, chạy
// trên chính data URL dưới đây.
//
// VÌ SAO `?inline` (data URL base64) chứ không `?url`: `Font.register` phải lấy
// được BYTES của font. Với `?url` thì react-pdf phải fetch một đường dẫn tương
// đối — hỏng trong test (jsdom không phục vụ file của Vite) và phụ thuộc thêm
// một request lúc chạy thật. `?inline` cho đúng thứ upstream tự làm với
// Inter/GeistMono (chúng cũng nằm trong bundle dưới dạng data URL). Cái giá là
// base64 phình ~33% so với TTF gốc, nhưng cả module này chỉ với tới được qua
// `await import()` từ useXuatTrang nên nó nằm trong chunk PDF lazy, KHÔNG
// tính vào trần `bundleEntrySize.test.ts` của entry.
//
// Font: JetBrains Mono v2.304, giấy phép SIL OFL 1.1 — bản gốc `fonts/OFL.txt`.
//
// HAI FILE TTF TRONG REPO ĐÃ ĐƯỢC TỈA, không phải bản tải về nguyên si: chỉ giữ
// ba khoảng Unicode latin + latin-ext + vietnamese, 274KB -> 123KB mỗi biến thể
// (chunk PDF 2,21MB -> 1,80MB raw). Lệnh tái tạo nằm trong
// `tools/fonts/subset-mono.sh` — chạy TAY một lần, CỐ Ý không đưa vào bước
// build để repo/CI không phải có Python + fonttools mới build được.
//
// Hệ quả phải nhớ khi tỉa lại: khoảng `latin` chứa U+00A0 (NBSP) mà
// `codeFenceElement` dùng để giữ chiều cao dòng rỗng — tỉa hụt là mọi dòng
// trống trong code block hoá ô vuông .notdef. Có test khoá riêng vế này.
// ---------------------------------------------------------------------------

/** Nhãn family đăng ký với react-pdf; mọi mapping code phải trỏ vào hằng này. */
export const MONO_FONT_FAMILY = 'JetBrainsMono';

/**
 * Đúng những biến thể được nhúng vào bundle. Test đọc từ đây (chứ không đọc
 * file trên đĩa) để kiểm THỨ THẬT SỰ tới tay người dùng.
 */
export const monoFontDataUrls = {
  regular: monoRegular,
  italic: monoItalic,
} as const;

let daDangKy = false;

/**
 * Đăng ký font mono với react-pdf. Idempotent — `Font.register` cộng dồn vào
 * store TOÀN CỤC của react-pdf, gọi lại sẽ nhét thêm nguồn trùng vào cùng một
 * family.
 *
 * VÌ SAO CÓ BẢN ITALIC (mà không có bold): `FontFamily.resolve` của
 * `@react-pdf/font` lọc nguồn theo `fontStyle` TRƯỚC rồi mới nới theo weight —
 * không có nguồn nào cùng fontStyle thì nó THROW, còn thiếu weight thì nó lặng
 * lẽ lấy nguồn gần nhất. Hệ quả đã tái hiện: một đoạn inline code vừa `code`
 * vừa `italic` làm cả lần xuất PDF chết với "Could not resolve font for
 * GeistMono, fontWeight 400, fontStyle italic" — người dùng không nhận được file
 * nào. Bold thì đã đo là an toàn (rơi về Regular), nên không nhúng thêm ~370KB
 * base64 nữa chỉ để code in đậm đúng nét.
 */
export function registerMonoFont(): void {
  if (daDangKy) return;

  Font.register({ family: MONO_FONT_FAMILY, src: monoFontDataUrls.regular });
  Font.register({
    family: MONO_FONT_FAMILY,
    src: monoFontDataUrls.italic,
    fontStyle: 'italic',
  });

  daDangKy = true;
}

/**
 * Drop every parsed embedded font so the next export re-parses it from its
 * registered source. Call once per export, before `pdf(doc)`.
 *
 * WHY: react-pdf keeps one fontkit font object per registered
 * source for the whole session, and fontkit caches glyph objects on it by id,
 * keeping the code points of whoever created the glyph first. When an export
 * embeds a composite glyph (`à` = `a` + grave in Inter), fontkit's subsetter
 * creates the component `a` with NO code points and caches it. A later export
 * that draws `a` gets that cached glyph, and react-pdf writes its empty code
 * points into `/ToUnicode` (`<0003><>`): the letter is drawn but lost from
 * copy, search and screen readers. A fresh fontkit object per export cannot
 * hold a glyph cached by an earlier one. Inside one export it is safe: layout
 * creates every drawn glyph before the subsetter runs at the end.
 *
 * Standard PDF fonts (Helvetica, ...) are skipped: they have no subset or glyph
 * cache, and react-pdf reads Helvetica as the fallback font without loading it
 * again, so unloading it would break the fallback.
 */
export function resetEmbeddedFontCache(): void {
  for (const family of Object.values(Font.getRegisteredFonts())) {
    for (const source of family.sources) {
      if (source.data === null || source.data.type === 'STANDARD') continue;
      source.data = null;
      // `load()` reuses this promise; leaving it set would keep `data` null.
      source.loadResultPromise = null;
    }
  }
}
