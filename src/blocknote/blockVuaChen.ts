/**
 * Cầu nối một chiều giữa lúc CHÈN một block từ slash menu và lúc component của
 * block đó MOUNT.
 *
 * Vì sao cần: block `content: 'none'` (`docHero`, `docTag`) không có vùng văn
 * bản nào cho ProseMirror đặt con trỏ vào, nên `setTextCursorPosition` không
 * giúp được gì — thứ cần nhận focus là một `<input>` thật của React nằm bên
 * trong. Mà lúc slash menu chạy `onItemClick` thì component ấy chưa mount, nên
 * không có gì để focus.
 *
 * Đo được trên production khi chưa có cầu nối này: chèn `docTag` rồi
 * gõ ngay thì chữ MẤT HẲN — không block nào chứa chuỗi vừa gõ; với `callout`
 * thì chữ rơi xuống đoạn văn bên dưới.
 *
 * Trong BỘ NHỚ và tiêu thụ ĐÚNG MỘT LẦN, đúng khuôn `templatePending.ts`: một
 * cờ sót lại (người dùng chèn block rồi bấm sang trang khác trước khi editor
 * kịp mount) không được phép cướp focus của một block khác về sau.
 *
 * Module thuần, không import gì từ `collab`/`sync` — nó nằm trên đồ thị import
 * của bundle trang công khai.
 */

let choFocus: string | null = null

export function danhDauBlockVuaChen(blockId: string): void {
  choFocus = blockId
}

/** `true` đúng một lần, cho đúng block vừa được chèn. */
export function laBlockVuaChen(blockId: string): boolean {
  if (choFocus !== blockId) return false
  choFocus = null
  return true
}

export function xoaBlockVuaChen(): void {
  choFocus = null
}
