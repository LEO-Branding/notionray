/**
 * Cầu nối một chiều giữa lúc TẠO trang (App/Sidebar) và lúc MOUNT editor cho
 * trang đó (Editor).
 *
 * Vì sao cần: nội dung trang sống trong `Y.XmlFragment('document-store')` của
 * doc `page:<id>`, và không có đường nào biến `PartialBlock[]` thành fragment mà
 * không mount một editor. Nên thay vì ghi trước, ta ghi nhớ ý định rồi để chính
 * editor vừa mount áp template vào.
 *
 * Trong BỘ NHỚ, không localStorage: nếu bền hoá, một tab khác mở đúng trang đó
 * sẽ chèn template lần thứ hai và nhân đôi nội dung.
 *
 * Gắn kèm `pageId` chứ không chỉ giữ mỗi templateId: pending sót lại (người dùng
 * tạo trang rồi bấm sang trang khác trước khi editor kịp mount) sẽ không bao giờ
 * rơi nhầm vào một trang không liên quan.
 *
 * Module thuần, không import gì từ `collab`/`sync` — nó nằm trên đồ thị import
 * của bundle trang công khai. Cùng pattern với `pageLinkBridge.ts`.
 */

let pending: { pageId: string; templateId: string } | null = null

export function setPendingTemplate(pageId: string, templateId: string): void {
  pending = { pageId, templateId }
}

/** Trả về templateId và XOÁ pending, hoặc `null` nếu không có gì chờ cho trang này. */
export function takePendingTemplate(pageId: string): string | null {
  if (pending === null || pending.pageId !== pageId) return null
  const { templateId } = pending
  pending = null
  return templateId
}

export function clearPendingTemplate(): void {
  pending = null
}
