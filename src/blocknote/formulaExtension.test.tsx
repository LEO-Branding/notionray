import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import { BlockNoteEditor } from '@blocknote/core'
import { useCreateBlockNote } from '@blocknote/react'
import { BlockNoteView } from '@blocknote/mantine'
import { TextSelection } from 'prosemirror-state'
import {
  installBlocknotePolyfills,
  installDefaultMatchMedia,
} from '../test/blocknoteJsdomPolyfills'
import { schema } from './schema'
import { formulaDecorations, FormulaExtension } from './formulaExtension'
import { readTables } from './formulaGrid'

// Polyfill jsdom cần cho MỘT describe cuối file — describe đó mount
// `BlockNoteView` thật (ProseMirror `EditorView`), khác mọi test khác trong
// file này vốn chỉ dựng `EditorState` mà không mount view. Gọi ở top-level
// theo đúng khuyến nghị của hàm (xem comment tại nguồn) — vá toàn cục, không
// tự gỡ, nhưng mỗi file test chạy trong jsdom riêng nên an toàn.
installBlocknotePolyfills()
// jsdom không có `window.matchMedia`; `@blocknote/mantine` (MantineProvider)
// đọc nó ngay ở effect đầu tiên để đặt color scheme. Thiếu polyfill này thì
// việc mount ném TypeError trước khi kịp render bất cứ thứ gì.
installDefaultMatchMedia()

/**
 * Harness dựng editor + view thật qua ĐÚNG đường `Editor.tsx` dùng
 * (`useCreateBlockNote` + `BlockNoteView` của `@blocknote/mantine`) — khác
 * `editorWith()` bên dưới vốn chỉ gọi `BlockNoteEditor.create` và không bao
 * giờ mount DOM. Chỉ đường này mới bắt được lỗi decoration/CSS không khớp
 * DOM thật (Finding 1: `Decoration.node` neo đúng ô nhưng CSS trỏ nhầm class
 * thì `formulaDecorations` cấp `EditorState` vẫn xanh, chỉ phép thử này mới đỏ).
 */
function FormulaTableHarness({
  rows,
  onReady,
}: {
  rows: string[][]
  onReady?: (editor: ReturnType<typeof useCreateBlockNote>) => void
}) {
  const editor = useCreateBlockNote({
    schema,
    initialContent: [
      {
        type: 'table',
        content: {
          type: 'tableContent',
          rows: rows.map((cells) => ({ cells })),
        },
      },
    ],
    extensions: [FormulaExtension()],
  })
  onReady?.(editor)
  return <BlockNoteView editor={editor} />
}

function editorWith(rows: string[][]) {
  return BlockNoteEditor.create({
    schema,
    initialContent: [
      {
        type: 'table',
        content: {
          type: 'tableContent',
          rows: rows.map((cells) => ({ cells })),
        },
      },
    ],
  })
}

