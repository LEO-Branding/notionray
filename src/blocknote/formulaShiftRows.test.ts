import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { BlockNoteEditor } from '@blocknote/core'
import { undo } from 'prosemirror-history'
import { TextSelection, type EditorState, type Transaction } from 'prosemirror-state'
import { addColumnBefore, addRowBefore, deleteRow } from 'prosemirror-tables'
import { ySyncPluginKey } from 'y-prosemirror'
import { installBlocknotePolyfills } from '../test/blocknoteJsdomPolyfills'
import { schema } from './schema'
import { formulaAppendTransaction, FormulaExtension, formulaPluginKey } from './formulaExtension'
import { readTables } from './formulaGrid'

const DIR = path.dirname(fileURLToPath(import.meta.url))

// Cần cho describe CUỐI file — chỉ describe đó mới `editor.mount()` một
// `EditorView` thật; mọi ca trên đó gọi thẳng `formulaAppendTransaction` bằng
// `EditorState` dựng tay, không chạm DOM.
installBlocknotePolyfills()

type Editor = ReturnType<typeof editorWith>

function editorWith(rows: string[][], notes?: string) {
  const table = {
    type: 'table' as const,
    content: { type: 'tableContent' as const, rows: rows.map((cells) => ({ cells })) },
  }
  return BlockNoteEditor.create({
    schema,
    initialContent:
      notes === undefined
        ? [table]
        : [{ type: 'paragraph' as const, content: notes }, table],
  })
}

/** Đặt con trỏ vào ô `(row, col)` của bảng đầu tiên và trả state có selection đó. */
function withCursorInCell(state: EditorState, row: number, col: number): EditorState {
  const [table] = readTables(state.doc)
  const cell = table.cells.find((candidate) => candidate.row === row && candidate.col === col)
  expect(cell, `không có ô (${row}, ${col}) trong bảng`).toBeDefined()
  return state.apply(state.tr.setSelection(TextSelection.create(state.doc, cell!.from)))
}

function stateWithCursorIn(editor: Editor, row: number, col: number): EditorState {
  return withCursorInCell(editor._tiptapEditor.state, row, col)
}

/** Bảng 12 hàng, công thức ở hàng cuối — đủ dài để `A9`/`A11` nằm trong phạm vi. */
function tallRows(formula: string): string[][] {
  const rows = Array.from({ length: 12 }, (_, index) => [String(index + 1)])
  rows[11] = [formula]
  return rows
}

function formulasIn(state: EditorState, tableIndex: number): string[] {
  return readTables(state.doc)
    [tableIndex].grid.flat()
    .filter((cell) => cell.startsWith('='))
}

/**
 * Dựng ĐÚNG bộ ba mà ProseMirror trao cho `appendTransaction`: transaction vừa
 * được áp, state trước, state sau.
 *
 * Phải chạy command THẬT của `prosemirror-tables` (dispatch chặn lại thay vì
 * cho áp) chứ không lấy `state.tr`: `state.tr` sinh ra một transaction MỚI TINH,
 * RỖNG (`steps.length === 0`), nên `docChanged` là false và
 * `formulaAppendTransaction` trả `null` ngay dòng đầu — mọi ca test dựng kiểu
 * đó sẽ xanh (hoặc đỏ) vì lý do hoàn toàn khác thứ nó định đo.
 */
function applyTableCommand(
  command: (state: EditorState, dispatch: (tr: Transaction) => void) => boolean,
  before: EditorState,
): { tr: Transaction; after: EditorState } {
  const captured: Transaction[] = []
  const ran = command(before, (transaction) => {
    captured.push(transaction)
  })
  expect(ran, 'command của prosemirror-tables từ chối chạy — con trỏ không ở trong bảng?').toBe(
    true,
  )
  expect(captured).toHaveLength(1)
  const [tr] = captured
  expect(tr.docChanged, 'transaction dựng cho test phải THẬT SỰ đổi tài liệu').toBe(true)
  return { tr, after: before.apply(tr) }
}

