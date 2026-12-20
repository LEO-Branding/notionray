import { describe, expect, it } from 'vitest'
import { BlockNoteEditor } from '@blocknote/core'
import { schema } from '../blocknote/schema'
import { apDungKetQua } from './apDungKetQua'

function taoEditor(initial?: unknown[]) {
  return BlockNoteEditor.create({
    schema,
    ...(initial !== undefined ? { initialContent: initial as never } : {}),
  })
}

describe('apDungKetQua — chế độ sinh', () => {
  it('block hiện tại là paragraph rỗng → THAY block đó', async () => {
    const editor = taoEditor([{ type: 'paragraph', content: [] }])
    const goc = editor.document[0].id
    const kq = await apDungKetQua(editor, { cheDo: 'sinh', blockHienTaiId: goc }, '# Chào\n\nnội dung')
    expect(kq).toBe('ok')
    expect(editor.document.some((b) => b.id === goc)).toBe(false)
    expect(editor.document[0].type).toBe('heading')
  })

  it('block hiện tại có chữ → chèn SAU, giữ nguyên block cũ', async () => {
    const editor = taoEditor([
      { type: 'paragraph', content: 'đang gõ dở' },
    ])
    const goc = editor.document[0].id
    const kq = await apDungKetQua(editor, { cheDo: 'sinh', blockHienTaiId: goc }, 'đoạn mới')
    expect(kq).toBe('ok')
    expect(editor.document[0].id).toBe(goc)
    expect(editor.document.length).toBe(2)
  })

  it('blockHienTaiId đã biến mất → vung-chon-mat, KHÔNG ghi gì', async () => {
    const editor = taoEditor([{ type: 'paragraph', content: 'còn' }])
    const truoc = JSON.stringify(editor.document)
    const kq = await apDungKetQua(editor, { cheDo: 'sinh', blockHienTaiId: 'id-khong-ton-tai' }, 'x')
    expect(kq).toBe('vung-chon-mat')
    expect(JSON.stringify(editor.document)).toBe(truoc)
  })
})

describe('apDungKetQua — chế độ sửa', () => {
  it('thay trọn các block vùng chọn bằng kết quả', async () => {
    const editor = taoEditor([
      { type: 'paragraph', content: 'một' },
      { type: 'paragraph', content: 'hai' },
      { type: 'paragraph', content: 'ba' },
    ])
    const ids = [editor.document[0].id, editor.document[1].id]
    const kq = await apDungKetQua(editor, { cheDo: 'sua', vungChonIds: ids }, 'đã gộp')
    expect(kq).toBe('ok')
    expect(editor.document.length).toBe(2)
  })

  it('một block vùng chọn đã biến mất → vung-chon-mat, KHÔNG ghi gì', async () => {
    const editor = taoEditor([{ type: 'paragraph', content: 'còn' }])
    const truoc = JSON.stringify(editor.document)
    const kq = await apDungKetQua(
      editor, { cheDo: 'sua', vungChonIds: [editor.document[0].id, 'id-da-xoa'] }, 'x',
    )
    expect(kq).toBe('vung-chon-mat')
    expect(JSON.stringify(editor.document)).toBe(truoc)
  })
})

describe('một transact — một bước undo (PHẢI đo chứ không tin tài liệu)', () => {
  // Phương án đầu tiên (editor collab headless, đếm `doc.on('update')`)
  // ĐÃ THỬ và KHÔNG đo được: đo trực tiếp bằng probe riêng thấy
  // `editor.headless === true` trong jsdom và fragment Yjs không hề nhận nội
  // dung dù `insertBlocks` chạy thành công — y-sync-plugin cần lifecycle
  // `view()` của ProseMirror mà editor headless (chưa `mount()`) không kích
  // hoạt, nên KHÔNG ném lỗi nhưng cũng không phát update nào, kể cả lượt mồi.
  // Dùng phương án dự phòng: editor thường (không collab) +
  // đếm sự kiện `transaction` của `_tiptapEditor` — đại lượng cần đo là "một
  // lượt áp dụng = một transaction ProseMirror", đúng thứ quyết định một
  // Ctrl+Z hoàn tác trọn.
  it('áp dụng kết quả nhiều block chỉ phát MỘT transaction ProseMirror', async () => {
    const editor = taoEditor([{ type: 'paragraph', content: [] }])
    const id = editor.document[0].id
    let soTransaction = 0
    editor._tiptapEditor.on('transaction', () => { soTransaction += 1 })
    await apDungKetQua(
      editor, { cheDo: 'sinh', blockHienTaiId: id },
      '# Một\n\nHai\n\n- Ba\n- Bốn',
    )
    expect(soTransaction).toBe(1)
  })

  // Ca trên chỉ phủ nhánh `sinh` + block RỖNG (đường `replaceBlocks`). Hai
  // nhánh ghi còn lại — `sinh` + block có chữ (`insertBlocks`) và `sua` nhiều
  // id (`replaceBlocks` một lần) — cũng phải giữ bất biến "một Ctrl+Z hoàn tác
  // trọn"; không khoá thì một lượt refactor thành vòng lặp ghi từng block sẽ đi
  // qua mà không test nào đỏ.
  it('nhánh sinh + block có chữ (insertBlocks) cũng chỉ phát MỘT transaction', async () => {
    const editor = taoEditor([{ type: 'paragraph', content: 'đang gõ dở' }])
    const id = editor.document[0].id
    let soTransaction = 0
    editor._tiptapEditor.on('transaction', () => { soTransaction += 1 })
    await apDungKetQua(
      editor, { cheDo: 'sinh', blockHienTaiId: id },
      '# Một\n\nHai\n\n- Ba\n- Bốn',
    )
    expect(soTransaction).toBe(1)
  })

  it('nhánh sua nhiều block cũng chỉ phát MỘT transaction', async () => {
    const editor = taoEditor([
      { type: 'paragraph', content: 'một' },
      { type: 'paragraph', content: 'hai' },
      { type: 'paragraph', content: 'ba' },
    ])
    const ids = editor.document.slice(0, 3).map((b) => b.id)
    let soTransaction = 0
    editor._tiptapEditor.on('transaction', () => { soTransaction += 1 })
    await apDungKetQua(editor, { cheDo: 'sua', vungChonIds: ids }, '# Một\n\nHai\n\n- Ba\n- Bốn')
    expect(soTransaction).toBe(1)
  })
})
