import type { Node as PMNode } from 'prosemirror-model'
import type { Grid } from './formula/types'

export interface CellPos {
  row: number
  col: number
  /** Vị trí đầu NỘI DUNG ô (sau mọi lớp bọc), dùng đặt decoration inline/widget. */
  from: number
  /** Vị trí cuối nội dung ô. */
  to: number
  /**
   * Vị trí NGAY TRƯỚC node ô (`tableCell`/`tableHeader`) mở ra — khác `from`,
   * vốn đã đi qua thêm lớp bọc `tableParagraph`. Dùng cho `Decoration.node`,
   * nơi cần vị trí của chính node chứ không phải nội dung bên trong nó.
   */
  nodeFrom: number
  /** Vị trí NGAY SAU node ô đóng lại (`nodeFrom + cellNode.nodeSize`). */
  nodeTo: number
}

export interface TableSnapshot {
  /** Vị trí node `table` trong doc. */
  pos: number
  grid: Grid
  cells: CellPos[]
}

const CELL_TYPES = new Set(['tableCell', 'tableHeader'])

/**
 * Đọc mọi bảng trong doc thành lưới text kèm vị trí từng ô.
 *
 * Đi bằng `descendants` + `forEach` thay vì `prosemirror-tables`: ta chỉ cần
 * text và vị trí, không cần biết gì về merge hay colspan. Ô merge (colspan > 1)
 * được tính là MỘT ô ở cột nó bắt đầu — công thức trỏ vào bảng có ô merge sẽ
 * lệch cột, và đó là hành vi chấp nhận được của đợt này chứ không phải bug bỏ
 * quên: xử lý colspan đúng đòi dựng lưới ảo, việc của một đợt sau.
 */
export function readTables(doc: PMNode): TableSnapshot[] {
  const tables: TableSnapshot[] = []

  doc.descendants((node, pos) => {
    if (node.type.name !== 'table') return true

    const grid: Grid = []
    const cells: CellPos[] = []

    node.forEach((rowNode, rowOffset, rowIndex) => {
      const rowTexts: string[] = []
      const rowPos = pos + 1 + rowOffset

      rowNode.forEach((cellNode, cellOffset, colIndex) => {
        if (!CELL_TYPES.has(cellNode.type.name)) return
        const cellPos = rowPos + 1 + cellOffset
        rowTexts.push(cellNode.textContent)
        cells.push({
          row: rowIndex,
          col: colIndex,
          // +1 vào trong ô, +1 nữa vào trong tableParagraph bọc nội dung.
          from: cellPos + 2,
          // Đo bằng KÍCH THƯỚC nội dung, KHÔNG bằng `textContent.length`: mọi
          // inline node không mang chữ (`hardBreak` của Shift+Enter,
          // `pageLink`) chiếm 1 vị trí nhưng đóng góp 0 ký tự, nên đếm theo
          // text là `to` NGẮN hơn biên thật đúng bằng số node đó. Hệ quả từng
          // đo được: `apDungLuaChon` thay `[from, to)` không phủ hết ô và để
          // lại đuôi rác dính vào giá trị vừa chọn ("Xong" + "i" = "Xongi").
          to: cellPos + 2 + (cellNode.firstChild?.content.size ?? 0),
          nodeFrom: cellPos,
          nodeTo: cellPos + cellNode.nodeSize,
        })
      })

      grid.push(rowTexts)
    })

    tables.push({ pos, grid, cells })
    // Bảng không lồng bảng — không cần đi sâu hơn.
    return false
  })

  return tables
}