/** Chèn một hàng trống ngay TRƯỚC hàng `beforeRow`. */
function insertRowBefore(editor: Editor, beforeRow: number) {
  const before = stateWithCursorIn(editor, beforeRow, 0)
  return { before, ...applyTableCommand(addRowBefore, before) }
}

/** Xoá hàng `row`. */
function removeRow(editor: Editor, row: number) {
  const before = stateWithCursorIn(editor, row, 0)
  return { before, ...applyTableCommand(deleteRow, before) }
}

/**
 * Dựng MỘT transaction đổi cấu trúc hàng của MỌI bảng trong tài liệu.
 *
 * Phải dựng tay: không command nào của `prosemirror-tables` chạm được nhiều
 * bảng cùng lúc (chúng đi theo selection, mà selection chỉ nằm trong một bảng).
 * Hình dạng này vẫn có thật trong đời sống — undo/redo, dán một khối chứa nhiều
 * bảng, hay một plugin khác `appendTransaction` — và là hình dạng DUY NHẤT phơi
 * được lỗi thứ tự ghi giữa các bảng.
 */
function structuralTrForEveryTable(state: EditorState, mode: 'insert' | 'delete'): Transaction {
  const tr = state.tr
  // Dựng từ bảng CUỐI lên, cùng lý do thứ tự ghi giảm dần của bản cài đặt:
  // các vị trí chưa dùng không được để chính `tr` này làm dịch.
  for (const table of [...readTables(state.doc)].reverse()) {
    const tableNode = state.doc.nodeAt(table.pos)
    expect(tableNode, 'không đọc được node bảng').not.toBeNull()
    const firstRow = tableNode!.child(0)
    if (mode === 'insert') {
      const emptyRow = firstRow.type.createAndFill()
      expect(emptyRow, 'không dựng được hàng trống').not.toBeNull()
      tr.insert(table.pos + 1, emptyRow!)
    } else {
      tr.delete(table.pos + 1, table.pos + 1 + firstRow.nodeSize)
    }
  }
  expect(tr.docChanged, 'transaction dựng cho test phải THẬT SỰ đổi tài liệu').toBe(true)
  return tr
}

function gridAfter(after: EditorState, appended: Transaction | null): string[][] {
  const finalState = appended === null ? after : after.apply(appended)
  return readTables(finalState.doc)[0].grid
}

