import { useState } from 'react'
import type { PageMeta } from '../collab/workspace'
import type { CollabDoc } from '../collab/docManager'
import { t } from '../i18n/dich'
import { downloadBlob } from '../utils/downloadBlob'
import { sanitizeFilename } from '../utils/sanitizeFilename'

/**
 * Hai đường xuất trang hiện tại (Markdown, PDF) — hook để menu ⋯
 * (`MenuThemTopbar`) gọi; guard + busy + dynamic-import + lưới catch.
 *
 * Cờ `dangBan` DÙNG CHUNG cho cả hai đường: chống double-click (export là
 * chuỗi async nạp chunk — bấm chồng là tải 2 file), và cũng không cho chạy MD
 * lẫn PDF song song — hai lần nạp chunk nặng cùng lúc không phục vụ ai.
 */
export function useXuatTrang(pageMeta: PageMeta | null, collab: CollabDoc | null, onError?: (message: string) => void) {
  const [busy, setBusy] = useState<'md' | 'pdf' | null>(null)

  /**
   * Lưới cuối tường minh cho MỌI đường xuất (kế thừa lập luận I4 ở Main cũ):
   * không bọc thì một lần nạp chunk thất bại (hash đổi sau deploy, mạng chập)
   * là unhandled rejection — người dùng bấm nút và KHÔNG CÓ GÌ xảy ra.
   */
  async function chay(kind: 'md' | 'pdf', produce: (pageMeta: PageMeta, collab: CollabDoc) => Promise<void>) {
    // Hook gọi vô điều kiện từ Main (luật hooks) — chưa có trang hoặc doc chưa
    // khớp trang thì không có gì để xuất, lặng lẽ bỏ qua.
    if (busy !== null || pageMeta === null || collab === null) return
    setBusy(kind)
    try {
      await produce(pageMeta, collab)
    } catch (error) {
      console.error(`[useXuatTrang] Export ${kind} failed.`, error)
      onError?.(t(kind === 'md' ? 'khung.trang.xuat.loiMarkdown' : 'khung.trang.xuat.loiPdf'))
    } finally {
      setBusy(null)
    }
  }

  function xuatMarkdown() {
    void chay(
      'md',
      async (pageMeta, collab) => {
        // DYNAMIC import CẢ HAI — BẮT BUỘC, cùng lập luận bundle-size đã đo ở
        // Main trước refactor (import tĩnh fragmentToBlocks một mình đã đẩy
        // entry gzip 352743B > trần 280000B): markdownExport.ts và
        // conversion.ts đều dựng editor headless module-scope kéo @blocknote/*.
        const [{ exportBlocksToMarkdown }, { fragmentToBlocks }] = await Promise.all([
          import('../blocknote/markdownExport'),
          import('../collab/conversion'),
        ])
        const blocks = fragmentToBlocks(collab.doc.getXmlFragment('document-store'))
        downloadBlob(`${sanitizeFilename(pageMeta.title)}.md`, exportBlocksToMarkdown(blocks), 'text/markdown')
      },
    )
  }

  function xuatPdf() {
    void chay(
      'pdf',
      async (pageMeta, collab) => {
        // pdfExport.tsx import tĩnh react-pdf (~nửa MB) — chunk riêng, chỉ nạp
        // khi chọn mục này.
        const [{ exportBlocksToPdfBlob }, { fragmentToBlocks }] = await Promise.all([
          import('../blocknote/pdfExport'),
          import('../collab/conversion'),
        ])
        const blocks = fragmentToBlocks(collab.doc.getXmlFragment('document-store'))
        const blob = await exportBlocksToPdfBlob(blocks)
        downloadBlob(`${sanitizeFilename(pageMeta.title)}.pdf`, blob, 'application/pdf')
      },
    )
  }

  return { dangBan: busy !== null, xuatMarkdown, xuatPdf }
}
