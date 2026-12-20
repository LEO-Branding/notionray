import { BlockNoteEditor } from '@blocknote/core';
import { CUSTOM_FENCE_LANGUAGES, schema } from './schema';
import type { PartialBlock } from './schema';
import { pageIdTuHref } from './pageLinkMarkdown';
import { foldDirectiveBlocks, isolateDirectiveLines } from './directiveImport';

// Chiều NGƯỢC của `markdownExport.ts` (F018). Mọi trích dẫn `node_modules` trong
// file này đã tự mở file kiểm chứng ở @blocknote/core 0.52.1; trỏ bằng TÊN SYMBOL
// thay vì số dòng để không rot khi nâng version.
//
// Dựng 1 BlockNoteEditor DÙNG CHUNG ở module scope, cùng lý do và cùng tiền lệ như
// `exportEditor` (xem comment dài trong `markdownExport.ts`, và `sampleEditor` trong
// `src/models/factory.ts`). Hai tính chất khiến việc tái dùng an toàn ở CHIỀU IMPORT
// cũng đã tự đo, không suy diễn từ chiều export:
// - Editor không bao giờ được mount, nên `headless` vẫn là `true`.
// - `tryParseMarkdownToBlocks` KHÔNG ghi vào document của editor: nó chỉ mượn
//   `pmSchema` rồi trả về mảng block mới. Đường gọi thật (phản trực giác, xem ghi chú
//   bên dưới): `BlockNoteEditor.tryParseMarkdownToBlocks`
//   (src/editor/BlockNoteEditor.ts) → `this._exportManager.tryParseMarkdownToBlocks`
//   → `src/editor/managers/ExportManager.ts`, thân hàm đúng một dòng
//   `return markdownToBlocks(markdown, this.editor.pmSchema)` → hàm `markdownToBlocks`
//   trong `src/api/parsers/markdown/parseMarkdown.ts`. Không nhánh nào chạm tới
//   `editor.document`. Đo thực tế sau nhiều lần parse: `importEditor.document` vẫn
//   đúng 1 paragraph rỗng mặc định.
//
// GHI CHÚ phản trực giác cho người đọc sau: đường IMPORT nằm trong **ExportManager**.
// KHÔNG có `ImportManager` trong 0.52.1 — `ls src/editor/managers/` chỉ có
// BlockManager, EventManager, ExportManager, ExtensionManager, SelectionManager,
// StateManager, StyleManager. Đừng đi tìm file đó.
//
// Cả hai invariant trên được GHIM bằng test "hai lần gọi liên tiếp là độc lập..."
// trong `markdown.test.ts`.
//
// CỐ Ý tách `importEditor` riêng thay vì dùng chung `exportEditor` của
// `markdownExport.ts`: giữ mỗi hướng chuyển đổi tự chứa (không module nào phải import
// nội bộ của module kia), đổi lại một object editor headless — vốn không mount, không
// giữ DOM. Gộp lại là việc dọn dẹp nằm ngoài phạm vi F019.
/** @internal chỉ export để test ghim 2 invariant trên — code sản xuất gọi `importMarkdownToBlocks`. */
export const importEditor = BlockNoteEditor.create({ schema });

// Nhãn fence <-> loại custom block. KHÔNG khai lại danh sách ở đây: nó được import
// từ `schema.ts` (nguồn chân lý duy nhất — xem docstring của `CUSTOM_FENCE_LANGUAGES`).
// Trước đây hai file mỗi bên giữ một bản sao, nên thêm custom block thứ 3 mà chỉ sửa
// một bên sẽ hỏng im lặng.
//
// `satisfies` ràng buộc danh sách vào schema thật lúc BIÊN DỊCH: gõ sai hay đổi tên
// block mà quên sửa sẽ đỏ ngay, thay vì âm thầm sinh ra block không tồn tại trong
// schema và chỉ vỡ lúc chạy. Phép kiểm đặt Ở ĐÂY chứ không ở `schema.ts` vì tại đó
// `schema` còn đang được dựng và phụ thuộc ngược vào chính hằng này (vòng lặp suy
// luận kiểu).
//
// Danh sách này PHẢI khớp với `language` mà `codeFenceExternalHTML.tsx` phát ra ở
// chiều export — đó là điều kiện để round-trip khép kín, và là thứ các test round-trip
// trong `markdown.test.ts` canh gác.
const CUSTOM_FENCE_TYPES = CUSTOM_FENCE_LANGUAGES satisfies readonly (keyof (typeof schema)['blockSchema'])[];

