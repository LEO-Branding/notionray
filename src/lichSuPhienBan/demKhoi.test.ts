import { describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import { installBlocknotePolyfills } from '../test/blocknoteJsdomPolyfills'
import { blocksIntoFragment, fragmentToBlocks, getConversionEditor, soKhoiBiRot } from '../collab/conversion'
import type { Block } from '../models/types'
import { demKhoiTrongFragment, demKhoiDeQuy, TEN_NODE_KHOI } from './demKhoi'

installBlocknotePolyfills()

const doan = (id: string, text: string, children: Block[] = []): Block =>
  ({ id, type: 'paragraph', props: {}, content: [{ type: 'text', text, styles: {} }], children }) as unknown as Block

/** Trang có lồng con, hai cột và một bảng — đủ ba loại node nhóm `bnBlock`. */
function fragmentMau(): Y.XmlFragment {
  const doc = new Y.Doc()
  const frag = doc.getXmlFragment('document-store')
  blocksIntoFragment([
    doan('a', 'A', [doan('b', 'B')]),
    { id: 'c', type: 'columnList', props: {}, children: [
      { id: 'c1', type: 'column', props: { width: 1 }, children: [doan('c1a', 'C')] },
      { id: 'c2', type: 'column', props: { width: 1 }, children: [doan('c2a', 'D')] },
    ] } as unknown as Block,
    { id: 'd', type: 'table', props: {}, content: { type: 'tableContent', rows: [{ cells: [[{ type: 'text', text: 'x', styles: {} }]] }] }, children: [] } as unknown as Block,
  ], frag)
  return frag
}

/** Chèn một `blockContainer` mà nội dung là block type bản app không có. */
function chenKhoiLa(frag: Y.XmlFragment, id: string): void {
  const group = frag.get(0) as Y.XmlElement
  const la = new Y.XmlElement('blockContainer')
  la.setAttribute('id', id)
  const noiDung = new Y.XmlElement('khoiDaBoKhoiSchema')
  noiDung.insert(0, [new Y.XmlText('chữ của khối lạ')])
  la.insert(0, [noiDung])
  group.insert(1, [la])
}

describe('demKhoi — đếm khối trong Y.XmlFragment không qua schema', () => {
  it('TEN_NODE_KHOI khớp đúng tập node nhóm bnBlock của schema hiện tại (guard khi BlockNote thêm loại mới)', () => {
    const cuaSchema = Object.values(getConversionEditor().pmSchema.nodes)
      .filter((n) => n.isInGroup('bnBlock')).map((n) => n.name).sort()
    expect([...TEN_NODE_KHOI].sort()).toEqual(cuaSchema)
  })

  it('fragment lành: số khối đếm thô bằng số block đệ quy của fragmentToBlocks', () => {
    const frag = fragmentMau()
    // a, b, c, c1, c1a, c2, c2a, d — bảng là MỘT khối, hàng/ô không tính.
    expect(demKhoiTrongFragment(frag)).toBe(8)
    expect(demKhoiDeQuy(fragmentToBlocks(frag))).toBe(8)
    expect(soKhoiBiRot(frag)).toBe(0)
  })

  it('fragment rỗng → 0', () => {
    expect(demKhoiTrongFragment(new Y.Doc().getXmlFragment('document-store'))).toBe(0)
  })

  // y-prosemirror `createNodeFromYElement` bắt mọi lỗi `schema.node(...)`,
  // XOÁ phần tử khỏi chính fragment và trả null — không log. Không đếm TRƯỚC
  // khi convert thì không ai biết bản xem thiếu khối.
  it('blockContainer mang block type lạ → fragmentToBlocks rớt im lặng; soKhoiBiRot báo đúng số rớt', () => {
    const frag = fragmentMau()
    chenKhoiLa(frag, 'la1')
    chenKhoiLa(frag, 'la2')
    expect(demKhoiTrongFragment(frag)).toBe(10)
    expect(soKhoiBiRot(frag)).toBe(2)
    // Đối chứng cơ chế: sau convert, fragment đã bị cắt bớt thật.
    expect(demKhoiTrongFragment(frag)).toBe(8)
    expect(frag.toString()).not.toContain('chữ của khối lạ')
  })
})
