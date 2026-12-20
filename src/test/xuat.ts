import { exportEditor, exportBlocksToMarkdown } from '../blocknote/markdownExport'
import { expandDirectiveBlocks } from '../blocknote/directiveExport'
import { resolveFormulasInBlocks } from '../blocknote/formulaResolveBlocks'
import { resolveSummariesInBlocks } from '../blocknote/formSummaryResolveBlocks'
import type { PartialBlock } from '../blocknote/schema'

/** Markdown xuất + external HTML của cùng một mảng block, nối thành một chuỗi: test dùng nó để
 * khẳng định nội dung xuất không đổi theo ngôn ngữ giao diện. Nằm ngoài file test để import
 * không đăng ký lại describe; bánh cóc chuỗi cứng bỏ qua src/test/. */
export async function xuatTatCa(blocks: PartialBlock[]): Promise<string> {
  const markdown = exportBlocksToMarkdown(blocks)
  // Cùng ba bước tiền xử lý như exportBlocksToMarkdown, để HTML thấy công thức và tổng hợp đã giải.
  const html = exportEditor.blocksToHTMLLossy(
    expandDirectiveBlocks(resolveSummariesInBlocks(resolveFormulasInBlocks(blocks))),
  )
  return `${markdown}\n<!--html-->\n${html}`
}
