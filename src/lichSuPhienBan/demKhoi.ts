// src/lichSuPhienBan/demKhoi.ts
//
// Đếm khối trong một Y.XmlFragment bằng cách duyệt `Y.XmlElement` THÔ, không
// qua schema BlockNote. Lý do tồn tại: y-prosemirror xoá im lặng mọi phần tử
// mà `schema.node(...)` không dựng được (block type đã bỏ khỏi schema), ngay
// trên fragment, không log — nên số block `fragmentToBlocks` trả về chỉ có
// thể NHỎ HƠN HOẶC BẰNG số khối thật trong bản chụp. Hiệu hai con số là số
// khối bản app hiện tại không đọc được. Không import BlockNote.
import * as Y from 'yjs'

/**
 * Tên node mà BlockNote coi là MỘT block (nhóm `bnBlock` trong pmSchema):
 * container thường, cột và danh sách cột. `blockGroup` là vỏ bọc, node nội
 * dung (paragraph, table…) và hàng/ô bảng không phải block. Danh sách chép
 * tay để file này không kéo BlockNote; `demKhoi.test.ts` khoá nó với schema
 * thật — BlockNote thêm loại mới là test đỏ, không lệch âm thầm.
 */
export const TEN_NODE_KHOI: ReadonlySet<string> = new Set(['blockContainer', 'column', 'columnList'])

export function demKhoiTrongFragment(goc: Y.XmlFragment | Y.XmlElement): number {
  let dem = 0
  for (const con of goc.toArray()) {
    if (!(con instanceof Y.XmlElement)) continue
    if (TEN_NODE_KHOI.has(con.nodeName)) dem += 1
    dem += demKhoiTrongFragment(con)
  }
  return dem
}

/** Số block đệ quy theo `children` — cùng đơn vị với `demKhoiTrongFragment`. */
export function demKhoiDeQuy(blocks: ReadonlyArray<{ children?: ReadonlyArray<unknown> }>): number {
  let dem = 0
  for (const b of blocks) {
    dem += 1 + demKhoiDeQuy((b.children ?? []) as ReadonlyArray<{ children?: ReadonlyArray<unknown> }>)
  }
  return dem
}
