import { BlockNoteEditor } from '@blocknote/core';
import { expandDirectiveBlocks } from './directiveExport';
import { resolveFormulasInBlocks } from './formulaResolveBlocks';
import { resolveSummariesInBlocks } from './formSummaryResolveBlocks';
import { schema } from './schema';
import type { PartialBlock } from './schema';

// Mọi trích dẫn `node_modules` trong file này đã kiểm chứng ở @blocknote/core
// 0.52.1; trỏ bằng TÊN SYMBOL thay vì số dòng để không rot khi nâng version.
//
// Dựng 1 BlockNoteEditor DÙNG CHUNG ở module scope (chỉ 1 lần khi module load),
// theo đúng tiền lệ đã có trong repo: `src/models/factory.ts` cũng dựng
// `sampleEditor` module-scope, với lý do "tránh dựng editor mới mỗi lần gọi vì khá
// tốn hiệu năng".
//
// Vì sao TÁI DÙNG được mà không rò rỉ state giữa các lần gọi (đã tự probe, không
// chép lại lập luận của người khác):
// - Editor này không bao giờ được mount. `headless` khởi tạo là `true` và chỉ
//   chuyển thành `false` khi tiptap bắn sự kiện 'mount'
//   (node_modules/@blocknote/core/src/editor/BlockNoteEditor.ts: listener 'mount'
//   đăng ký trong `protected constructor`; sự kiện đó chỉ bắn khi có ai gọi
//   `editor.mount(element)` — mà không nơi nào gọi `exportEditor.mount(...)`).
//   Đo thực tế: `editor.headless === true`. Không có EditorView, không DOM sống.
// - Đường export KHÔNG đọc và KHÔNG ghi document của editor: khi truyền `blocks`
//   tường minh, `blocksToMarkdownLossy` chỉ dùng editor để lấy `pmSchema` và
//   `blockImplementations` rồi serialize thẳng mảng đầu vào
//   (node_modules/@blocknote/core/src/editor/managers/ExportManager.ts, method
//    `blocksToMarkdownLossy` → api/exporters/markdown/markdownExporter.ts). Nhánh
//   duy nhất chạm vào document là tham số mặc định `= this.editor.document`, mà ta
//   không bao giờ đi vào. Đo thực tế: sau khi export, `editor.document` vẫn đúng 1
//   paragraph rỗng mặc định, không hề nhận block truyền vào.
//
// Cả hai tính chất trên được GHIM bằng test — xem "Hợp đồng về editor dùng chung"
// trong `markdownExport.test.ts` để biết vì sao chỉ so OUTPUT là không đủ. Phân vai:
// `document.length` là assertion bắt rò rỉ thật; `headless` là phòng thủ chặn việc
// editor này lỡ bị mount ở đâu đó.
/** @internal chỉ export để test ghim 2 invariant trên — code sản xuất gọi `exportBlocksToMarkdown`. */
export const exportEditor = BlockNoteEditor.create({ schema });

/**
 * Serialize danh sách block thành markdown.
 *
 * WHY chữ ký nhận `blocks` chứ không nhận `editor`:
 * - Nguồn dữ liệu thật của app là `page.blocks` trong storage, không phải một
 *   instance editor đang mount; hàm này gọi được từ chỗ không có editor.
 * - Không đụng tới editor người dùng đang gõ: không dispatch transaction, không
 *   đẩy rác vào undo stack.
 * - F019 sẽ cần hàm import đối xứng cũng chỉ nhận/trả block, không nhận editor.
 *
 * WHY trả về `string` chứ không phải `Promise<string>`: trong 0.52
 * `blocksToMarkdownLossy` là **đồng bộ** — đã kiểm chứng tại method
 * `BlockNoteEditor.blocksToMarkdownLossy` (chữ ký trong
 * node_modules/@blocknote/core/types/src/editor/BlockNoteEditor.d.ts là
 * `blocksToMarkdownLossy(blocks?): string`). Nó KHÔNG async như một số tài liệu
 * cũ mô tả.
 *
 * Fence ```mermaid / ```chart cho custom block KHÔNG được ghép tay ở đây: nó đến
 * từ `toExternalHTML` khai trong schema (xem `codeFenceExternalHTML.tsx`), tức là
 * đi qua đúng pipeline export chuẩn của BlockNote.
 * Directive `:::` cho callout/toggle/cột thì NGƯỢC LẠI được ghép ở tầng block
 * (`directiveExport.ts`) — xem lý do ở đầu file đó.
 *
 * Lưu ý môi trường: `htmlToMarkdown` cần biến toàn cục `document`
 * (node_modules/@blocknote/core/src/api/exporters/markdown/htmlToMarkdown.ts),
 * nên hàm này chỉ chạy được trong trình duyệt hoặc jsdom. Ràng buộc nằm ở lúc GỌI,
 * không phải lúc import module.
 */
export function exportBlocksToMarkdown(blocks: PartialBlock[]): string {
  // Hai bước tiền xử lý cùng lý do: những gì màn hình tính LIVE (kết quả công
  // thức, nội dung khối tổng hợp) không có trong Block JSON, mà file tĩnh thì
  // không có JS để tính lại. Tính ở đây rồi ghi vào bản sao.
  // Bước thứ ba NGOÀI CÙNG: callout/toggle/cột thành directive `:::`
  // (`directiveExport.ts`) — đứng sau để bảng trong cột vẫn được giải công thức.
  return exportEditor.blocksToMarkdownLossy(
    expandDirectiveBlocks(resolveSummariesInBlocks(resolveFormulasInBlocks(blocks))),
  );
}
