// src/ai/aiTrigger.ts
//
// Logic thuần cho 2 trong 3 trigger AI (phím tắt + gõ space trên paragraph
// rỗng) — tách khỏi Editor.tsx để test không cần dựng DOM/BlockNote thật.
// Trigger thứ ba (mục "AI" trong slash menu) sống trong slashMenuItems.ts.
export function laPhimAi(e: { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean }): boolean {
  return (e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'j'
}

/** Thẻ mà trình duyệt tự coi là ô nhập — gõ phím vào đây là người dùng đang
 *  soạn thứ khác, không phải ra lệnh cho editor. */
const THE_NHAP = new Set(['INPUT', 'TEXTAREA', 'SELECT'])

/**
 * Ctrl+J có nên BỎ QUA lượt phím này không.
 *
 * Phím tắt gắn trên `window` để bấm được từ bất cứ đâu trong trang — tiện,
 * nhưng nghĩa là nó cũng bắt phím khi người dùng đang gõ tiêu đề trang hoặc
 * đang trong ô Tìm kiếm, và card AI bật lên chắn ngang việc họ đang làm.
 * Trigger "gõ space" đã chặn bằng `domEditor.contains(target)` từ đầu; đây là
 * bản đối ứng cho Ctrl+J.
 *
 * Chỉ chặn đúng trường hợp "đang gõ vào một ô nhập KHÁC editor" — focus ở vùng
 * thường (vừa click chỗ trống) vẫn mở card như trước, giữ nguyên nét toàn cục
 * của thiết kế.
 */
export function boQuaPhimAi(target: EventTarget | null, domEditor: Node | undefined): boolean {
  if (!(target instanceof HTMLElement)) return false
  // Trong editor thì luôn xử lý, kể cả khi chính nó là contenteditable.
  if (domEditor !== undefined && domEditor.contains(target)) return false
  if (THE_NHAP.has(target.tagName)) return true
  // `closest` chứ KHÔNG phải `isContentEditable`: thuộc tính đó chưa được
  // jsdom cài đặt (trả `undefined`, không phải `false`), nên test sẽ xanh rỗng
  // ruột — mọi nhánh đều rơi vào "không bỏ qua". `closest` cũng bắt được thẻ
  // con nằm trong một vùng contenteditable, thứ `isContentEditable` xử lý
  // bằng kế thừa.
  return target.closest('[contenteditable="true"], [contenteditable=""]') !== null
}

export function nenMoAiKhiGoSpace(
  block: { type: string; content?: unknown } | undefined,
): boolean {
  return (
    block !== undefined &&
    block.type === 'paragraph' &&
    Array.isArray(block.content) &&
    block.content.length === 0
  )
}

/**
 * Điều kiện ĐỦ để `moCardAi` thật sự mở card — dùng để quyết định
 * `preventDefault()` TRƯỚC khi gọi `moCardAi`, không phải sau. Gộp cả 3 chỗ
 * (Ctrl+J, space, nội bộ `moCardAi`) về MỘT hàm để không có chỗ nào lỡ
 * preventDefault rồi mới phát hiện guard fail — bug đã xảy ra
 * (nuốt phím cách của người chưa cấu hình AI).
 */
export function coTheMoAi(
  aiDangMo: unknown,
  goiAi: unknown,
  daCoApiKey: (() => boolean) | undefined,
): boolean {
  return aiDangMo === null && goiAi !== undefined && daCoApiKey?.() === true
}

/**
 * Điều kiện hiện nút "AI" trên formatting toolbar. Editor.tsx dùng CHUNG cho
 * app chính lẫn trang công khai (`PublicPage.tsx` truyền `editable={false}`,
 * không tiêm `goiAi`) — bản thân `FormattingToolbar` của BlockNote không tự
 * lọc theo `editable`. Không guard thì khách xem trang công khai bôi đen chữ
 * vẫn thấy nút AI hiện ra dù bấm vào không làm gì (`coTheMoAi` chặn ở tầng
 * logic) — một nút CHẾT trên UI công khai, ngược tinh thần "ẩn thay vì báo
 * lỗi/nút chết".
 */
export function hienNutAiSua(editable: boolean, goiAi: unknown): boolean {
  return editable && goiAi !== undefined
}
