// ---------------------------------------------------------------------------
// Cầu một chiều schema → App cho đúng MỘT tình huống: bộ tô màu cú pháp không
// dựng được.
//
// VÌ SAO CẦN CẦU RIÊNG THAY VÌ MỘT PROP: `codeBlockOptions.createHighlighter`
// (schema.ts) là hằng cấp module, không nhìn thấy props/context React. Đây đúng
// pattern module singleton mà `pageLinkBridge.ts` đã dùng cho cùng loại vấn đề.
//
// VÌ SAO LỖI NÀY ĐÁNG BÁO RA MẶT NGƯỜI DÙNG — nó KHÔNG TỰ KHỎI:
// `lazyShikiPlugin` (@blocknote/core, blocks/Code/shiki.ts) cache promise vào
// `globalThis[Symbol.for('blocknote.shikiHighlighterPromise')]` bằng
// `t[On] = t[On] || e.createHighlighter()`. Một promise ĐÃ REJECT vẫn truthy,
// nên nó được giữ lại vĩnh viễn — không có lần thử lại nào, kể cả unmount rồi
// mount lại editor hay chuyển trang trong SPA. Còn `prosemirror-highlight` bắt
// lỗi rồi chỉ `console.error` và KHÔNG gọi `refresh()`, tức không có đường nào
// khác để tin này tới được người dùng.
//
// Kịch bản thật: deploy đổi hash chunk trong lúc tab đang mở (hoặc mạng chập
// chờn) → `import('./codeBlockHighlighter')` reject → từ giây đó tới hết phiên,
// mọi code block đúng nền, đúng font, nhưng KHÔNG BAO GIỜ CÓ MÀU. Không báo thì
// người dùng chỉ nghĩ "chắc tính năng nó thế".
//
// KHÔNG CẦN CHỐNG GỌI TRÙNG: chính cơ chế cache ở trên bảo đảm
// `createHighlighter` chạy TỐI ĐA MỘT LẦN cho cả ứng dụng, nên hàm này cũng chỉ
// được gọi tối đa một lần. Thêm cờ `reported` là trạng thái thừa.
// ---------------------------------------------------------------------------

import { t } from '../i18n/dich'

type HighlighterErrorHandler = (message: string) => void

let handler: HighlighterErrorHandler | null = null

/** Truyền `null` để gỡ (Editor gọi lúc unmount). */
export function setHighlighterErrorHandler(fn: HighlighterErrorHandler | null): void {
  handler = fn
}

export function reportHighlighterFailure(error: unknown): void {
  // Nguyên nhân gốc luôn ra console cho người sửa lỗi, kể cả khi không ai đăng
  // ký handler — editor headless (markdownImport/markdownExport/PDF) dùng chung
  // `schema.ts` nhưng không có toast nào để gắn vào.
  console.error('[code block] failed to build the syntax highlighter', error)
  handler?.(t('editor.codeBlock.loiToMau'))
}
