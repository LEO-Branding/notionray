// Test tích hợp: client THẬT (`docManager` + `connection`) nói chuyện với
// server Hocuspocus THẬT qua WebSocket của jsdom.
//
// WHY cần jsdom URL riêng: `collabWsUrl()` dựng URL từ `location.host`, nên
// phải ép URL của jsdom về đúng cổng server test thì socket mới trỏ đúng chỗ.
// @vitest-environment-options { "url": "http://127.0.0.1:18790" }
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import 'fake-indexeddb/auto' // vá indexedDB toàn cục cho jsdom
import * as Y from 'yjs'
import { HocuspocusProvider, HocuspocusProviderWebsocket } from '@hocuspocus/provider'
import { createCollabServer } from '../../server/src/collab'
import type { DocumentStore } from '../../server/src/db'
import { openDoc } from './docManager'
import { collabWsUrl, resetConnectionForTest } from './connection'
import { updateSyncSettings } from '../sync/syncStore'
import { listPages, upsertPageMeta } from './workspace'

const PORT = 18790

// DocumentStore trong RAM — `fetchDocument` trả null nghĩa là tài liệu HOÀN
// TOÀN MỚI, đúng kịch bản gây lỗi ngoài thực tế (Postgres chưa có row nào).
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

async function waitFor(label: string, cond: () => boolean, timeoutMs = 10_000): Promise<void> {
  const t0 = Date.now()
  while (!cond()) {
    if (Date.now() - t0 > timeoutMs) throw new Error(`quá hạn ${timeoutMs}ms khi chờ: ${label}`)
    await new Promise((r) => setTimeout(r, 50))
  }
}

function newPage(id: string) {
  return { id, title: 'Trang mới', order: 0, createdAt: new Date().toISOString() }
}

describe('docManager trên socket dùng chung (server thật)', () => {
  let server: ReturnType<typeof createCollabServer> | null = null
  let store = memStore()

  beforeEach(async () => {
    localStorage.clear()
    resetConnectionForTest()
    store = memStore()
    server = createCollabServer({ store, verifyToken: async () => 'leo', choPhepOrigin: () => true, port: PORT })
    await server.listen()
    updateSyncSettings({ apiKey: 'nk:leo:abc' })
  })

  afterEach(async () => {
    resetConnectionForTest()
    await server?.destroy()
    server = null
  })

  it('mở một lần rồi ghi: server nhận và lưu doc mới', async () => {
    const h = openDoc('workspace')
    await waitFor('provider synced', () => h.provider?.synced === true)
    upsertPageMeta(h.doc, newPage('p1'))
    await waitFor('store nhận leo/workspace', () => (store.map.get('leo/workspace')?.length ?? 0) > 0)
    expect(store.map.get('leo/workspace')).toBeDefined()
    h.release()
  })

  // Tái lập lỗi thật: React 18 StrictMode double-invoke effect ở lần mount đầu
  // (mount → cleanup → mount lại, ĐỒNG BỘ) làm ref-count của `openDoc` về 0 rồi
  // lên lại 1 trong khi socket dùng chung MỚI ĐANG connecting.
  it('mở → nhả → mở lại lúc socket đang connecting: doc mới vẫn ghi được lên server', async () => {
    const first = openDoc('workspace')
    first.release()
    const second = openDoc('workspace')

    await waitFor('provider synced', () => second.provider?.synced === true)
    upsertPageMeta(second.doc, newPage('p1'))
    await waitFor('store nhận leo/workspace', () => (store.map.get('leo/workspace')?.length ?? 0) > 0)
    expect(store.map.get('leo/workspace')).toBeDefined()
    second.release()
  })

  // Kịch bản "tab B": một client thứ hai, socket RIÊNG, phải thấy trang mới mà
  // client thứ nhất tạo ra ngay sau vòng mount/unmount/mount ở trên.
  it('client thứ hai nhận được trang mới sau khi client đầu remount', async () => {
    const first = openDoc('workspace')
    first.release()
    const second = openDoc('workspace')
    await waitFor('provider synced', () => second.provider?.synced === true)
    upsertPageMeta(second.doc, newPage('p1'))

    const otherDoc = new Y.Doc()
    const otherSocket = new HocuspocusProviderWebsocket({ url: collabWsUrl() })
    const otherProvider = new HocuspocusProvider({
      websocketProvider: otherSocket,
      name: 'leo/workspace',
      document: otherDoc,
      token: 'nk:leo:abc',
      sessionAwareness: true,
    })
    otherProvider.attach()
    try {
      await waitFor('client thứ hai thấy trang p1', () => listPages(otherDoc).some((p) => p.id === 'p1'))
      expect(listPages(otherDoc).map((p) => p.id)).toEqual(['p1'])
    } finally {
      otherProvider.destroy()
      otherSocket.destroy()
      second.release()
    }
  })
})