type CustomFenceType = (typeof CUSTOM_FENCE_TYPES)[number];

// So khớp CHÍNH XÁC, KHÔNG bỏ qua hoa/thường và KHÔNG tách token đầu của info-string.
// Đây là quyết định có chủ đích, không phải thiếu sót — đã đo hành vi thật ở 0.52.1:
//   ```Mermaid            -> props.language === 'Mermaid'
//   ```mermaid title="x"  -> props.language === 'mermaid title="x"'  (BlockNote KHÔNG
//                            hề tách info-string, nó bê nguyên cả chuỗi vào `language`)
// Cả hai ở lại dạng `codeBlock`. Chấp nhận được vì đường export của chính app luôn
// phát nhãn lowercase không tham số (`codeFenceExternalHTML.tsx` hard-code
// `language="mermaid"` / `language="chart"`), nên round-trip — ca sử dụng thật của
// F019 — luôn khớp. Nới lỏng (`toLowerCase()`, tách token đầu) là phạm vi tương lai
// nếu có nhu cầu thật từ markdown do người khác viết; thêm bây giờ là đoán mò, và mỗi
// nới lỏng đều mở thêm rủi ro nuốt nhầm code block của người dùng.
function isCustomFenceLanguage(language: unknown): language is CustomFenceType {
  return (
    typeof language === 'string' && (CUSTOM_FENCE_TYPES as readonly string[]).includes(language)
  );
}

// Nội dung code block là mảng inline content toàn text node
// (đã dump thực tế: `[{ type: 'text', text: '...', styles: {} }]`; fence rỗng cho
// `content: []`). Nối lại để lấy source thô.
//
// KHÔNG `.trim()`: whitespace ở biên là nội dung thật của người dùng — đúng đối xứng
// với chiều export, và là điều kiện để round-trip giữ nguyên source (ghim bằng test
// biên ở cả hai file).
function codeBlockText(block: { content?: unknown }): string {
  const content = block.content;
  if (!Array.isArray(content)) return '';
  return (content as Array<{ text?: string }>).map((node) => node.text ?? '').join('');
}

// ---------------------------------------------------------------------------
// TRẠNG THÁI THẬT CỦA HÀM NÀY (đọc trước khi sửa): nay là FALLBACK KHÔNG CÒN ĐƯỢC
// KÍCH HOẠT trên đường đi bình thường.
//
// Từ F023, `schema.ts` gắn hook `parse` (kèm `runsBefore: ['codeBlock']`) cho cả
// hai custom block. Hook đó chạy Ở TẦNG HTML->block, tức TRƯỚC khi
// `tryParseMarkdownToBlocks` trả mảng về đây, nên fence ```mermaid/```chart đã là
// block `mermaid`/`chart` rồi — không còn `codeBlock` nào mang `props.language`
// là nhãn custom để `isCustomFenceLanguage` trả `true`. Đã đo mọi biến thể
// (top-level, lồng trong list, fence rỗng, tilde `~~~`): không đường nào vào được
// nhánh chuyển đổi bên dưới.
//
// VÌ SAO VẪN GIỮ: xoá là việc của F019 (ngoài phạm vi F023), và hàm vẫn là lưới
// an toàn đúng đắn nếu một ngày hook `parse` không khớp (vd BlockNote đổi hình
// dạng HTML mà `markdownToHtml` sinh ra).
//
// HỆ QUẢ CHO NGƯỜI SỬA SAU: thêm custom block thứ 3 mà chỉ sửa danh sách nhãn thì
// hành vi ĐÚNG đến từ hook `parse` trong `schema.ts`, KHÔNG phải từ hàm này. Cả
// hai nay đọc chung `CUSTOM_FENCE_LANGUAGES` nên không thể lệch nhau, nhưng đừng
// thêm luật nhận diện mới vào riêng đây rồi tưởng nó có tác dụng.
//
// Duyệt ĐỆ QUY: parser markdown thật sự sinh `children` (fence thụt lề bên trong list
// item), nên chỉ quét mảng cấp gốc sẽ bỏ sót — đã kiểm chứng bằng dump và ghim bằng
// hai test "fence lồng trong list item" / "lồng sâu hai cấp".
// ---------------------------------------------------------------------------
function convertCustomFences(blocks: PartialBlock[]): PartialBlock[] {
  return blocks.map((block) => {
    if (block.type === 'codeBlock') {
      const language = (block.props as { language?: unknown } | undefined)?.language;
      if (isCustomFenceLanguage(language)) {
        // Block mới KHÔNG mang theo `props.language` cũ: schema của mermaid/chart chỉ
        // có `source` (xem `schema.ts`), prop lạ sẽ bị BlockNote từ chối.
        // Giữ lại `id` để block chuyển đổi đồng nhất shape với phần còn lại của mảng.
        // KHÔNG đệ quy xuống `children`: mermaid/chart khai `content: 'none'` và fence
        // không bao giờ có con trong dữ liệu parse ra.
        return { id: block.id, type: language, props: { source: codeBlockText(block) } };
      }
    }

    // Chỉ đệ quy khi thật sự có con — tránh dựng lại object cho mọi block lá.
    if (!block.children) return block;
    return { ...block, children: convertCustomFences(block.children as PartialBlock[]) };
  });
}

