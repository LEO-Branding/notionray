// src/ai/matMatVungChon.ts
//
// Dịch khoá mất-mát (matMatMarkdown.ts) sang tên tiếng Việt để card AI từ chối
// "sửa vùng chọn" nêu được đích danh thứ sẽ hỏng.
// Import từ src/agent/ là CHỦ ĐÍCH: cùng một danh sách với gate 409 phía server,
// hai nơi không được lệch nhau. Chỉ import hàm thuần — KHÔNG kéo chuyenDoiHeadless.
//
// NGOẠI LỆ có chủ đích — `CHUA_QUA_DIRECTIVE`: API agent đi qua
// `markdownExport.ts`/`markdownImport.ts` nên callout/gập/cột sống sót nhờ directive
// `:::`; nhưng đường AI ở đây gọi THẲNG `editor.blocksToMarkdownLossy`
// (`nguCanh.ts`) và `editor.tryParseMarkdownToBlocks` (`apDungKetQua.ts`), không
// qua hai file đó, nên với AI BỐN loại này VẪN mất kiểu. Gỡ ngoại lệ này khi đường
// AI chuyển sang pipeline directive (kèm câu prompt giữ nguyên dòng `:::`).
//
// `toggleListItem` phải có mặt: đã đo `blocksToMarkdownLossy([toggleListItem])` ra
// `"* Nhãn\n\n  x\n"`, nhập lại là `bulletListItem`. Nó KHÔNG nằm trong
// `LOAI_MAT_MAT` của `matMatMarkdown.ts` (đúng, vì đường API giữ được nó), nên đây
// là chỗ DUY NHẤT nêu được nó ra cho card AI.
import { KHOA_BANG_CONG_THUC, timLoaiMatMat } from '../agent/matMatMarkdown'
import { t } from '../i18n/dich'

const CHUA_QUA_DIRECTIVE = new Set(['callout', 'toggleListItem', 'columnList', 'column'])

// Map sang khoá, không phải chữ: tra lúc gọi để theo ngôn ngữ UI hiện tại.
const KHOA_TEN = {
  [KHOA_BANG_CONG_THUC]: 'editor.ai.matMat.congThucBang',
  callout: 'editor.ai.matMat.callout',
  toggleListItem: 'editor.ai.matMat.toggleListItem',
  docHero: 'editor.ai.matMat.docHero',
  docTag: 'editor.ai.matMat.docTag',
  formQuestion: 'editor.ai.matMat.formQuestion',
  formSummary: 'editor.ai.matMat.formSummary',
  quoteTable: 'editor.ai.matMat.quoteTable',
  progressTable: 'editor.ai.matMat.progressTable',
  columnList: 'editor.ai.matMat.bocucCot',
  column: 'editor.ai.matMat.bocucCot',
} as const

function tenHienThi(k: string): string {
  return k in KHOA_TEN ? t(KHOA_TEN[k as keyof typeof KHOA_TEN]) : k
}

function quetChuaQuaDirective(blocks: unknown[], thay: Set<string>): void {
  for (const block of blocks) {
    if (block === null || typeof block !== 'object') continue
    const r = block as { type?: unknown; children?: unknown }
    if (typeof r.type === 'string' && CHUA_QUA_DIRECTIVE.has(r.type)) thay.add(r.type)
    if (Array.isArray(r.children)) quetChuaQuaDirective(r.children, thay)
  }
}

export function tenMatMat(blocks: unknown[]): string[] {
  const khoa = new Set(timLoaiMatMat(blocks))
  quetChuaQuaDirective(blocks, khoa)
  return [...new Set([...khoa].map(tenHienThi))].sort()
}
