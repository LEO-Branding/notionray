import { Fragment, Slice } from 'prosemirror-model'
import type { Node as PMNode } from 'prosemirror-model'
import type { EditorState } from 'prosemirror-state'
import { cellKey } from './formula/cellRef'
import { computeGrid, isFormula } from './formula/computeGrid'
import { readTables } from './formulaGrid'

/**
 * Thay ô công thức trong phần được chép bằng KẾT QUẢ của nó.
 *
 * Chỉ áp khi editor ở chế độ CHỈ ĐỌC (trang công khai). Người soạn chép ô công
 * thức là để dán công thức sang chỗ khác — đổi nó thành con số ở đó là phá một
 * thao tác hằng ngày. Khách xem trang thì ngược lại: họ bôi đen bảng báo giá để
 * lấy số tiền, và `=SUM(D2:D5)` vừa vô nghĩa với họ vừa lộ cách tính.
 *
 * Dùng `transformCopied` chứ không phải `clipboardTextSerializer`: cái sau chỉ
 * đổi nhánh `text/plain`, trong khi dán vào Word/Excel/Docs đi qua nhánh
 * `text/html` — tức vẫn ra công thức.
 */
export function thayCongThucBangKetQua(slice: Slice, state: EditorState): Slice {
  // Kết quả tính trên lưới ĐẦY ĐỦ của bảng trong doc, KHÔNG tính lại từ riêng
  // phần được chép: một ô `=SUM(A1:A9)` bị chép rời khỏi bảng của nó sẽ ra 0
  // nếu tính trên phần rời đó.
  //
  // `readTables` nhận `doc` (PMNode) — cùng hàm mà `formulaExtension` dùng để
  // vẽ decoration, nên hai đường luôn nhìn cùng một lưới.
  const bang = readTables(state.doc)
  if (bang.length === 0) return slice

  const ketQuaTheoText = new Map<string, string>()
  for (const snapshot of bang) {
    if (!snapshot.grid.some((row) => row.some((text) => isFormula(text)))) continue
    const results = computeGrid(snapshot.grid)
    for (let row = 0; row < snapshot.grid.length; row += 1) {
      const cells = snapshot.grid[row] ?? []
      for (let col = 0; col < cells.length; col += 1) {
        const text = cells[col]
        if (!isFormula(text)) continue
        const r = results.get(cellKey({ row, col }))
        if (r === undefined) continue
        ketQuaTheoText.set(text, r.kind === 'value' ? r.text : r.code)
      }
    }
  }
  if (ketQuaTheoText.size === 0) return slice

  const thay = (fragment: Fragment): Fragment => {
    const con: PMNode[] = []
    fragment.forEach((node) => {
      if (node.isText && node.text !== undefined) {
        const ketQua = ketQuaTheoText.get(node.text)
        con.push(ketQua === undefined ? node : node.type.schema.text(ketQua, node.marks))
        return
      }
      con.push(node.copy(thay(node.content)))
    })
    return Fragment.fromArray(con)
  }

  return new Slice(thay(slice.content), slice.openStart, slice.openEnd)
}
