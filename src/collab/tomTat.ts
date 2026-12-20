// src/collab/tomTat.ts
//
// `tomTat` — dòng tóm tắt một câu của trang, dùng làm "index" cho agent.
// Để RIÊNG khỏi baiBlog.ts vì không thuộc luồng blog, và giữ
// 0 IMPORT như baiBlog.ts: persistence/storage.ts value-import file này, mà
// storage.ts nằm trên đồ thị entry (gate trong storage.test.ts canh cả hai).

/** Trần ký tự (`String.length`, không phải byte). Server mirror cùng số trong
 *  `server/src/agentApi.ts`; agentApi.test.ts đối chiếu hai bên. */
export const TRAN_TOM_TAT = 200

/**
 * Chuẩn hoá KHOAN DUNG cho cả đường đọc Y.Map (`listPages`) lẫn đường nhập file
 * (`migratePage`/`importIntoWorkspace`). Khác `chuanHoaGhiChuPhatHanh` (chỉ
 * `slice`): ở đây trim + gộp mọi run khoảng trắng và xuống dòng thành MỘT dấu
 * cách, vì `tomTat` là một dòng chỉ mục — xuống dòng lọt vào là bảng
 * `GET /pages` gãy hàng. Gộp TRƯỚC rồi mới cắt về trần để dấu cách thừa không
 * ăn mất chỗ của chữ. Rỗng sau chuẩn hoá → `undefined` để "chưa có tóm tắt"
 * chỉ có một hình dạng. Markdown bên trong giữ nguyên chữ.
 */
export function chuanHoaTomTat(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined
  const gon = v.replace(/\s+/g, ' ').trim()
  if (gon.length === 0) return undefined
  return gon.slice(0, TRAN_TOM_TAT)
}
