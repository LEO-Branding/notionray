import type { BlockNoteEditorOptions } from '@blocknote/core';

// ---------------------------------------------------------------------------
// VÌ SAO FILE NÀY TỒN TẠI (đọc trước khi sửa/xoá)
//
// Bug thật đã đo: dán nội dung copy từ notion.com vào editor thì code block không
// được tạo (backtick hiện nguyên văn thành text) và danh sách chỉ có ĐÚNG MỤC CUỐI
// là bullet thật, các mục trên đều rơi về paragraph kèm dấu "-".
//
// GỐC RỄ (đã bắt `event.clipboardData` thật, không suy đoán): Notion đặt lên
// clipboard `text/plain` là markdown dùng **CRLF**, ví dụ nguyên văn
//   "# ...\r\n\r\n```powershell\r\n...\r\n```\r\n\r\n- RDP ❌\r\n- noVNC ❌"
// Chuỗi ba mắt xích dẫn tới hỏng:
//   1. `defaultPasteHandler` (@blocknote/core 0.52.1,
//      api/clipboard/fromClipboard/pasteExtension.ts) mặc định
//      `prioritizeMarkdownOverHTML = true`, nên khi `isMarkdown(text/plain)` đúng
//      thì nó gọi `editor.pasteMarkdown(text/plain)` và BỎ QUA hẳn `text/html`.
//      `detectMarkdown.ts` có `\r?` trong regex nên CRLF không cản nó — nhánh
//      markdown vẫn được chọn, tức không thể trông chờ đường HTML tự cứu.
//   2. `markdownToHtml.ts` cắt dòng bằng `markdown.split("\n")` và KHÔNG gỡ `\r`
//      ở bất kỳ đâu, nên mỗi dòng còn `\r` ở đuôi.
//   3. Trong regex JS, `\r` LÀ line terminator: `.` không khớp nó, và `$` (không
//      cờ `m`) chỉ khớp cuối CHUỖI. Nên mọi luật block-level neo bằng `(.*)$` —
//      mở code fence `/^ {0,3}(`{3,}|~{3,})(.*)$/`, list item
//      `/^(\s*)([-*+]|\d+[.)])(\s+)(\[[ xX]\] )?(.*)$/` — đều TRƯỢT. Dòng cuối
//      cùng của clipboard là dòng duy nhất không có `\r`, nên là mục duy nhất
//      được nhận đúng. Đó chính xác là triệu chứng "chỉ đúng từ dòng thứ 2".
//   (Heading vẫn đúng vì luật của nó là `/^(#{1,6})\s/` — không neo `$`.)
//
// Đây KHÔNG phải phát hiện mới của riêng đường paste: `markdownImport.ts` đã gặp
// và vá đúng gốc rễ này cho đường IMPORT FILE (xem comment dài tại
// `importMarkdownToBlocks`). Đường CLIPBOARD không đi qua hàm đó — nó đi thẳng
// vào `defaultPasteHandler` của thư viện — nên vẫn hở. File này bịt nốt lỗ đó.
//
// VÌ SAO BỌC `editor.pasteMarkdown` THAY VÌ TỰ VIẾT LẠI `defaultPasteHandler`:
// `defaultPasteHandler` có 8 nhánh theo thứ tự (đang-ở-trong-code-block →
// vscode-editor-data → Files → blocknote/html → text/markdown →
// markdown-ưu-tiên → text/html → plain-text-as-markdown). Chép lại thứ tự đó vào
// app là nhận nợ đồng bộ với mỗi lần nâng version, và chỉ để sửa đúng một chi
// tiết không liên quan gì tới việc CHỌN nhánh. Bọc `pasteMarkdown` thì:
//   - Mọi quyết định chọn nhánh vẫn hoàn toàn của thư viện.
//   - Phủ đủ CẢ BA nhánh có thể gọi pasteMarkdown (`text/markdown`,
//     markdown-ưu-tiên, `plainTextAsMarkdown`) chứ không chỉ ca Notion.
//   - Nếu upstream tự vá CRLF thì lớp này thành no-op, không phải gỡ gấp.
// `pasteMarkdown` là method trên PROTOTYPE của `BlockNoteEditor`
// (BlockNoteEditor.ts: `public pasteMarkdown`), nên gán đè lên instance chỉ tạo
// own property che tạm, không đụng gì tới các editor khác.
//
// PHẠM VI CỐ Ý HẸP — cả HAI bản vá (`pasteMarkdown` và `pasteHTML`, xem
// `normalizeHeadingLevels` bên dưới) chỉ sống trong đúng một lần dán và
// `finally` luôn trả method gốc về, kể cả khi thư viện ném lỗi. Không nhánh nào
// chạm tới hai method đó là bất đồng bộ: nhánh async duy nhất là `Files` →
// `handleFileInsertion`, mà hàm đó chỉ gọi `insertBlocks`/`updateBlock`/
// `uploadFile`. Nên không có race giữa patch và finally.
// Cũng không có đường tái nhập: `EditorView.pasteHTML` (prosemirror-view) gọi
// thẳng `doPaste()` chứ KHÔNG dispatch sự kiện `paste` giả, nên handler này
// không tự gọi lại chính nó và không có bản vá lồng nhau.
//
// KHÔNG PHỦ đường KÉO-THẢ: `fileDropExtension.ts` chỉ định tuyến `Files`, các
// format khác `return false` để ProseMirror tự parse `text/html` của
// dataTransfer — không đi qua `editor.pasteHTML`. Thả một vùng chọn từ trang
// khác vào editor vì thế KHÔNG được chuẩn hoá cấp heading. Ngoài phạm vi (đây
// là handler DÁN), ghi ra đây để lần sau không ai tưởng là hồi quy.
// ---------------------------------------------------------------------------

