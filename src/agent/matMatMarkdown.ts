// src/agent/matMatMarkdown.ts
//
// Phát hiện thứ KHÔNG sống sót một vòng "đọc trang ra markdown rồi ghi markdown
// đó trở lại" — nền cho cảnh báo `matMat` của `GET /api/agent/pages/:id` và cho
// gate 409 của `PUT /api/agent/pages/:id/content` (xem server/src/agentApi.ts).
//
// Vì sao cần: markdown vốn lossy, nhưng mất mát ở đây KHÔNG có triệu chứng nào.
// `exportBlocksToMarkdown` giải công thức trước khi serialize (đúng cho PDF và
// trang tĩnh `/p/`), nên một agent đọc rồi ghi lại NGUYÊN VĂN thứ nó vừa đọc sẽ
// thay `=SUM(B2:B3)` bằng chữ `350` chết, `callout` thành `quote`, `docHero`
// biến mất — mà markdown hai đầu giống hệt nhau từng byte và route trả 200.
import { isFormula } from '../blocknote/formula/computeGrid'
import { cellText } from '../blocknote/formulaResolveBlocks'

/**
 * Loại block mất kiểu (hoặc mất trắng) khi đi qua markdown.
 *
 * KHÔNG có `mermaid`/`chart`: hai loại đó xuất ra code fence tuỳ chỉnh và nhập
 * lại đúng loại. KHÔNG có `callout`/`toggleListItem`/`columnList`/`column`: chúng đi qua directive `:::` (`src/blocknote/directive*.ts`)
 * và nhập lại đúng loại — cả hai nhóm có test round-trip khoá
 * (`chuyenDoiHeadless.test.ts`).
 *
 * Thêm block type mới vào `src/blocknote/schema.ts` thì cân nhắc thêm vào đây:
 * mọi block `content: 'none'` (props không biểu diễn được bằng chữ) đều thuộc
 * nhóm này.
 */
const LOAI_MAT_MAT = new Set([
  'docHero', 'docTag',
  'formQuestion', 'formSummary',
  'quoteTable', 'progressTable',
])

/** Khoá báo cáo cho bảng có ô công thức — không phải một block type thật. */
export const KHOA_BANG_CONG_THUC = 'table:congThuc'

function laMang(x: unknown): x is unknown[] {
  return Array.isArray(x)
}

/** Bảng có ít nhất một ô công thức? Đọc text ô bằng đúng hàm mà đường tính thật dùng. */
function coOCongThuc(content: unknown): boolean {
  if (content === null || typeof content !== 'object') return false
  const rows = (content as { rows?: unknown }).rows
  if (!laMang(rows)) return false
  return rows.some((row) => {
    const cells = (row as { cells?: unknown } | null)?.cells
    return laMang(cells) && cells.some((cell) => isFormula(cellText(cell)))
  })
}

function quet(blocks: unknown[], thay: Set<string>): void {
  for (const block of blocks) {
    if (block === null || typeof block !== 'object') continue
    const record = block as { type?: unknown; content?: unknown; children?: unknown }
    if (typeof record.type === 'string' && LOAI_MAT_MAT.has(record.type)) thay.add(record.type)
    if (coOCongThuc(record.content)) thay.add(KHOA_BANG_CONG_THUC)
    if (laMang(record.children)) quet(record.children, thay)
  }
}

/**
 * Danh sách khoá mô tả thứ sẽ mất nếu ghi lại trang này từ markdown của chính
 * nó. Rỗng = vòng đọc-ghi an toàn.
 *
 * Sắp xếp để kết quả ổn định (agent so sánh được giữa hai lượt gọi) và không
 * trùng. Block dị dạng được bỏ qua thay vì ném: đầu vào đến từ doc thật của
 * người dùng, có thể chứa block của bản app mới hơn server.
 */
export function timLoaiMatMat(blocks: unknown[]): string[] {
  const thay = new Set<string>()
  quet(blocks, thay)
  return [...thay].sort()
}
