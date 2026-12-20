import { describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import { blocksIntoFragment } from './collab/conversion'
import type { Block } from './models/types'

/**
 * KHOÁ HỢP ĐỒNG giữa BlockNote và server.
 *
 * `server/src/publicTree.ts:pageIdDuocMention` đọc THÔ cây Y.Xml để tìm mention:
 * nó tin rằng inline content `@trang` được lưu thành một `Y.XmlElement` có
 * `nodeName === 'pageLink'` và attribute `pageId`. Server không thể tự kiểm điều
 * đó (không có `@blocknote/core`, không có DOM), nên phép kiểm sống ở đây.
 *
 * BlockNote đổi cách lưu ⇒ test này đỏ. Không có nó, thay đổi ấy chỉ biểu hiện
 * thành "mọi @trang trên trang công khai mất tên" — im lặng, trên production.
 */
describe('hình dạng dây của pageLink', () => {
  function fragmentCoMention(pageId: string): Y.XmlFragment {
    const doc = new Y.Doc()
    const fragment = doc.getXmlFragment('document-store')
    const blocks = [
      {
        id: 'b1',
        type: 'paragraph',
        props: {},
        content: [
          { type: 'text', text: 'Xem thêm ', styles: {} },
          { type: 'pageLink', props: { pageId } },
        ],
        children: [],
      },
    ] as unknown as Block[]
    blocksIntoFragment(blocks, fragment)
    return fragment
  }

  function timPageLink(node: Y.XmlFragment | Y.XmlElement): Y.XmlElement[] {
    const out: Y.XmlElement[] = []
    node.forEach((child) => {
      if (!(child instanceof Y.XmlElement)) return
      if (child.nodeName === 'pageLink') out.push(child)
      out.push(...timPageLink(child))
    })
    return out
  }

  it('BlockNote lưu @trang thành Y.XmlElement nodeName "pageLink" mang attribute pageId', () => {
    const tim = timPageLink(fragmentCoMention('PAGE-ABC-123'))
    expect(tim).toHaveLength(1)
    expect(tim[0].getAttribute('pageId')).toBe('PAGE-ABC-123')
  })

  it('toString() hạ chữ hoa — chính là lý do server phải duyệt cây, không regex', () => {
    const xml = fragmentCoMention('PAGE-ABC-123').toString()
    expect(xml).toContain('<pagelink')
    expect(xml).not.toContain('<pageLink')
  })
})