/**
 * Đưa mọi kiểu xuống dòng về LF.
 *
 * `\r\n?` phủ cả CRLF (Windows/clipboard) lẫn CR đơn lẻ (Mac cũ) — giống hệt lớp
 * chuẩn hoá ở `markdownImport.ts`, cố ý dùng chung một luật để hai đường vào
 * (dán clipboard và import file) không bao giờ hiểu khác nhau về "một dòng".
 */
export function normalizeNewlines(text: string): string {
  return text.replace(/\r\n?/g, '\n');
}

/** Cấp sâu nhất mà `heading` của BlockNote nhận (`levels` mặc định là 1..6). */
const MAX_HEADING_LEVEL = 6;

/** Cấp neo mặc định. h1 để dành cho TIÊU ĐỀ TRANG (render ngoài editor), nên
 *  tiêu đề cao nhất của nội dung dán bắt đầu từ h2. */
const ANCHOR_LEVEL = 2;

/**
 * Dịch cấp heading của HTML dán vào về một dải liền mạch neo từ h2.
 *
 * VÌ SAO CẦN: nguồn ngoài đặt cấp theo bố cục TRANG CỦA HỌ, không theo trang
 * của ta. Trang web thường mở đầu bằng h1 của chính nó, còn ở đây h1 đã thuộc
 * về tiêu đề trang — dán vào là có hai h1 ngang hàng nhau. Nguồn cũng hay nhảy
 * cóc cấp (h1 rồi h4, vì cấp được chọn theo cỡ chữ mong muốn chứ không theo cấu
 * trúc), làm mục lục và ngữ nghĩa tài liệu lệch theo.
 *
 * LUẬT: lấy các cấp CÓ MẶT, sắp tăng dần, rồi ánh xạ sang 2, 3, 4… theo thứ
 * hạng. Thứ bậc tương đối giữ nguyên tuyệt đối (cấp nông hơn ở nguồn vẫn nông
 * hơn ở đích), chỉ khoảng trống bị nén và cả dải bị đẩy xuống một mốc chung.
 *   h1,h2,h3 -> h2,h3,h4      h1,h4 -> h2,h3      h2,h3 -> giữ nguyên
 *
 * NGOẠI LỆ 6 CẤP: nguồn dùng đủ h1..h6 thì neo về h2 sẽ cần tới "h7". Khi đó
 * neo về h1 và giữ nguyên mọi cấp — thà để một h1 lọt vào còn hơn gộp h5 với h6
 * làm một, vì gộp là MẤT hẳn một tầng thứ bậc không khôi phục được.
 *
 * LUẬT NÀY VỪA HẠ VỪA NÂNG, và tính theo TỪNG CÚ DÁN chứ không theo tài liệu:
 * dán một mảnh mà cấp nông nhất là h3 thì h3 thành h2. Hệ quả là hai cú dán
 * khác nhau vào cùng một trang có thể đặt hai mục không liên quan lên cùng cấp.
 * Đây là hệ quả CHẤP NHẬN của việc chuẩn hoá tại ranh giới vào (chỗ duy nhất
 * biết "đâu là một khối nội dung ngoài"), không phải thiếu sót — đừng "sửa"
 * thành chỉ-hạ-không-nâng mà không đo lại, vì thế là bỏ mất chính ca h1-đụng-độ
 * tiêu đề trang.
 *
 * GIỚI HẠN PHẠM VI CÓ CHỦ ĐÍCH: chỉ chạy trên đường HTML. Đường markdown
 * (`pasteMarkdown`) đi thẳng vào `ExportManager.pasteHTML` qua `this`, KHÔNG
 * qua `editor.pasteHTML`, nên bản vá dưới đây không với tới — và cũng không nên
 * với tới bằng cách sửa chuỗi markdown: luật `#` phải phân biệt được fence
 * ```…``` mới không phá code, tức là viết lại một mẩu parser. Nguồn giàu cấu
 * trúc (trình duyệt, trình soạn thảo) luôn kèm `text/html` nên đi đường này.
 *
 * Trả về NGUYÊN VĂN chuỗi vào khi không có heading nào hoặc khi ánh xạ là phép
 * đồng nhất — serialize lại DOM luôn có thể đổi hình dạng HTML (thứ tự thuộc
 * tính, thẻ tự đóng) mà không đem lại gì.
 */
