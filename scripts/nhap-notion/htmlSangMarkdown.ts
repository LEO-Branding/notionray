// Cổng DUY NHẤT chạm BlockNote trong bộ nhập. Module này kéo cả cây `.tsx` của
// schema nên KHÔNG nạp được bằng `tsx` thuần — CLI dùng bản đã bundle
// (`npm run build:nhap`), còn test thì import thẳng vì vitest có pipeline vite.
import { importHtmlToBlocks } from '../../src/blocknote/htmlImport'
import { exportBlocksToMarkdown } from '../../src/blocknote/markdownExport'

/** HTML của Notion → markdown, đi đúng cặp parser mà app dùng khi người dùng
 *  dán HTML vào editor. Nhờ vậy thứ nhập vào giống hệt thứ app hiển thị. */
export function htmlSangMarkdown(html: string): string {
  return exportBlocksToMarkdown(importHtmlToBlocks(html))
}
