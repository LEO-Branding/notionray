/**
 * Ghi văn bản vào clipboard hệ thống.
 *
 * `navigator.clipboard` KHÔNG tồn tại ngoài secure context (http:// trên máy
 * khác localhost). Ném lỗi rõ ràng thay vì để `undefined.writeText` nổ với
 * thông điệp vô nghĩa — nút gọi hàm này sẽ hiện trạng thái lỗi, không im lặng.
 *
 * Sống ở `utils/` vì có BA nơi cần: thanh công cụ code block, khối tổng hợp
 * form, và bảng theo dõi tiến độ. Trước đây nó là hàm private trong
 * `blocknote/codeBlockToolbar.ts`.
 */
export async function writeClipboardText(text: string): Promise<void> {
  const { clipboard } = navigator
  if (typeof clipboard?.writeText !== 'function') {
    throw new Error('The browser does not allow clipboard access on this page.')
  }
  await clipboard.writeText(text)
}