export function normalizeHeadingLevels(html: string): string {
  // Không có thẻ heading nào thì khỏi parse — hàm này chạy trên MỌI cú dán
  // không-raw, mà phần lớn cú dán không có heading. False positive (chuỗi
  // "<h1" nằm trong text) chỉ tốn một lần parse rồi rơi vào nhánh trả nguyên
  // văn bên dưới, nên regex CỐ Ý nới: không có cách viết thẻ heading nào lọt.
  if (!/<h[1-6][\s/>]/i.test(html)) return html;

  // Parse trong ĐÚNG ngữ cảnh mà BlockNote dùng (`nestedLists.ts`:
  // `document.implementation.createHTMLDocument()` rồi gán `innerHTML` vào một
  // `<div>`), KHÔNG phải `DOMParser.parseFromString`. Khác biệt không hề nhỏ:
  // parse-toàn-tài-liệu đẩy mọi thứ trước nội dung ra ngoài `<body>` (`<meta>`,
  // `<style>`, và CẢ COMMENT đứng đầu chuỗi), nên `doc.body.innerHTML` nuốt mất
  // chúng. Comment đầu chuỗi là thứ chết người: `isNotionHTML()` nhận diện
  // Notion bằng `<!-- notionvc: ... -->` để KHÔNG gộp whitespace (Notion dùng
  // `\n` trong text node làm hard break) — mất comment là mất sạch hard break
  // của cú dán, im lặng. Dùng chung một ngữ cảnh parse với thư viện thì hàm này
  // không thể "hiểu HTML khác" với nó; đó là cách xoá cả một lớp lỗi thay vì
  // canh từng ca.
  // Document rời (không browsing context) nên vẫn trơ y như `DOMParser`:
  // không chạy script, không tải resource.
  const container = document.implementation.createHTMLDocument().createElement('div');
  container.innerHTML = html;

  const headings = Array.from(container.querySelectorAll('h1,h2,h3,h4,h5,h6'));
  if (headings.length === 0) return html;

  const levelOf = (element: Element) => Number(element.tagName[1]);
  const levels = [...new Set(headings.map(levelOf))].sort((a, b) => a - b);

  const anchor = levels.length + ANCHOR_LEVEL - 1 <= MAX_HEADING_LEVEL ? ANCHOR_LEVEL : 1;
  const mapping = new Map(levels.map((level, rank) => [level, anchor + rank]));
  if (levels.every((level) => mapping.get(level) === level)) return html;

  for (const heading of headings) {
    // Đổi TÊN THẺ thì phải dựng element mới (tagName chỉ đọc), rồi bê nguyên
    // thuộc tính và nội dung sang — nguồn gắn khá nhiều thuộc tính lên heading
    // (id neo, data-*) và BlockNote đọc một số trong đó.
    const replacement = container.ownerDocument.createElement(
      `h${mapping.get(levelOf(heading))}`,
    );
    for (const attribute of Array.from(heading.attributes)) {
      replacement.setAttribute(attribute.name, attribute.value);
    }
    // CHUYỂN node, không `innerHTML = innerHTML`. Heading LỒNG trong heading
    // khác (`<h1>A<div><h5>B</h5></div></h1>` — parser không tự đóng `<h1>` khi
    // current node là `<div>`) đã bị đưa vào `headings` từ trước và chiếm một
    // thứ hạng trong `levels`. Gán `innerHTML` dựng lại cây con thành node MỚI,
    // khiến node `<h5>` trong danh sách thành mồ côi — `replaceWith` trên node
    // không parent là no-op theo spec, nên nó âm thầm KHÔNG được áp ánh xạ.
    // Chuyển node giữ nguyên danh tính, và tiện thể bỏ hẳn một vòng
    // serialize + reparse nội dung người dùng.
    replacement.append(...heading.childNodes);
    heading.replaceWith(replacement);
  }

  return container.innerHTML;
}

