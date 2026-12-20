import type * as Y from 'yjs'
import { CURRENT_VERSION, normalizeImportedBlocks } from '../persistence/storage'
import { createId } from './id'

/**
 * jsdom KHÔNG implement `Blob.text()`/`arrayBuffer()` (cùng sự thật đã ghi chú ở
 * `ErrorBoundary.test.tsx`), nên `file.text()` ném trong test dù chạy đúng trên
 * trình duyệt thật. Đọc qua `FileReader` để chạy được ở CẢ HAI môi trường.
 * (Chuyển từ DataSection.tsx sang đây khi tách helper import chung.)
 */
export function readFileAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error)
    reader.readAsText(file)
  })
}

export interface ImportFileOptions {
  file: File
  workspaceDoc: Y.Doc
  /**
   * Hàm parse "text → mảng block" (importMarkdownToBlocks | importHtmlToBlocks).
   * Là THAM SỐ chứ không phải cờ 'md'|'html' có chủ đích: caller giữ quyền
   * `await import(...)` module parser (vốn kéo @blocknote/* — xem ghi chú
   * bundle-size ở DataSection.tsx), nên module này không kéo parser nào vào
   * entry dù bị import tĩnh.
   */
  parse: (text: string) => unknown[]
  /** Regex bỏ đuôi file khỏi title (vd /\.(md|markdown)$/i). */
  stripExtension: RegExp
}

/**
 * Đường import chung "file ngoài → MỘT trang mới": đọc file, parse, chuẩn hoá
 * qua `normalizeImportedBlocks` (dữ liệu ngoài là KHÔNG tin cậy — đúng đường
 * chuẩn hoá của loadState), rồi `importIntoWorkspace` (luôn CỘNG trang mới với
 * id mới, không ghi đè). MD import và HTML import chỉ khác nhau hàm parse và
 * regex đuôi file — 25 dòng còn lại là một, tách ra đây để hai đường không
 * phân kỳ lặng lẽ khi sửa một bên.
 */
export async function importFileAsNewPage({
  file,
  workspaceDoc,
  parse,
  stripExtension,
}: ImportFileOptions): Promise<{ title: string; pageIds: string[] }> {
  const text = await readFileAsText(file)
  const blocks = normalizeImportedBlocks(parse(text))
  const title = file.name.replace(stripExtension, '').trim() || 'Untitled'
  // DYNAMIC import — BẮT BUỘC, không phải tối ưu tùy hứng: `exportImport.ts`
  // import tĩnh `collab/conversion.ts`, vốn kéo theo @blocknote/core +
  // @blocknote/core/yjs; import tĩnh ở đây phá trần bundle entry
  // (`bundleEntrySize.test.ts`) vì helper này được DataSection (luôn mount
  // trong Sidebar) import tĩnh.
  const { importIntoWorkspace } = await import('../collab/exportImport')
  const { pageIds } = await importIntoWorkspace(workspaceDoc, {
    version: CURRENT_VERSION,
    pages: [{ id: createId(), title, blocks }],
    activePageId: null,
  })
  return { title, pageIds }
}