describe('formulaAppendTransaction', () => {
  it('chèn hàng trên dải thì công thức dịch xuống', () => {
    const editor = editorWith([['8'], ['20'], ['=SUM(A1:A2)']])
    const { before, tr, after } = insertRowBefore(editor, 0)

    const appended = formulaAppendTransaction([tr], before, after)

    expect(appended).not.toBeNull()
    expect(gridAfter(after, appended).flat()).toContain('=SUM(A2:A3)')
  })

  it('xoá hàng trên dải thì công thức dịch lên', () => {
    const editor = editorWith([['5'], ['8'], ['20'], ['=SUM(A2:A3)']])
    const { before, tr, after } = removeRow(editor, 0)

    const appended = formulaAppendTransaction([tr], before, after)

    expect(appended).not.toBeNull()
    expect(gridAfter(after, appended).flat()).toContain('=SUM(A1:A2)')
  })

  it('bảng không có công thức thì không sinh transaction nào', () => {
    const editor = editorWith([['8'], ['20']])
    const { before, tr, after } = insertRowBefore(editor, 0)

    // `tr.docChanged` đã được `applyTableCommand` chốt là true, nên `null` dưới
    // đây chỉ có thể đến từ `hasFormula === false` — không phải từ lối thoát
    // "tài liệu không đổi" ở đầu hàm.
    expect(formulaAppendTransaction([tr], before, after)).toBeNull()
  })

  it('RÀNG BUỘC: transaction đến từ Yjs KHÔNG kích hoạt dịch địa chỉ', () => {
    const editor = editorWith([['8'], ['20'], ['=SUM(A1:A2)']])
    const { before, tr, after } = insertRowBefore(editor, 0)

    // Đối chứng: CHÍNH transaction này, khi chưa mang cờ Yjs, thật sự sinh ra
    // việc dịch địa chỉ. Thiếu dòng này thì kỳ vọng `toBeNull()` bên dưới xanh
    // kể cả khi guard bị xoá sạch — ca test quan trọng nhất của đợt sẽ xanh giả.
    expect(formulaAppendTransaction([tr], before, after)).not.toBeNull()

    // Giả lập thay đổi đến từ máy khác: y-prosemirror gắn cờ này khi áp update
    // từ Y.Doc (sync-plugin.js:465). Nếu ta cũng dịch địa chỉ ở đây thì công
    // thức bị dịch HAI LẦN — một lần ở máy gốc, một lần ở máy này.
    tr.setMeta(ySyncPluginKey, { isChangeOrigin: true })

    expect(formulaAppendTransaction([tr], before, after)).toBeNull()
  })

  it('RÀNG BUỘC: không có bản y-prosemirror trùng lặp dưới @blocknote/core', () => {
    // Ca ngay trên chứng minh "bên đọc khớp bên ghi" — nhưng nó tự `setMeta`
    // bằng CHÍNH `ySyncPluginKey` mà ta import, nên nó xanh kể cả khi BlockNote
    // gắn cờ bằng một `PluginKey` của bản y-prosemirror KHÁC. `getMeta` tra theo
    // danh tính của instance PluginKey, không theo tên chuỗi: hai bản y-prosemirror
    // song song = hai instance khác nhau = `getMeta` luôn trả `undefined` = guard
    // im lặng ngừng chạy và công thức bị dịch HAI LẦN khi cộng tác.
    //
    // Hỏng kiểu này không có test nào khác thấy, nên đặt cảm biến ngay tại
    // nguyên nhân: npm chỉ dựng `node_modules` lồng khi phải giải hai bản khác
    // nhau của cùng một gói.
    const root = path.join(DIR, '..', '..')
    const nested = path.join(
      root,
      'node_modules',
      '@blocknote',
      'core',
      'node_modules',
      'y-prosemirror',
    )
    expect(existsSync(nested), `y-prosemirror bị trùng lặp tại ${nested}`).toBe(false)
  })

  it('transaction không đổi tài liệu thì bỏ qua', () => {
    const editor = editorWith([['8'], ['=A1*2']])
    const state = editor._tiptapEditor.state
    expect(formulaAppendTransaction([state.tr], state, state)).toBeNull()
  })

  it('gõ chữ ngoài bảng KHÔNG đụng vào công thức, kể cả công thức trỏ ra ngoài bảng', () => {
    const editor = editorWith([['8'], ['=A9']], 'Ghi chú')
    const before = editor._tiptapEditor.state
    const tr = before.tr.insertText('x', 3)
    const after = before.apply(tr)

    // Không có hàng nào thêm/bớt → không được viết lại gì. Nếu ánh xạ hàng coi
    // `A9` (ngoài phạm vi bảng) là hàng đã xoá, mỗi lần gõ một chữ ở đoạn văn
    // sẽ âm thầm thay text người dùng bằng `#REF`.
    expect(formulaAppendTransaction([tr], before, after)).toBeNull()
  })

  it('công thức trỏ ra ngoài bảng vẫn dịch theo hàng chèn, không thành #REF', () => {
    const editor = editorWith([['8'], ['20'], ['=A9']])
    const { before, tr, after } = insertRowBefore(editor, 0)

    const appended = formulaAppendTransaction([tr], before, after)

    expect(appended).not.toBeNull()
    expect(gridAfter(after, appended).flat()).toContain('=A10')
  })

  it('RÀNG BUỘC: hai transaction trong một đợt đều phải vào ánh xạ', () => {
    const editor = editorWith([['8'], ['20'], ['=SUM(A1:A2)']])
    const before = stateWithCursorIn(editor, 0, 0)

    // Hai lần chèn lên đầu bảng, mỗi lần một transaction — đúng hình dạng
    // `appendTransaction` nhận khi một command dispatch nối tiếp.
    const first = applyTableCommand(addRowBefore, before)
    const second = applyTableCommand(addRowBefore, withCursorInCell(first.after, 0, 0))

    const appended = formulaAppendTransaction([first.tr, second.tr], before, second.after)

    // Hàng dịch xuống HAI nấc. Chỉ lấy mapping của transaction CUỐI thì nấc thứ
    // nhất mất trắng: vị trí đọc từ `oldState` phải đi qua CẢ chuỗi mới tới
    // `newState`. Ca này khoá lại điều đó — nếu không, lần refactor sau lặng lẽ
    // quay về `transactions[transactions.length - 1].mapping` mà vẫn xanh.
    expect(appended).not.toBeNull()
    expect(gridAfter(second.after, appended).flat()).toContain('=SUM(A3:A4)')
  })

  it('thao tác CỘT không dịch địa chỉ và không đụng vào text (giới hạn cố ý)', () => {
    const editor = editorWith([
      ['8', 'x'],
      ['20', 'y'],
      ['=SUM(A1:A2)', 'z'],
    ])
    const before = stateWithCursorIn(editor, 0, 0)
    const { tr, after } = applyTableCommand(addColumnBefore, before)

    // Chỉ số hàng không đổi → không ghi gì. Đường dữ liệu an toàn.
    expect(formulaAppendTransaction([tr], before, after)).toBeNull()

    // Nhưng công thức đã dời sang cột B trong khi text vẫn trỏ `A1:A2` — nay là
    // cột TRỐNG vừa chèn, nên kết quả ra 0 chứ không `#REF`. Đây là giới hạn cố
    // ý của đợt (chỉ dịch hàng), khoá lại ở đây để lần sau ai làm cột thì thấy
    // ca này đỏ và biết mình đang đổi hành vi gì.
    const grid = readTables(after.doc)[0].grid
    expect(grid.flat()).toContain('=SUM(A1:A2)')
    expect(grid[2][0], 'cột A nay là cột trống vừa chèn').toBe('')
    expect(grid[2][1], 'công thức đã dời sang cột B').toBe('=SUM(A1:A2)')
  })
})