type PasteHandler = NonNullable<
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  BlockNoteEditorOptions<any, any, any>['pasteHandler']
>;

/**
 * Paste handler của app. Làm ĐÚNG BA việc, không hơn:
 *
 * 1. `prioritizeMarkdownOverHTML: false` — tắt ưu tiên `text/plain` để nguồn nào
 *    có `text/html` thì dùng HTML.
 * 2. Chuẩn hoá xuống dòng cho MỌI markdown mà thư viện vẫn quyết định parse.
 * 3. Dịch cấp heading của HTML NGOÀI về dải liền mạch neo từ h2 (xem
 *    `normalizeHeadingLevels`).
 *
 * VÌ SAO TẮT ƯU TIÊN MARKDOWN: `text/plain` của Notion là markdown LOSSY — nó
 * không diễn đạt nổi những thứ mà `text/html` cùng lần copy vẫn giữ nguyên (màu
 * chữ/nền, ảnh, bảng có định dạng, cấu trúc lồng nhau). Trong khi đó nhánh HTML
 * của BlockNote còn có xử lý riêng cho Notion (`isNotionHTML()` trong
 * `normalizeWhitespace.ts` nhận diện comment `<!-- notionvc: ... -->` để KHÔNG
 * gộp whitespace, vì Notion dùng `\n` trong text node làm hard-break). Đường HTML
 * vì thế trung thực hơn hẳn với nguồn giàu cấu trúc.
 *
 * CÁI GIÁ, nói thẳng: khi copy markdown THÔ từ một trang web (GitHub raw, khung
 * chat...), clipboard vẫn kèm `text/html` do trình duyệt tự sinh cho vùng chọn,
 * nên nội dung sẽ vào đúng như đang thấy trên trang thay vì được parse lại thành
 * block. Đây là đánh đổi CÓ CHỦ ĐÍCH do người dùng chốt, không phải sơ suất.
 *
 * VÌ SAO VẪN PHẢI GIỮ CHUẨN HOÁ CRLF dù đã ưu tiên HTML: `plainTextAsMarkdown`
 * vẫn mặc định `true`, nên clipboard CHỈ có `text/plain` (dán từ Notepad, VS
 * Code, terminal — nguồn Windows nào cũng CRLF) vẫn đi vào `pasteMarkdown`. Bỏ
 * lớp chuẩn hoá là bug quay lại nguyên vẹn ở đúng những nguồn đó.
 */
