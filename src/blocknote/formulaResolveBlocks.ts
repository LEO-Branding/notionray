import { cellKey } from './formula/cellRef'
import { computeGrid, isFormula } from './formula/computeGrid'
import type { Grid } from './formula/types'

interface StyledTextLike {
  type: string
  text: string
  styles: Record<string, unknown>
}

interface TableContentLike {
  type: 'tableContent'
  rows: { cells: unknown[] }[]
}

/** Ô có thể là mảng inline content, hoặc object `tableCell` bọc mảng đó. */
function cellInline(cell: unknown): unknown[] {
  if (Array.isArray(cell)) return cell
  if (cell !== null && typeof cell === 'object' && 'content' in cell) {
    const inner = (cell as { content: unknown }).content
    return Array.isArray(inner) ? inner : []
  }
  return []
}

/**
 * Text của một mẩu inline content, ĐỆ QUY vào `content` khi có.
 *
 * Một số dán từ web mang theo mẩu `link`, và mẩu đó giữ chữ ở TRONG `content`
 * chứ không có trường `text` ở ngoài (`{type:'link', href, content:[…]}`) —
 * `pageLink` trong schema cũng cùng hình dạng. Chỉ đọc `piece.text` thì ô ấy ra
 * chuỗi rỗng và `SUM` tính nó là 0, trong khi đường màn hình đọc
 * `cellNode.textContent` nên vẫn thấy số: hai đường ra hai con số khác nhau cho
 * cùng một bảng, và con số sai lại đúng là con số đi vào PDF gửi khách.
 */
function pieceText(piece: unknown): string {
  if (piece === null || typeof piece !== 'object') return ''
  if ('text' in piece) return String((piece as { text: unknown }).text)
  if ('content' in piece) {
    const inner = (piece as { content: unknown }).content
    if (Array.isArray(inner)) return inner.map(pieceText).join('')
    if (typeof inner === 'string') return inner
  }
  return ''
}

/** @internal Dùng lại ở `src/agent/matMatMarkdown.ts` — cố ý KHÔNG chép bản thứ
 *  hai: hai đường đọc text ô trôi lệch nhau là đúng thứ docblock của
 *  `resolveFormulasInBlocks` bên dưới cảnh báo (ô `link` giữ chữ trong
 *  `content`, đọc thiếu thì bảng ra hai con số khác nhau). */
export function cellText(cell: unknown): string {
  return cellInline(cell).map(pieceText).join('')
}

function replaceCellText(cell: unknown, text: string): unknown {
  const styled: StyledTextLike = { type: 'text', text, styles: {} }
  if (Array.isArray(cell)) return [styled]
  if (cell !== null && typeof cell === 'object') {
    return { ...(cell as object), content: [styled] }
  }
  return [styled]
}

function isTableContent(content: unknown): content is TableContentLike {
  return (
    content !== null &&
    typeof content === 'object' &&
    (content as { type?: unknown }).type === 'tableContent' &&
    Array.isArray((content as { rows?: unknown }).rows)
  )
}

/**
 * Thay mọi ô công thức bằng kết quả đã định dạng, trả về bản SAO.
 *
 * Dùng chung cho cả ba đường xuất (markdown, HTML, PDF) vì cả ba đọc Block
 * JSON chứ không đi qua decoration — nếu mỗi đường tự xử lý thì ba bản sao
 * logic sẽ trôi lệch nhau, đúng như lý do `build()` của template được dùng
 * chung cho hai lối vào.
 */
export function resolveFormulasInBlocks<T>(blocks: T[]): T[] {
  return blocks.map((block) => {
    const record = block as unknown as { content?: unknown; children?: unknown }

    const children = Array.isArray(record.children)
      ? resolveFormulasInBlocks(record.children as unknown[])
      : record.children

    if (!isTableContent(record.content)) {
      return children === record.children ? block : ({ ...record, children } as unknown as T)
    }

    const content = record.content
    const grid: Grid = content.rows.map((row) => row.cells.map((cell) => cellText(cell)))
    const hasFormula = grid.some((row) => row.some((text) => isFormula(text)))
    if (!hasFormula) {
      return children === record.children ? block : ({ ...record, children } as unknown as T)
    }

    const results = computeGrid(grid)
    const rows = content.rows.map((row, rowIndex) => ({
      ...row,
      cells: row.cells.map((cell, colIndex) => {
        if (!isFormula(grid[rowIndex][colIndex])) return cell
        const result = results.get(cellKey({ row: rowIndex, col: colIndex }))
        if (result === undefined) return cell
        return replaceCellText(cell, result.kind === 'value' ? result.text : result.code)
      }),
    }))

    return { ...record, content: { ...content, rows }, children } as unknown as T
  })
}
