import { describe, expect, it } from 'vitest'
import { BlockNoteEditor } from '@blocknote/core'
import { schema } from './schema'
import { readTables } from './formulaGrid'

function editorWithTable() {
  return BlockNoteEditor.create({
    schema,
    initialContent: [
      { type: 'paragraph', content: 'Trước bảng' },
      {
        type: 'table',
        content: {
          type: 'tableContent',
          rows: [
            { cells: ['Hạng mục', 'Số giờ'] },
            { cells: ['Thiết kế', '8'] },
            { cells: ['Tổng', '=SUM(B2:B2)'] },
          ],
        },
      },
    ],
  })
}

describe('readTables', () => {
  it('đọc đúng lưới text của bảng', () => {
    const editor = editorWithTable()
    const tables = readTables(editor._tiptapEditor.state.doc)
    expect(tables).toHaveLength(1)
    expect(tables[0].grid).toEqual([
      ['Hạng mục', 'Số giờ'],
      ['Thiết kế', '8'],
      ['Tổng', '=SUM(B2:B2)'],
    ])
  })

  it('mỗi ô có vị trí nội dung dùng được để đặt decoration', () => {
    const editor = editorWithTable()
    const [table] = readTables(editor._tiptapEditor.state.doc)
    const formulaCell = table.cells.find((cell) => cell.row === 2 && cell.col === 1)
    expect(formulaCell).toBeDefined()
    const doc = editor._tiptapEditor.state.doc
    expect(doc.textBetween(formulaCell!.from, formulaCell!.to)).toBe('=SUM(B2:B2)')
  })

  /**
   * `to` phải là biên NỘI DUNG thật của ô, không phải `from + textContent.length`.
   *
   * Ô có xuống dòng mềm (Shift+Enter) hay bất kỳ inline node nào không mang chữ
   * (`hardBreak`, `pageLink`) thì `textContent` NGẮN HƠN kích thước thật đúng 1
   * vị trí cho mỗi node như vậy. Hệ quả đo được ở lớp trên: `insertText(giaTri,
   * from, to)` của `apDungLuaChon` không phủ hết ô và để lại đuôi rác dính vào
   * giá trị vừa chọn ("Xong" + "i" = "Xongi").
   *
   * So với `nodeTo - 2` chứ không so lại với chính công thức implement: hai lớp
   * đóng (`tableParagraph`, rồi `tableCell`) là thứ duy nhất nằm giữa cuối nội
   * dung và biên node ô, nên đây là một khẳng định độc lập kiểm được bằng tay.
   */
  it('ô có xuống dòng mềm: `to` phủ HẾT nội dung, không cắt theo độ dài text', () => {
    const editor = editorWithTable()
    const tiptap = editor._tiptapEditor
    const truoc = readTables(tiptap.state.doc)[0].cells.find((c) => c.row === 1 && c.col === 1)!
    // Ô (1, 1) đang là '8' → thành '8' + <br> + 'x': textContent dài 2, nội dung thật dài 3.
    const tr = tiptap.state.tr
    tr.insert(truoc.to, tiptap.state.schema.nodes.hardBreak.create())
    tr.insertText('x', truoc.to + 1)
    const doc = tiptap.state.apply(tr).doc

    const cell = readTables(doc)[0].cells.find((c) => c.row === 1 && c.col === 1)!
    expect(cell.to - cell.from, 'phải đếm cả hardBreak, không chỉ ký tự chữ').toBe(3)
    expect(cell.to, 'cuối nội dung cách biên node ô đúng hai lớp đóng').toBe(cell.nodeTo - 2)
  })

  it('tài liệu không có bảng trả về mảng rỗng', () => {
    const editor = BlockNoteEditor.create({
      schema,
      initialContent: [{ type: 'paragraph', content: 'Không có bảng' }],
    })
    expect(readTables(editor._tiptapEditor.state.doc)).toEqual([])
  })
})