export const pasteHandler: PasteHandler = ({ editor, event, defaultPasteHandler }) => {
  const original = editor.pasteMarkdown;
  editor.pasteMarkdown = (markdown: string) =>
    original.call(editor, normalizeNewlines(markdown));

  // Cùng kỹ thuật (và cùng lý do) như bản vá `pasteMarkdown` ở trên: bọc method
  // trên instance trong đúng một lần dán, để thư viện giữ trọn quyền chọn nhánh.
  //
  // `raw` là RANH GIỚI NGOÀI/TRONG, không phải cờ tối ưu: `defaultPasteHandler`
  // chỉ truyền `raw = true` cho nhánh `blocknote/html` — tức HTML do CHÍNH app
  // này sinh ra lúc copy (`editor.pasteHTML(data, true)` trong
  // `pasteExtension.ts`). Chuẩn hoá nhánh đó là hạ cấp heading thêm một bậc sau
  // MỖI lần copy-paste nội bộ, dồn dần tới h6 — lỗi tích luỹ, im lặng, và người
  // dùng sẽ không bao giờ nối được nó với thao tác dán.
  const originalPasteHTML = editor.pasteHTML;
  editor.pasteHTML = (html: string, raw = false) =>
    originalPasteHTML.call(editor, raw ? html : normalizeHeadingLevels(html), raw);

  const docBefore = editor.prosemirrorView?.state.doc;

  try {
    const handled = defaultPasteHandler({ prioritizeMarkdownOverHTML: false });

    // LƯỚI AN TOÀN cho ca "đã xử lý" mà thật ra KHÔNG DÁN GÌ.
    // `ExportManager.pasteHTML` kết thúc bằng `n && view?.pasteHTML(n)`: HTML
    // parse ra rỗng thì bỏ qua lặng lẽ — không lỗi, không fallback — trong khi
    // `handleDOMEvents.paste` đã `preventDefault()` từ đầu nên trình duyệt cũng
    // không dán hộ. Người dùng bấm Ctrl+V và KHÔNG CÓ GÌ XUẤT HIỆN.
    // Việc tắt `prioritizeMarkdownOverHTML` ở trên đưa phần lớn cú dán vào đúng
    // nhánh đó, nên lớp này là chỗ duy nhất bịt được.
    //
    // Điều kiện cố ý HẸP, chỉ khớp đúng ca hỏng:
    //  - `handled === true`: thư viện đã TUYÊN BỐ xử lý. Trả `false`/`undefined`
    //    nghĩa là nhường handler khác — xen vào đó là cướp việc của họ.
    //  - Doc cùng THAM CHIẾU: doc của ProseMirror immutable, mỗi transaction
    //    sinh doc mới, nên đây là định nghĩa chính xác của "không có gì xảy ra".
    //    Mọi nhánh markdown/HTML của `defaultPasteHandler` đều ĐỒNG BỘ (chỉ
    //    nhánh `Files` async, mà nhánh đó không đi qua đây), nên phép so này đọc
    //    được kết quả cuối cùng chứ không phải trạng thái nửa chừng.
    if (handled === true && docBefore !== undefined) {
      const plainText = event.clipboardData?.getData('text/plain') ?? '';
      if (plainText !== '' && editor.prosemirrorView?.state.doc === docBefore) {
        // Text thô, KHÔNG parse markdown: tới được đây nghĩa là các đường parse
        // đã thử và không ra gì. Giữ được chữ vẫn hơn mất trắng.
        editor.pasteText(plainText);
      }
    }

    return handled;
  } finally {
    // Xoá own property vừa gán để `editor.pasteMarkdown` trỏ lại thẳng method
    // trên prototype — sạch hơn gán `= original` (vốn để lại own property thừa
    // và sẽ chồng thêm một tầng nếu handler lồng nhau trong tương lai).
    delete (editor as { pasteMarkdown?: unknown }).pasteMarkdown;
    delete (editor as { pasteHTML?: unknown }).pasteHTML;
  }
};
