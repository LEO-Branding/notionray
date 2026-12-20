// src/ai/apDungKetQua.ts
//
// Ghi kết quả AI vào tài liệu bằng ĐÚNG MỘT lời gọi replaceBlocks/insertBlocks
// — một transaction Y.js — để một Ctrl+Z hoàn tác trọn kết quả và máy khác chỉ
// thấy một lần đổi. KHÔNG tách thành nhiều lời gọi.
import type { schema } from '../blocknote/schema'

export type LenhApDung =
  | { cheDo: 'sinh'; blockHienTaiId: string }
  | { cheDo: 'sua'; vungChonIds: string[] }

export type KetQuaApDung = 'ok' | 'vung-chon-mat'

export async function apDungKetQua(
  editor: typeof schema.BlockNoteEditor,
  lenh: LenhApDung,
  markdown: string,
): Promise<KetQuaApDung> {
  // `tryParseMarkdownToBlocks` ĐỒNG BỘ trong @blocknote/core@0.52.1 (trả
  // `Block[]`, không phải `Promise<Block[]>`) nên không `await` ở đây; hàm bọc
  // ngoài vẫn `async` để caller luôn nhận `Promise<KetQuaApDung>`.
  const blocks = editor.tryParseMarkdownToBlocks(markdown)
  if (lenh.cheDo === 'sua') {
    // Máy khác có thể đã xoá block trong lúc preview — ghi lệch còn tệ hơn
    // không ghi, nên kiểm đủ mặt trước.
    if (lenh.vungChonIds.some((id) => editor.getBlock(id) === undefined)) return 'vung-chon-mat'
    editor.replaceBlocks(lenh.vungChonIds, blocks as never)
    return 'ok'
  }
  // Cùng lý do nhánh 'sua' ở trên: block gốc có thể đã bị máy khác xoá trong
  // lúc người dùng còn xem preview AI, nên phải kiểm tồn tại trước khi ghi.
  const hienTai = editor.getBlock(lenh.blockHienTaiId)
  if (hienTai === undefined) return 'vung-chon-mat'
  const rong =
    hienTai.type === 'paragraph' && Array.isArray(hienTai.content) && hienTai.content.length === 0
  if (rong) editor.replaceBlocks([lenh.blockHienTaiId], blocks as never)
  else editor.insertBlocks(blocks as never, lenh.blockHienTaiId, 'after')
  return 'ok'
}
