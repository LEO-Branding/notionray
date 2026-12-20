import { describe, expect, it } from 'vitest'
import { BlockNoteEditor } from '@blocknote/core'
import type { EditorState, Plugin } from 'prosemirror-state'
import type { EditorView } from 'prosemirror-view'
import { Slice } from 'prosemirror-model'
import { installBlocknotePolyfills } from '../test/blocknoteJsdomPolyfills'
import { schema } from './schema'
import { FormulaExtension, formulaPluginKey } from './formulaExtension'
import { thayCongThucBangKetQua } from './formulaCopy'

// `state.plugins` RỖNG cho tới khi editor được mount — BlockNote dựng
// EditorState đầy đủ lúc gắn view. Hai ca cuối file gọi `props.transformCopied`
// nên bắt buộc phải mount thật, và mount trong jsdom cần các polyfill này.
installBlocknotePolyfills()

/**
 * Dựng editor có bảng + plugin công thức, trả kèm Slice của TOÀN BỘ tài liệu —
 * đúng thứ ProseMirror đưa cho `transformCopied` khi người dùng bôi đen cả bảng.
 */
function dungBang(rows: string[][]) {
  const editor = BlockNoteEditor.create({
    schema,
    initialContent: [
      { type: 'table', content: { type: 'tableContent', rows: rows.map((cells) => ({ cells })) } },
    ],
    extensions: [FormulaExtension()],
  })
  editor.mount(themO())
  const state = editor._tiptapEditor.state as EditorState
  return { editor, state, slice: new Slice(state.doc.content, 0, 0) }
}

/** Chỗ neo DOM cho editor mount vào — jsdom mỗi file test một document riêng. */
function themO(): HTMLElement {
  const el = document.createElement('div')
  document.body.appendChild(el)
  return el
}

function dungDoanVan(text: string) {
  const editor = BlockNoteEditor.create({
    schema,
    initialContent: [{ type: 'paragraph', content: text }],
    extensions: [FormulaExtension()],
  })
  editor.mount(themO())
  const state = editor._tiptapEditor.state as EditorState
  return { editor, state, slice: new Slice(state.doc.content, 0, 0) }
}

const textCua = (slice: Slice) => slice.content.textBetween(0, slice.content.size, '\n', '\n')

describe('thayCongThucBangKetQua', () => {
  it('ô công thức chép ra KẾT QUẢ, không phải công thức', () => {
    const { state, slice } = dungBang([['8'], ['2'], ['=SUM(A1:A2)']])
    const out = textCua(thayCongThucBangKetQua(slice, state))
    expect(out).toContain('10')
    expect(out).not.toContain('=SUM')
  })

  it('ô lỗi chép ra MÃ LỖI, không chép công thức', () => {
    const { state, slice } = dungBang([['=1/0']])
    const out = textCua(thayCongThucBangKetQua(slice, state))
    expect(out).toContain('#SỐ')
    expect(out).not.toContain('=1/0')
  })

  it('ô không phải công thức giữ nguyên từng ký tự', () => {
    // `=> ưu tiên cao` KHÔNG phải công thức (xem FORMULA_START) — chép nguyên văn.
    const { state, slice } = dungBang([['=> ưu tiên cao']])
    expect(textCua(thayCongThucBangKetQua(slice, state))).toContain('=> ưu tiên cao')
  })

  it('chép ngoài bảng không đổi gì', () => {
    const { state, slice } = dungDoanVan('một đoạn văn')
    expect(textCua(thayCongThucBangKetQua(slice, state))).toBe('một đoạn văn')
  })

  it('tính trên lưới ĐẦY ĐỦ của bảng, không tính lại trên riêng phần được chép', () => {
    // Chép RIÊNG ô công thức: nếu tính lại trên phần rời đó thì `A1:A2` rỗng và
    // ra 0. Kết quả phải là 30, lấy từ bảng gốc trong doc.
    const { state } = dungBang([['10'], ['20'], ['=SUM(A1:A2)']])
    let sliceCuaMotO: Slice | null = null
    state.doc.descendants((node) => {
      if (node.isText && node.text === '=SUM(A1:A2)') {
        sliceCuaMotO = new Slice(state.doc.slice(0, 0).content.addToStart(node), 0, 0)
      }
      return true
    })
    expect(sliceCuaMotO).not.toBeNull()
    expect(textCua(thayCongThucBangKetQua(sliceCuaMotO!, state))).toBe('30')
  })
})

/**
 * Gọi đúng con đường ProseMirror gọi: `props.transformCopied` của plugin.
 *
 * Kiểu editor lấy từ chính `dungBang` chứ không viết tay: `schema` của repo
 * sinh ra một kiểu block-schema dài dằng dặc, viết tay `BlockNoteEditor<...>`
 * là chép sai ngay.
 */
type EditorCuaBang = ReturnType<typeof dungBang>['editor']

function chepQuaPlugin(editor: EditorCuaBang, slice: Slice): Slice {
  const state = editor._tiptapEditor.state as EditorState
  const plugin = state.plugins.find((p: Plugin) => (p as Plugin).spec.key === formulaPluginKey)
  expect(plugin).toBeDefined()
  const fn = plugin!.props.transformCopied
  expect(fn, 'plugin phải khai transformCopied').toBeDefined()
  return fn!.call(plugin!, slice, { state } as EditorView)
}

describe('transformCopied của plugin', () => {
  it('ở chế độ CHỈ ĐỌC (trang công khai) chép ra kết quả', () => {
    const { editor, slice } = dungBang([['8'], ['2'], ['=SUM(A1:A2)']])
    editor.isEditable = false
    expect(textCua(chepQuaPlugin(editor, slice))).toContain('10')
  })

  it('ở chế độ SOẠN chép ra CÔNG THỨC — người soạn cần chính công thức để dán sang ô khác', () => {
    const { editor, slice } = dungBang([['8'], ['=A1*2']])
    editor.isEditable = true
    expect(textCua(chepQuaPlugin(editor, slice))).toContain('=A1*2')
  })
})