/**
 * Parse markdown thành danh sách block, trong đó fence ```mermaid / ```chart trở
 * thành custom block tương ứng thay vì `codeBlock` thường.
 *
 * WHY chữ ký chỉ nhận `markdown` (không nhận `editor`): đối xứng hoàn toàn với
 * `exportBlocksToMarkdown(blocks)`, nên `import(export(x))` ghép được thẳng mà không
 * cần dàn dựng editor; và không đụng tới editor người dùng đang gõ (không dispatch
 * transaction, không đẩy rác vào undo stack).
 *
 * WHY trả về `PartialBlock[]` chứ không `Block[]`: đây là kiểu mà mọi API "nhận
 * block" của BlockNote dùng (`replaceBlocks`, `insertBlocks`, `initialContent`,
 * và `exportBlocksToMarkdown`), nên kết quả dùng lại được ngay không cần ép kiểu.
 *
 * WHY trả về thẳng mảng chứ không phải `Promise`: trong 0.52
 * `tryParseMarkdownToBlocks` là **đồng bộ** — chữ ký trong
 * node_modules/@blocknote/core/types/src/editor/BlockNoteEditor.d.ts là
 * `tryParseMarkdownToBlocks(markdown: string): Block[]`. Nó KHÔNG async như tài liệu
 * của các bản cũ hơn mô tả.
 *
 * Ghi chú về nhận diện nhãn fence: đã lo ngại BlockNote chuẩn hoá `language` theo
 * danh sách Shiki rồi fallback về `text`, làm mất nhãn `mermaid`/`chart`. Đo thực tế
 * ở 0.52.1 cho thấy KHÔNG: info-string được giữ NGUYÊN VĂN vào `props.language`, kể
 * cả nhãn bịa như ```zzzznotalang. Nhờ vậy hậu xử lý chỉ cần đọc `props.language`,
 * không phải tự viết parser markdown.
 *
 * Lưu ý môi trường: parser cần biến toàn cục `document`, nên hàm này chỉ chạy được
 * trong trình duyệt hoặc jsdom. Ràng buộc nằm ở lúc GỌI, không phải lúc import module.
 *
 * Directive `:::callout` / `:::toggle` / `::::columns` được gấp ở `directiveImport.ts`
 * (tiền xử lý dòng + hậu xử lý block) — xem lý do không dùng hook `parse` ở đầu file đó.
 */