/**
 * Gọi thẳng `formulaAppendTransaction` chứng minh hàm ĐÚNG, không chứng minh
 * nó ĐƯỢC GỌI. Plugin của BlockNote chỉ vào `EditorState` khi editor đã mount
 * (`formulaPluginKey.get(state)` trên editor chưa mount trả `undefined`), nên
 * chỉ describe này mới bắt được lỗi đặt sai khoá trong `PluginSpec` — thứ mà
 * typecheck không chặn vì `appendTransaction` viết nhầm chỗ vẫn là object hợp lệ.
 */
describe('FormulaExtension — nối vào editor thật', () => {
  function mountedEditorWithTables(tables: string[][][]) {
    const editor = BlockNoteEditor.create({
      schema,
      extensions: [FormulaExtension()],
      initialContent: tables.map((rows) => ({
        type: 'table' as const,
        content: { type: 'tableContent' as const, rows: rows.map((cells) => ({ cells })) },
      })),
    })
    const host = document.createElement('div')
    document.body.appendChild(host)
    editor.mount(host)
    return editor._tiptapEditor.view
  }

  function mountedEditor(rows: string[][]) {
    return mountedEditorWithTables([rows])
  }

  /** Chèn hàng trống lên đầu bảng bằng đúng đường dispatch của người dùng. */
  function dispatchInsertRowAtTop(view: ReturnType<typeof mountedEditor>) {
    const [table] = readTables(view.state.doc)
    view.dispatch(
      view.state.tr.setSelection(TextSelection.create(view.state.doc, table.cells[0].from)),
    )
    expect(addRowBefore(view.state, (tr) => view.dispatch(tr))).toBe(true)
  }

  it('dispatch chèn hàng thật thì công thức trong tài liệu tự dịch', () => {
    const view = mountedEditor([['8'], ['20'], ['=SUM(A1:A2)']])
    expect(formulaPluginKey.get(view.state), 'plugin chưa vào state — mount hỏng?').toBeDefined()

    dispatchInsertRowAtTop(view)

    expect(readTables(view.state.doc)[0].grid.flat()).toContain('=SUM(A2:A3)')
  })

  it('RÀNG BUỘC: MỘT lần undo hoàn tác cả hàng vừa chèn lẫn công thức vừa dịch', () => {
    const view = mountedEditor([['8'], ['20'], ['=SUM(A1:A2)']])
    dispatchInsertRowAtTop(view)
    expect(readTables(view.state.doc)[0].grid).toEqual([[''], ['8'], ['20'], ['=SUM(A2:A3)']])

    // Đúng MỘT lần. Nếu việc dịch địa chỉ nằm ở transaction RIÊNG thì lần undo
    // này chỉ trả lại `=SUM(A1:A2)` mà hàng trống vẫn còn — người dùng thấy như
    // hoàn tác bị hỏng và phải bấm thêm lần nữa.
    expect(undo(view.state, view.dispatch)).toBe(true)

    expect(readTables(view.state.doc)[0].grid).toEqual([['8'], ['20'], ['=SUM(A1:A2)']])
  })

  // Hai ca dưới đây cần công thức ĐỔI ĐỘ DÀI khi dịch (`=A9+A11` ↔ `=A10+A12`,
  // lệch một ký tự). Nếu text giữ nguyên độ dài thì bảng sau vẫn đúng kể cả khi
  // thứ tự ghi sai — lỗi trốn được và ca test thành vô nghĩa.
  it('RÀNG BUỘC: HAI bảng cùng chèn hàng trong một transaction, bảng sau không lệch', () => {
    const view = mountedEditorWithTables([tallRows('=A9+A11'), tallRows('=A9+A11')])

    view.dispatch(structuralTrForEveryTable(view.state, 'insert'))

    expect(formulasIn(view.state, 0)).toEqual(['=A10+A12'])
    expect(formulasIn(view.state, 1), 'bảng thứ hai bị ghi lệch').toEqual(['=A10+A12'])
  })

  it('RÀNG BUỘC: HAI bảng cùng xoá hàng trong một transaction, bảng sau không lệch', () => {
    const view = mountedEditorWithTables([tallRows('=A10+A12'), tallRows('=A10+A12')])

    // Chiều ngược lại: text NGẮN đi. Chèn và xoá lệch về hai phía khác nhau nên
    // một mình ca chèn không phủ hết.
    view.dispatch(structuralTrForEveryTable(view.state, 'delete'))

    expect(formulasIn(view.state, 0)).toEqual(['=A9+A11'])
    expect(formulasIn(view.state, 1), 'bảng thứ hai bị ghi lệch').toEqual(['=A9+A11'])
  })

  it('RÀNG BUỘC: BA bảng cùng chèn hàng thì độ lệch không tích luỹ', () => {
    const view = mountedEditorWithTables([
      tallRows('=A9+A11'),
      tallRows('=A9+A11'),
      tallRows('=A9+A11'),
    ])

    view.dispatch(structuralTrForEveryTable(view.state, 'insert'))

    // Với thứ tự ghi sai, độ lệch cộng dồn nên bảng thứ ba hỏng nặng hơn bảng
    // thứ hai — kiểm cả ba mới thấy được tính chất tích luỹ đó.
    expect(formulasIn(view.state, 0)).toEqual(['=A10+A12'])
    expect(formulasIn(view.state, 1)).toEqual(['=A10+A12'])
    expect(formulasIn(view.state, 2)).toEqual(['=A10+A12'])
  })
})
