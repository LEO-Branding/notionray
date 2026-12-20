// DỮ LIỆU THẬT, KHÔNG PHẢI BẢN DỰNG LẠI.
//
// Hai hằng dưới đây là nội dung nguyên văn của `event.clipboardData` bắt được khi
// copy một đoạn từ notion.com (heading → code block PowerShell → paragraph → 2
// bullet). Chúng là bằng chứng gốc của bug "dán từ Notion mất code block và mất
// list item", nên:
//   - GIỮ NGUYÊN `\r\n`. Notion dùng CRLF; đổi sang `\n` là làm test tự đúng và
//     xoá sạch giá trị của nó.
//   - Đặt ở fixture dùng chung thay vì chép vào từng test: hai bản sao lệch nhau
//     là cách nhanh nhất để một trong hai test âm thầm hết bảo vệ điều nó tưởng
//     đang bảo vệ.
//
// Clipboard thật còn có `text/_notion-multi-text-production` và
// `text/_notion-page-source-production` (định dạng riêng của Notion). CỐ Ý KHÔNG
// chép vào đây: chúng nặng vài KB và không nằm trong `acceptedMIMETypes` của
// BlockNote nên không ảnh hưởng đường đi nào.

export const NOTION_CLIPBOARD_TEXT =
  '# 🚨 I. TRIỆU CHỨNG\r\n' +
  '\r\n' +
  '```powershell\r\n' +
  'The referenced account is currently locked out\r\n' +
  '```\r\n' +
  '\r\n' +
  '👉 Không login được:\r\n' +
  '\r\n' +
  '- RDP ❌\r\n' +
  '- noVNC ❌';

// Lưu ý cho người đọc sau: HTML này HOÀN TOÀN SẠCH — `<pre><code
// class="language-powershell">` và `<ul><li>` đúng chuẩn. Nó vẫn ra kết quả sai
// vì `defaultPasteHandler` mặc định ưu tiên `text/plain` khi chuỗi đó trông giống
// markdown, nên nhánh HTML KHÔNG hề được chạy. Giữ HTML trong fixture chính là để
// ghim điều đó: test dán vẫn phải qua nhánh markdown dù có HTML tốt hơn nằm sẵn.
export const NOTION_CLIPBOARD_HTML =
  '<html>\r\n<body>\r\n<!--StartFragment--><h1>🚨 I. TRIỆU CHỨNG</h1>\r\n' +
  '<pre><code class="language-powershell">The referenced account is currently locked out\r\n' +
  '</code></pre>\r\n<p>👉 Không login được:</p>\r\n<ul>\r\n<li>RDP ❌</li>\r\n' +
  '<li>noVNC ❌</li>\r\n</ul>\r\n' +
  '<!-- notionvc: 93f92e3e-4d79-4d12-8c07-21e53224e258 --><!--EndFragment-->\r\n</body>\r\n</html>';

/**
 * Dựng một sự kiện `paste` mang đúng clipboard của Notion.
 *
 * jsdom KHÔNG cài đặt `ClipboardEvent.clipboardData` (constructor bỏ qua
 * `clipboardData` trong init), nên phải gắn tay bằng `defineProperty`. Object gắn
 * vào chỉ cần đúng bề mặt mà `defaultPasteHandler` chạm tới: `types` và
 * `getData`.
 *
 * `plainText` cho phép ĐẦU ĐỘC riêng nhánh `text/plain` mà giữ nguyên `text/html`
 * — cách duy nhất chứng minh được nhánh nào thực sự chạy. Nếu kết quả vẫn đúng
 * khi `text/plain` là rác thì chắc chắn HTML đã được dùng; không có cờ hay log
 * nào của thư viện lộ ra điều đó.
 *
 * `html` đầu độc theo chiều ngược lại, phục vụ ca hỏng của `ExportManager`:
 * HTML hợp lệ về cú pháp nhưng parse ra RỖNG khiến thư viện báo "đã xử lý" mà
 * không dán gì. Xem lưới an toàn trong `blocknote/pasteHandler.ts`.
 */
export function createNotionPasteEvent(
  {
    plainText = NOTION_CLIPBOARD_TEXT,
    html = NOTION_CLIPBOARD_HTML,
  }: { plainText?: string; html?: string } = {},
): ClipboardEvent {
  const event = new Event('paste', { bubbles: true, cancelable: true }) as ClipboardEvent;
  Object.defineProperty(event, 'clipboardData', {
    value: {
      types: ['text/plain', 'text/html'],
      getData: (type: string) => (type === 'text/html' ? html : plainText),
    },
  });
  return event;
}
