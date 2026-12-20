// src/ai/apDungDanY.ts
//
// Chèn dàn ý AI vào tài liệu ("Lên dàn ý"). Việc GHI
// uỷ quyền trọn cho `apDungKetQua` chế độ `sinh` (một lời gọi BlockNote, guard
// block còn tồn tại) — file này chỉ thêm phép CHỌN block neo. Không import
// `sync/`/`collab/`: Editor.tsx (trên bundle công khai) import file này để
// dựng `ApiBaiViet`.
import { DAN_Y_KHUNG } from '../i18n/nhanCoDinh'
import type { schema } from '../blocknote/schema'
import type { Block } from '../models/types'
import { apDungKetQua, type KetQuaApDung } from './apDungKetQua'

/** Hình dạng tối thiểu của block mà phép tìm neo cần. */
export interface BlockNeo {
  id: string
  type: string
  content?: unknown
}

/** Cửa hẹp mà Editor mở cho Main để nút "AI bài viết" đọc/ghi tài liệu mà Main
 *  không cầm editor instance. Đăng ký qua prop `onDangKyApiBaiViet`. */
export interface ApiBaiViet {
  /** Trang mà editor này đang mở. "Hoàn tác" của lịch sử phiên bản so theo
   *  đây chứ không theo identity của object API: editor dựng lại trên cùng
   *  trang (bật/tắt đồng bộ) vẫn là cùng Y.Doc, hoàn tác vẫn phải chạy. */
  pageId: string
  /** `false` sau khi editor đứng sau API này đã unmount — ghi vào đó chỉ chạm
   *  state headless, không chạm Y.Doc. */
  conSong(): boolean
  /** Markdown toàn trang (lossy — callout/bảng công thức… không sống sót, chấp
   *  nhận vì chỉ ĐỌC để làm ngữ cảnh, không ghi ngược). */
  docMarkdown(): string
  /** `'vung-chon-mat'` = block neo đã bị máy khác xoá trong lúc AI viết. */
  chenDanY(markdown: string): Promise<KetQuaApDung>
  /** Ảnh chụp block hiện tại — DEEP COPY qua JSON để "Hoàn tác" của lịch sử
   *  phiên bản không giữ tham chiếu vào node sống của editor. */
  docBlocks(): Block[]
  /** Thay TOÀN BỘ nội dung trang qua editor đang mở (`replaceBlocks`): đi qua
   *  ProseMirror nên origin là `ySyncPluginKey` → UndoManager của BlockNote
   *  ghi nhận (Ctrl+Z) và đồng bộ sang máy khác như gõ tay. `[]` → một
   *  paragraph rỗng (BlockNote không chấp nhận document trống). */
  thayToanBo(blocks: Block[]): void
}

const chuCuaBlock = (b: BlockNeo): string =>
  Array.isArray(b.content)
    ? b.content.map((m) => (typeof m === 'object' && m !== null && 'text' in m ? String((m as { text: unknown }).text) : '')).join('')
    : ''

/**
 * Block neo cho `apDungKetQua({ cheDo: 'sinh', blockHienTaiId })`: chế độ đó
 * chèn SAU block neo, hoặc THAY nếu neo là paragraph rỗng.
 *
 * Trang khung do P1 tạo có `## Dàn ý` trống — tìm heading ở TẦNG GỐC
 * của tài liệu mang đúng chữ đó (bỏ hoa/thường, trim). KHÔNG xét `props.level`:
 * "tầng gốc" là vị trí trong cây, không phải cấp h1/h2/h3 — khung thật dùng
 * `##`. Không có thì neo là block cuối tầng gốc. Chỉ quét tầng gốc: heading
 * "Dàn ý" lồng trong danh sách hay ô bảng không phải khung bài.
 *
 * `null` chỉ khi mảng rỗng — BlockNote thật luôn giữ ≥ 1 block, nhánh này tồn
 * tại cho kiểu, không phải ca chạy thật.
 */
export function timNeoDanY(document: readonly BlockNeo[]): string | null {
  const heading = document.find((b) => b.type === 'heading' && chuCuaBlock(b).trim().toLowerCase() === DAN_Y_KHUNG)
  if (heading !== undefined) return heading.id
  const cuoi = document[document.length - 1]
  return cuoi === undefined ? null : cuoi.id
}

export async function chenDanY(editor: typeof schema.BlockNoteEditor, markdown: string): Promise<KetQuaApDung> {
  const neo = timNeoDanY(editor.document as readonly BlockNeo[])
  if (neo === null) return 'vung-chon-mat'
  return apDungKetQua(editor, { cheDo: 'sinh', blockHienTaiId: neo }, markdown)
}