describe('formulaDecorations', () => {
  it('ô công thức không được focus thì có đúng decoration ẩn text nguồn + hiện kết quả, đúng vị trí', () => {
    const editor = editorWith([['8'], ['20'], ['=SUM(A1:A2)']])
    const state = editor._tiptapEditor.state
    const decorations = formulaDecorations(state, true)

    const [table] = readTables(state.doc)
    const formulaCell = table.cells.find((cell) => cell.row === 2)!
    const dataCell = table.cells.find((cell) => cell.row === 0)!

    // Đếm .find() rỗng KHÔNG bắt được decoration sai loại hay đặt sai ô — lọc
    // theo `spec.role` (xem comment `FormulaDecorationRole` trong
    // formulaExtension.ts) và đúng khoảng from/to mới chắc chắn.
    const source = decorations.find(
      formulaCell.from,
      formulaCell.to,
      (spec) => spec.role === 'formula-source',
    )
    expect(source).toHaveLength(1)
    expect(source[0].from).toBe(formulaCell.from)
    expect(source[0].to).toBe(formulaCell.to)

    const result = decorations.find(
      formulaCell.to,
      formulaCell.to,
      (spec) => spec.role === 'formula-result',
    )
    expect(result).toHaveLength(1)
    expect(result[0].from).toBe(formulaCell.to)

    // Ô '8'/'20' không phải công thức — không được ăn nhầm decoration ẩn/kết quả.
    expect(
      decorations.find(dataCell.from, dataCell.to, (spec) => spec.role === 'formula-source'),
    ).toHaveLength(0)
    expect(
      decorations.find(dataCell.from, dataCell.to, (spec) => spec.role === 'formula-result'),
    ).toHaveLength(0)

    // Ô công thức phải có gốc toạ độ `formula-cell` (Decoration.node đúng vị trí
    // node, không phải vị trí nội dung) — đây là chỗ Finding 1 (selector
    // `.bn-table-cell` không tồn tại) từng hỏng.
    const anchor = decorations.find(
      formulaCell.nodeFrom,
      formulaCell.nodeTo,
      (spec) => spec.role === 'formula-cell',
    )
    expect(anchor).toHaveLength(1)
    expect(anchor[0].from).toBe(formulaCell.nodeFrom)
    expect(anchor[0].to).toBe(formulaCell.nodeTo)
  })

  it('bảng không có công thức, con trỏ ở NGOÀI bảng thì KHÔNG tạo decoration nào', () => {
    // Con trỏ phải nằm ngoài bảng thì phép thử này mới nói đúng điều nó hứa:
    // nhãn hiện cả cho bảng chưa có công thức, nên một tài liệu chỉ-có-bảng sẽ
    // đặt con trỏ mặc định vào ngay ô đầu và bảng đó ĐƯỢC đánh nhãn. Thêm một
    // đoạn văn đứng trước để giữ con trỏ ở ngoài.
    const editor = BlockNoteEditor.create({
      schema,
      initialContent: [
        { type: 'paragraph', content: 'ngoài bảng' },
        {
          type: 'table',
          content: {
            type: 'tableContent',
            rows: [{ cells: ['8'] }, { cells: ['20'] }],
          },
        },
      ],
    })
    const decorations = formulaDecorations(editor._tiptapEditor.state, true)
    expect(decorations.find()).toEqual([])
  })

  it('đặt con trỏ vào ô công thức thì decoration của ô đó biến mất', () => {
    const editor = editorWith([['8'], ['=A1*2']])
    const before = formulaDecorations(editor._tiptapEditor.state, true).find().length

    const [table] = readTables(editor._tiptapEditor.state.doc)
    const formulaCell = table.cells.find((cell) => cell.row === 1)!
    const tr = editor._tiptapEditor.state.tr.setSelection(
      TextSelection.create(editor._tiptapEditor.state.doc, formulaCell.from + 1),
    )
    const focused = editor._tiptapEditor.state.apply(tr)

    const after = formulaDecorations(focused, true).find().length
    expect(after).toBeLessThan(before)
  })

  it('chế độ chỉ đọc vẫn có kết quả nhưng KHÔNG có nhãn cột', () => {
    const editor = editorWith([['8'], ['=A1*2']])
    const state = editor._tiptapEditor.state
    const editable = formulaDecorations(state, true).find().length
    const readonly = formulaDecorations(state, false).find().length
    expect(readonly).toBeGreaterThan(0)
    expect(readonly).toBeLessThan(editable)
  })

  it('R21 — chế độ chỉ đọc, bấm/bôi đen VÀO ô công thức vẫn KHÔNG lộ công thức', () => {
    // Mô phỏng đúng cú bấm của khách trên trang công khai: `contenteditable`
    // chỉ chặn SỬA, không chặn trình duyệt đặt selection vào nội dung — nên
    // `state.selection` vẫn đổi y hệt chế độ có thể sửa. Ca "chế độ chỉ đọc"
    // ở trên dùng selection MẶC ĐỊNH (không nằm trong ô công thức) nên mù với
    // đúng lỗi này.
    const editor = editorWith([['8'], ['=A1*2']])
    const [table] = readTables(editor._tiptapEditor.state.doc)
    const formulaCell = table.cells.find((cell) => cell.row === 1)!
    const tr = editor._tiptapEditor.state.tr.setSelection(
      TextSelection.create(editor._tiptapEditor.state.doc, formulaCell.from + 1),
    )
    const focused = editor._tiptapEditor.state.apply(tr)

    const decorations = formulaDecorations(focused, false)

    const source = decorations.find(
      formulaCell.from,
      formulaCell.to,
      (spec) => spec.role === 'formula-source',
    )
    expect(source, 'text công thức phải vẫn bị ẩn dù khách đã bấm vào ô').toHaveLength(1)

    const result = decorations.find(
      formulaCell.to,
      formulaCell.to,
      (spec) => spec.role === 'formula-result',
    )
    expect(result, 'kết quả phải vẫn hiện dù khách đã bấm vào ô').toHaveLength(1)
  })

  it('trình soạn thảo MẤT FOCUS thì ô công thức hiện lại kết quả, dù con trỏ còn nằm trong ô', () => {
    // "Đang sửa ô này" phải cần CẢ HAI: con trỏ trong ô VÀ trình soạn thảo đang
    // được focus. Thiếu vế thứ hai thì click ra sidebar (hay ra ngoài trang)
    // không trả kết quả về: con trỏ ProseMirror vẫn nằm nguyên trong ô, ô vẫn bị
    // coi là đang sửa, và người dùng phải F5 mới thấy con số.
    const editor = editorWith([['8'], ['=A1*2']])
    const [table] = readTables(editor._tiptapEditor.state.doc)
    const formulaCell = table.cells.find((cell) => cell.row === 1)!
    const tr = editor._tiptapEditor.state.tr.setSelection(
      TextSelection.create(editor._tiptapEditor.state.doc, formulaCell.from + 1),
    )
    const conTroTrongO = editor._tiptapEditor.state.apply(tr)

    const decorations = formulaDecorations(conTroTrongO, true, false)

    expect(
      decorations.find(formulaCell.from, formulaCell.to, (spec) => spec.role === 'formula-source'),
      'text công thức phải bị ẩn lại khi trình soạn thảo không còn focus',
    ).toHaveLength(1)
    expect(
      decorations.find(formulaCell.to, formulaCell.to, (spec) => spec.role === 'formula-result'),
      'kết quả phải hiện lại khi trình soạn thảo không còn focus',
    ).toHaveLength(1)
  })

  it('bảng CHƯA có công thức vẫn hiện nhãn cột/hàng khi con trỏ ở trong bảng', () => {
    // Vòng luẩn quẩn nếu thiếu: người dùng cần nhãn để biết ô nào là `A2` TRƯỚC
    // khi viết được công thức đầu tiên, nhưng nhãn lại chỉ hiện sau khi bảng đã
    // có công thức.
    //
    // Điều làm nhánh này KHẢ THI là lề trong `formula.css` đã được áp cho MỌI
    // `.tableWrapper` chứ không riêng bảng có công thức. Nhờ vậy chỗ trống cho
    // nhãn luôn sẵn, nhãn bật lên không đẩy gì cả — bảng đứng yên. Đừng thu lề
    // đó lại thành `:has(.formula-cell)`: làm vậy là bảng nhích 17px xuống và
    // 25px sang phải đúng lúc người dùng vừa bấm vào.
    const editor = editorWith([
      ['8', '9'],
      ['20', '21'],
    ])
    const [table] = readTables(editor._tiptapEditor.state.doc)
    const oGocPhaiDuoi = table.cells.find((cell) => cell.row === 1 && cell.col === 1)!
    const tr = editor._tiptapEditor.state.tr.setSelection(
      TextSelection.create(editor._tiptapEditor.state.doc, oGocPhaiDuoi.from + 1),
    )
    const conTroTrongBang = editor._tiptapEditor.state.apply(tr)

    const decorations = formulaDecorations(conTroTrongBang, true)

    expect(
      decorations.find(undefined, undefined, (spec) => spec.role === 'formula-col-label'),
      'phải có nhãn cho cả hai cột',
    ).toHaveLength(2)
    expect(
      decorations.find(undefined, undefined, (spec) => spec.role === 'formula-row-label'),
      'phải có nhãn cho cả hai hàng',
    ).toHaveLength(2)
    // Không có công thức thì tuyệt đối không được có decoration kết quả.
    expect(
      decorations.find(undefined, undefined, (spec) => spec.role === 'formula-result'),
    ).toHaveLength(0)
  })

  it('bảng CÓ công thức thì đánh nhãn đủ cột/hàng khi con trỏ ở trong bảng', () => {
    // Nửa còn lại: có công thức thì nhãn phải đủ cho mọi cột/hàng chứ không
    // riêng cột chứa công thức.
    const editor = editorWith([
      ['8', '9'],
      ['=A1*2', '21'],
    ])
    const [table] = readTables(editor._tiptapEditor.state.doc)
    const oGocPhaiDuoi = table.cells.find((cell) => cell.row === 1 && cell.col === 1)!
    const tr = editor._tiptapEditor.state.tr.setSelection(
      TextSelection.create(editor._tiptapEditor.state.doc, oGocPhaiDuoi.from + 1),
    )
    const conTroTrongBang = editor._tiptapEditor.state.apply(tr)

    const decorations = formulaDecorations(conTroTrongBang, true)

    expect(
      decorations.find(undefined, undefined, (spec) => spec.role === 'formula-col-label'),
      'phải có nhãn cho cả hai cột',
    ).toHaveLength(2)
    expect(
      decorations.find(undefined, undefined, (spec) => spec.role === 'formula-row-label'),
      'phải có nhãn cho cả hai hàng',
    ).toHaveLength(2)
  })
})

