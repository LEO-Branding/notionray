import { describe, it, expect, beforeEach, vi } from 'vitest'
import 'fake-indexeddb/auto'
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

// migrateLegacyAppend thất bại giữa chừng (mất mạng, IndexedDB lỗi) rồi
// người dùng bấm lại "Chuyển ngay" hoặc tải lại trang. Nếu marker
// `migratedFrom` đặt TRƯỚC vòng ghi thì (a) tải lại trang →
// banner biến mất vĩnh viễn, trang chưa ghi bị bỏ sót không đường cứu; (b) bấm
// lại → trang đã ghi ở lượt trước bị coi là "id đang bị chiếm" và được cấp id
// MỚI → nhân đôi. File riêng vì cần mock openDoc theo tên để chèn lỗi giữa
// chừng — không đụng vào suite migrateLegacy.test.ts đang dùng docManager thật.
const hoisted = vi.hoisted(() => ({ failDocNames: new Set<string>() }))
vi.mock('./docManager', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./docManager')>()
  return {
    ...actual,
    openDoc: (name: string) => {
      if (hoisted.failDocNames.has(name)) throw new Error(`giả lập lỗi mở doc ${name}`)
      return actual.openDoc(name)
    },
  }
})

import * as Y from 'yjs'
import { migrateLegacyAppend, hasUnmigratedLegacy } from './migrateLegacy'
import { listPages, upsertPageMeta, getMigratedFrom, getLegacyAppendedIds } from './workspace'
import { resetConnectionForTest } from './connection'
import { openDoc } from './docManager'
import { fragmentToBlocks } from './conversion'
import { STORAGE_KEY, CURRENT_VERSION } from '../persistence/storage'
import type { CollabDoc } from './docManager'

beforeEach(() => {
  localStorage.clear()
  resetConnectionForTest()
  hoisted.failDocNames = new Set()
})

function fakeWorkspace(doc: Y.Doc): CollabDoc {
  return { name: 'workspace', doc, provider: null, whenLoaded: Promise.resolve(), release() {} }
}

const paragraph = (text: string) => ({
  id: crypto.randomUUID(),
  type: 'paragraph',
  props: {},
  content: [{ type: 'text', text, styles: {} }],
  children: [],
})

const legacyState = {
  version: CURRENT_VERSION,
  activePageId: 'lp1',
  pages: [
    { id: 'lp1', title: 'Trang cũ 1', blocks: [paragraph('nội dung cũ 1')] },
    { id: 'lp2', title: 'Trang cũ 2', blocks: [paragraph('nội dung cũ 2')] },
  ],
}

describe('migrateLegacyAppend — thất bại giữa chừng rồi thử lại', () => {
  it('marker CHƯA đặt khi lỗi (banner còn hiện lại); retry chỉ ghi phần thiếu, không nhân đôi', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(legacyState))
    const doc = new Y.Doc()
    upsertPageMeta(doc, { id: 'x', title: 'Đang dùng', order: 0, createdAt: '' })

    // Lượt 1: trang lp1 ghi xong, trang lp2 chết giữa chừng
    hoisted.failDocNames = new Set(['page:lp2'])
    await expect(migrateLegacyAppend(fakeWorkspace(doc))).rejects.toThrow()
    expect(listPages(doc).map((p) => p.id).sort()).toEqual(['lp1', 'x'])
    // Marker chưa đặt → sau khi tải lại trang, hasUnmigratedLegacy vẫn true và
    // banner hiện lại — dữ liệu chưa chuyển KHÔNG bị bỏ sót vĩnh viễn.
    expect(getMigratedFrom(doc)).toBeNull()
    expect(hasUnmigratedLegacy(fakeWorkspace(doc))).toBe(true)

    // Lượt 2 (hết lỗi): chỉ ghi lp2 còn thiếu, KHÔNG cấp id mới cho lp1
    hoisted.failDocNames = new Set()
    const n = await migrateLegacyAppend(fakeWorkspace(doc))
    expect(n).toBe(1)
    const pages = listPages(doc)
    expect(pages).toHaveLength(3)
    expect(pages.filter((p) => p.title === 'Trang cũ 1')).toHaveLength(1) // không nhân đôi
    expect(pages.some((p) => p.id === 'lp2')).toBe(true)
    expect(getMigratedFrom(doc)).toBe('local-storage-append')
    // Xong trọn vẹn thì các key đánh dấu tạm được dọn — marker migratedFrom
    // mới là chốt chặn lâu dài, không cần N key boolean sống mãi trong meta.
    expect(getLegacyAppendedIds(doc).size).toBe(0)

    // Nội dung lp1 cũng không bị ghi lặp trong fragment của chính nó
    const h = openDoc('page:lp1')
    await h.whenLoaded
    const blocks = fragmentToBlocks(h.doc.getXmlFragment('document-store'))
    h.release()
    expect(blocks).toHaveLength(1)
  })

  // 2 lời gọi chồng nhau — double-click, StrictMode, hay 2
  // tab (tab thật đi thêm qua Web Locks, jsdom rơi về khoá in-process). Nguy
  // hiểm nhất là legacy id KHÔNG hợp lệ: mỗi lượt chạy tự createId() ngẫu nhiên
  // riêng → 2 trang trùng nội dung tồn tại vĩnh viễn, không ai biết.
  it('2 lời gọi chồng nhau dùng chung một lượt chạy — không nhân đôi kể cả khi id legacy không hợp lệ', async () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        version: CURRENT_VERSION,
        activePageId: null,
        pages: [{ id: 'id không hợp lệ!', title: 'Trang lạ', blocks: [paragraph('x')] }],
      }),
    )
    const doc = new Y.Doc()
    upsertPageMeta(doc, { id: 'x', title: 'Đang dùng', order: 0, createdAt: '' })
    const ws = fakeWorkspace(doc)
    const [n1, n2] = await Promise.all([migrateLegacyAppend(ws), migrateLegacyAppend(ws)])
    expect(n1).toBe(1)
    expect(n2).toBe(1)
    expect(listPages(doc).filter((p) => p.title === 'Trang lạ')).toHaveLength(1)
  })
})
