// Test tích hợp: readPageBlocks với server Hocuspocus THẬT — tái lập lỗi thật
// `whenLoaded` (y-indexeddb) chỉ đảm bảo đã đọc xong bản
// CỤC BỘ, gần như tức thì kể cả khi doc chưa từng mở trên máy này. Trên máy
// đó, không chờ thêm đồng bộ với server thì Xuất JSON/tìm kiếm âm thầm ra
// `blocks: []` dù server đang có nội dung thật.
//
// WHY cần jsdom URL riêng: `collabWsUrl()` dựng URL từ `location.host`, nên
// phải ép URL của jsdom về đúng cổng server test thì socket mới trỏ đúng chỗ.
// @vitest-environment-options { "url": "http://127.0.0.1:18791" }
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import 'fake-indexeddb/auto' // vá indexedDB toàn cục cho jsdom
import * as Y from 'yjs'
import { createCollabServer } from '../../server/src/collab'
import type { DocumentStore } from '../../server/src/db'
import { readPageBlocks, blocksPlainText } from './exportImport'
import { blocksIntoFragment } from './conversion'
import { resetConnectionForTest } from './connection'
import { updateSyncSettings } from '../sync/syncStore'
import type { Block } from '../models/types'

const PORT = 18791

// DocumentStore trong RAM — cùng khuôn với docManagerRemount.test.ts
function memStore(): DocumentStore & { map: Map<string, Uint8Array> } {
  const map = new Map<string, Uint8Array>()
  return {
    map,
    async fetchDocument(name) {
      return map.get(name) ?? null
    },
    async storeDocument(name, data) {
      map.set(name, data)
    },
  }
}

const paragraph = (text: string): Block =>
  ({
    id: crypto.randomUUID(),
    type: 'paragraph',
    props: {},
    content: [{ type: 'text', text, styles: {} }],
    children: [],
  }) as unknown as Block

describe('readPageBlocks trên socket dùng chung (server thật)', () => {
  let server: ReturnType<typeof createCollabServer> | null = null
  let store = memStore()

  beforeEach(() => {
    localStorage.clear()
    resetConnectionForTest()
    store = memStore()
  })

  afterEach(async () => {
    resetConnectionForTest()
    await server?.destroy()
    server = null
  })

  it('doc CÓ trên server, máy này CHƯA từng mở (IndexedDB local rỗng) — vẫn trả đủ blocks', async () => {
    server = createCollabServer({ store, verifyToken: async () => 'leo', choPhepOrigin: () => true, port: PORT })
    await server.listen()
    updateSyncSettings({ apiKey: 'nk:leo:abc' })

    // Seed nội dung server TRỰC TIẾP vào store (không qua client) — mô phỏng
    // đúng kịch bản gây lỗi thật: trang có nội dung trên server, nhưng chính
    // máy đang đọc chưa từng mở nó nên IndexedDB cục bộ hoàn toàn rỗng.
    const seedDoc = new Y.Doc()
    blocksIntoFragment([paragraph('nội dung từ server')], seedDoc.getXmlFragment('document-store'))
    store.map.set('leo/page:p1', Y.encodeStateAsUpdate(seedDoc))

    const blocks = await readPageBlocks('p1')
    expect(blocksPlainText(blocks)).toContain('nội dung từ server')
  })

  it('provider KHÔNG BAO GIỜ synced (server không chạy) — throw thay vì trả blocks rỗng im lặng', async () => {
    // KHÔNG khởi động server ở test này — socket sẽ không bao giờ kết nối
    // được, 'synced' không bao giờ bắn, tái lập đúng "server không chạy / token
    // sai". timeoutMs=300 để test nhanh, không phải chờ đủ READ_SYNC_WAIT_MS thật.
    updateSyncSettings({ apiKey: 'nk:leo:abc' })
    await expect(readPageBlocks('p2', 300)).rejects.toThrow('Chưa tải được nội dung trang từ server')
  }, 10_000)
})
