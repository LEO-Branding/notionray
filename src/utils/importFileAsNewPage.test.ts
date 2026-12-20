import { beforeEach, describe, expect, it, vi } from 'vitest'
import 'fake-indexeddb/auto' // vá indexedDB toàn cục cho jsdom — xem docManager.test.ts
import * as Y from 'yjs'
import { importFileAsNewPage } from './importFileAsNewPage'
import { listPages } from '../collab/workspace'
import { resetConnectionForTest } from '../collab/connection'

vi.mock('@hocuspocus/provider', () => ({
  HocuspocusProviderWebsocket: class {
    on() {}
    destroy() {}
  },
  HocuspocusProvider: class {
    attach() {}
    destroy() {}
  },
}))

// Parse giả trả block hợp lệ tối thiểu — helper không được quan tâm parser là
// markdown hay HTML, chỉ cần "text → mảng block".
const fakeParse = vi.fn((text: string) => [{ type: 'paragraph', content: text }])

beforeEach(() => {
  localStorage.clear()
  resetConnectionForTest()
  fakeParse.mockClear()
})

describe('importFileAsNewPage', () => {
  it('tạo trang mới: title = tên file bỏ đuôi theo regex, blocks qua parse, meta vào workspace', async () => {
    const workspaceDoc = new Y.Doc()
    const file = new File(['nội dung thô'], 'Bài viết.html', { type: 'text/html' })
    const result = await importFileAsNewPage({
      file,
      workspaceDoc,
      parse: fakeParse,
      stripExtension: /\.html?$/i,
    })
    expect(result.title).toBe('Bài viết')
    expect(result.pageIds).toHaveLength(1)
    expect(fakeParse).toHaveBeenCalledWith('nội dung thô')
    const pages = listPages(workspaceDoc)
    expect(pages).toHaveLength(1)
    expect(pages[0].title).toBe('Bài viết')
    expect(pages[0].id).toBe(result.pageIds[0])
  })

  it('tên file chỉ còn rỗng sau khi bỏ đuôi → title "Untitled"', async () => {
    const workspaceDoc = new Y.Doc()
    const file = new File(['x'], '.md', { type: 'text/markdown' })
    const result = await importFileAsNewPage({
      file,
      workspaceDoc,
      parse: fakeParse,
      stripExtension: /\.(md|markdown)$/i,
    })
    expect(result.title).toBe('Untitled')
  })

  it('parse ném → lỗi nổi lên cho caller (không nuốt), không ghi trang nào', async () => {
    const workspaceDoc = new Y.Doc()
    const file = new File(['x'], 'hỏng.html', { type: 'text/html' })
    await expect(
      importFileAsNewPage({
        file,
        workspaceDoc,
        parse: () => {
          throw new Error('parser hỏng')
        },
        stripExtension: /\.html?$/i,
      }),
    ).rejects.toThrow('parser hỏng')
    expect(listPages(workspaceDoc)).toHaveLength(0)
  })
})