export function importMarkdownToBlocks(markdown: string): PartialBlock[] {
  // CHUẨN HOÁ XUỐNG DÒNG TRƯỚC KHI PARSE — bắt buộc, không phải phòng xa.
  // `markdownToHtml.ts` (@blocknote/core) cắt dòng bằng `markdown.split("\n")` và
  // KHÔNG gỡ `\r` ở bất kỳ đâu (đã đọc cả file: không có xử lý `\r` nào). Lưu ý
  // `detectMarkdown.ts` cùng thư mục CÓ dùng `\r?` trong regex, nhưng đó là heuristic
  // `isMarkdown()`, không nằm trên đường `markdownToBlocks` -> `markdownToHtml` nên
  // không cứu được gì cho ta. Nên với markdown CRLF, mỗi dòng còn sót `\r` ở cuối và mọi
  // nhận diện cú pháp hỏng theo. Đã đo trực tiếp TRƯỚC khi sửa:
  //   "```mermaid\r\ngraph TD;\r\n```\r\n" -> 2 paragraph chứa nguyên văn dấu backtick
  //                                           (MẤT TRẮNG diagram, không ra block mermaid)
  //   "* one\r\n* two\r\n"                 -> 2 paragraph thay vì bulletListItem
  // Đây là dự án Windows-first và đường vào chính của tính năng là dán từ clipboard —
  // vốn trả CRLF. Chuẩn hoá là trách nhiệm của RANH GIỚI DỮ LIỆU (hàm này), không đẩy
  // cho caller: mọi caller đều sẽ phải lặp lại đúng dòng này.
  // `\r\n?` phủ cả CRLF (Windows) lẫn CR đơn lẻ (Mac cũ); cả hai đều có test.
  const normalized = isolateDirectiveLines(markdown.replace(/\r\n?/g, '\n'));

  // Thứ tự: fence tuỳ chỉnh → gấp directive → link @trang. `convertPageLinks` đứng
  // cuối để đi vào cả inline content của callout vừa gấp.
  return convertPageLinks(foldDirectiveBlocks(convertCustomFences(importEditor.tryParseMarkdownToBlocks(normalized))));
}

// ---------------------------------------------------------------------------
// Chiều về của `@trang`: link markdown `[Tên](?page=<id>)` → inline `pageLink`.
//
// Vì sao hậu xử lý trên mảng block thay vì hook `parse` của inline content:
// parser markdown của BlockNote đi markdown → HTML → block, và ở tầng HTML link
// đã là `<a>` chuẩn được tiptap Link nhận trước — không có chỗ chen `parse` cho
// một inline content tuỳ biến bắt `<a>` theo href. Hậu xử lý trên JSON block
// vừa đơn giản vừa test được không cần DOM (đối xứng với `convertCustomFences`).
//
// Chữ hiển thị trong `[...]` BỊ BỎ có chủ đích: node `pageLink` chỉ lưu
// `pageId`, tên trang đọc động qua bridge — giữ chữ là tạo hai nguồn chân lý
// cho cùng một tên.
//
// Duyệt: mảng inline của block thường, `rows[].cells[].content` của bảng (ô bảng
// 0.52.1 là object `{type:'tableCell', content}`), và `children` đệ quy.
// ---------------------------------------------------------------------------
type InlineLa = { type?: unknown; href?: unknown; content?: unknown };

function convertInline(content: unknown): unknown {
  if (!Array.isArray(content)) return content;
  return content.map((piece) => {
    if (piece === null || typeof piece !== 'object') return piece;
    const p = piece as InlineLa;
    if (p.type === 'link' && typeof p.href === 'string') {
      const pageId = pageIdTuHref(p.href);
      if (pageId !== null) return { type: 'pageLink', props: { pageId } };
    }
    return piece;
  });
}

function convertTableContent(content: unknown): unknown {
  if (content === null || typeof content !== 'object') return content;
  const bang = content as { rows?: unknown };
  if (!Array.isArray(bang.rows)) return content;
  return {
    ...bang,
    rows: bang.rows.map((row) => {
      if (row === null || typeof row !== 'object') return row;
      const r = row as { cells?: unknown };
      if (!Array.isArray(r.cells)) return row;
      return {
        ...r,
        cells: r.cells.map((cell) =>
          cell !== null && typeof cell === 'object' && 'content' in (cell as object)
            ? { ...(cell as object), content: convertInline((cell as { content: unknown }).content) }
            : convertInline(cell),
        ),
      };
    }),
  };
}

function convertPageLinks(blocks: PartialBlock[]): PartialBlock[] {
  return blocks.map((block) => {
    const b = block as { content?: unknown; children?: unknown };
    const content = Array.isArray(b.content)
      ? convertInline(b.content)
      : convertTableContent(b.content);
    const children = Array.isArray(b.children)
      ? convertPageLinks(b.children as PartialBlock[])
      : b.children;
    return { ...block, content, children } as PartialBlock;
  });
}