describe('formulaDecorations — mount view thật (Finding 1: neo CSS phải chạm đúng DOM)', () => {
  it('ô công thức thật sự nhận class formula-cell trên chính <td> của nó', () => {
    const { container } = render(<FormulaTableHarness rows={[['8'], ['=A1*2']]} />)

    // Định vị ô công thức bằng span `.formula-source` mà chính plugin gắn vào
    // — không đoán chỉ số DOM, vì cấu trúc bảng thật (tbody, tr...) không phải
    // thứ file này nắm chắc.
    const formulaCell = Array.from(container.querySelectorAll('td, th')).find(
      (cell) => cell.querySelector('.formula-source') !== null,
    )
    expect(formulaCell, 'không tìm thấy ô chứa .formula-source trong DOM thật').toBeDefined()
    expect(formulaCell!.classList.contains('formula-cell')).toBe(true)
  })

  it('rời khỏi trình soạn thảo thì kết quả hiện lại NGAY, không phải tải lại trang', () => {
    // Phép thử này đi qua ĐÚNG đường mà lỗi thật đi: `handleDOMEvents` của
    // plugin. Bộ test cấp `EditorState` ở trên chỉ chứng minh HÀM
    // `formulaDecorations` xử lý đúng cờ focus — nó vẫn xanh y nguyên kể cả khi
    // cờ đó không bao giờ được ai ghi vào plugin state, tức đúng lúc app hỏng.
    let editor: ReturnType<typeof useCreateBlockNote> | undefined
    const { container } = render(
      <FormulaTableHarness
        rows={[['8'], ['=A1*2']]}
        onReady={(instance) => {
          editor = instance
        }}
      />,
    )
    const view = editor!._tiptapEditor.view

    const [table] = readTables(view.state.doc)
    const formulaCell = table.cells.find((cell) => cell.row === 1)!
    view.dispatch(
      view.state.tr.setSelection(TextSelection.create(view.state.doc, formulaCell.from + 1)),
    )
    view.dom.dispatchEvent(new FocusEvent('focus'))

    expect(
      container.querySelector('.formula-result'),
      'đang gõ trong ô thì phải thấy công thức, chưa phải kết quả',
    ).toBeNull()

    // Người dùng bấm ra sidebar: con trỏ ProseMirror KHÔNG dời đi đâu cả.
    view.dom.dispatchEvent(new FocusEvent('blur'))

    expect(
      container.querySelector('.formula-result')?.textContent,
      'rời trình soạn thảo là kết quả phải hiện lại ngay',
    ).toBe('16')
  })
})
