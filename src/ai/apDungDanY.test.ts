import { describe, expect, it } from 'vitest'
import { BlockNoteEditor } from '@blocknote/core'
import { schema } from '../blocknote/schema'
import { chenDanY, timNeoDanY } from './apDungDanY'

function taoEditor(initial: unknown[]) {
  return BlockNoteEditor.create({ schema, initialContent: initial as never })
}
const chu = (text: string) => [{ type: 'text', text, styles: {} }]

describe('timNeoDanY — chọn block neo để chèn dàn ý', () => {
  it('heading "Dàn ý" ở TẦNG GỐC → neo là chính heading đó, KHÔNG xét cấp h1/h2', () => {
    const doc = [
      { id: 'h1', type: 'heading', props: { level: 2 }, content: chu('Ý tưởng') },
      { id: 'p1', type: 'paragraph', content: chu('viết về X') },
      { id: 'h2', type: 'heading', props: { level: 2 }, content: chu('  dàn Ý ') },
      { id: 'p2', type: 'paragraph', content: [] },
    ]
    expect(timNeoDanY(doc)).toBe('h2')
  })

  it('không có heading "Dàn ý" → neo là block CUỐI tầng gốc', () => {
    expect(timNeoDanY([{ id: 'a', type: 'paragraph', content: chu('x') }, { id: 'b', type: 'paragraph', content: [] }])).toBe('b')
    expect(timNeoDanY([{ id: 'a', type: 'paragraph', content: chu('x') }])).toBe('a')
  })

  it('heading "Dàn ý" nằm trong children KHÔNG tính; mảng rỗng → null', () => {
    const doc = [
      { id: 'ul', type: 'bulletListItem', content: chu('mục'), children: [{ id: 'hc', type: 'heading', content: chu('Dàn ý') }] },
      { id: 'cuoi', type: 'paragraph', content: chu('kết') },
    ]
    expect(timNeoDanY(doc)).toBe('cuoi')
    expect(timNeoDanY([])).toBeNull()
  })
})

describe('chenDanY — uỷ quyền apDungKetQua chế độ sinh', () => {
  it('chèn SAU heading ## Dàn ý, các block trước nguyên vẹn', async () => {
    const editor = taoEditor([
      { type: 'heading', props: { level: 2 }, content: 'Ý tưởng' },
      { type: 'paragraph', content: 'ý' },
      { type: 'heading', props: { level: 2 }, content: 'Dàn ý' },
    ])
    const idsTruoc = editor.document.map((b) => b.id)
    expect(await chenDanY(editor, '## Mở bài\n\n- ý 1\n- ý 2')).toBe('ok')
    const doc = editor.document
    expect(doc.slice(0, 3).map((b) => b.id)).toEqual(idsTruoc)
    expect(doc[3].type).toBe('heading')
    expect(doc.length).toBeGreaterThan(4)
  })

  it('không có heading Dàn ý, block cuối rỗng → THAY block rỗng đó (luật của apDungKetQua)', async () => {
    const editor = taoEditor([{ type: 'paragraph', content: 'ý' }, { type: 'paragraph', content: [] }])
    const rongId = editor.document[1].id
    expect(await chenDanY(editor, '## A')).toBe('ok')
    expect(editor.document.some((b) => b.id === rongId)).toBe(false)
    expect(editor.document[1].type).toBe('heading')
  })

  it('gọi ĐÚNG MỘT lần insertBlocks hoặc replaceBlocks cho toàn bộ kết quả', async () => {
    const editor = taoEditor([{ type: 'paragraph', content: 'ý' }])
    let dem = 0
    const goc = { insert: editor.insertBlocks.bind(editor), replace: editor.replaceBlocks.bind(editor) }
    editor.insertBlocks = ((...a: unknown[]) => { dem += 1; return (goc.insert as (...x: unknown[]) => unknown)(...a) }) as never
    editor.replaceBlocks = ((...a: unknown[]) => { dem += 1; return (goc.replace as (...x: unknown[]) => unknown)(...a) }) as never
    await chenDanY(editor, '## A\n\n- 1\n- 2\n\n## B\n\n- 3')
    expect(dem).toBe(1)
  })
})
