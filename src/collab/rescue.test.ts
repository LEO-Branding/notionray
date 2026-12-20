import { beforeEach, describe, expect, it } from 'vitest'
import 'fake-indexeddb/auto'
import * as Y from 'yjs'
import { IndexeddbPersistence } from 'y-indexeddb'
import { collectRescueBundle, readDocFromIndexedDb } from './rescue'
import { upsertPageMeta } from './workspace'

const PAGE_ID = 'trang-can-cuu'

async function deleteDb(name: string): Promise<void> {
  await new Promise<void>((resolve) => {
    const req = indexedDB.deleteDatabase(name)
    req.onsuccess = () => resolve()
    req.onerror = () => resolve()
    req.onblocked = () => resolve()
  })
}

/**
 * Ghi dữ liệu vào IndexedDB bằng CHÍNH IndexeddbPersistence thật — không tự
 * dựng store bằng tay. Đây là điểm mấu chốt của bộ test này: rescue.ts đọc
 * layout nội bộ của y-indexeddb, nên dữ liệu mẫu phải do y-indexeddb tạo ra,
 * nếu không test sẽ chỉ chứng minh rescue.ts nhất quán với giả định của chính
 * nó.
 */
async function seedDoc(name: string, fill: (doc: Y.Doc) => void): Promise<void> {
  const doc = new Y.Doc()
  const persistence = new IndexeddbPersistence(`notion-test:${name}`, doc)
  await persistence.whenSynced
  const stored = new Promise<void>((resolve) => {
    // y-indexeddb ghi update trong handler 'update' của doc, qua một
    // transaction IndexedDB riêng. Chờ đúng transaction đó thay vì chờ mò một
    // khoảng thời gian — nếu không, seed có thể rỗng và mọi assertion phía sau
    // trở thành "đúng vì chẳng có gì cả".
    doc.once('update', () => setTimeout(resolve, 20))
  })
  fill(doc)
  await stored
  await persistence.destroy()
  doc.destroy()
}

beforeEach(async () => {
  await deleteDb('notion-test:workspace')
  await deleteDb(`notion-test:page:${PAGE_ID}`)
})

describe('cứu dữ liệu từ IndexedDB', () => {
  it('gom được cả metadata trang lẫn văn bản nội dung, kèm bản update khôi phục được', async () => {
    await seedDoc('workspace', (doc) => {
      upsertPageMeta(doc, {
        id: PAGE_ID,
        title: 'Ghi chú quan trọng',
        order: 0,
        createdAt: '2026-08-02T00:00:00.000Z',
      })
    })
    await seedDoc(`page:${PAGE_ID}`, (doc) => {
      const fragment = doc.getXmlFragment('document-store')
      const paragraph = new Y.XmlElement('paragraph')
      const text = new Y.XmlText()
      text.insert(0, 'nội dung cần cứu')
      paragraph.insert(0, [text])
      fragment.insert(0, [paragraph])
    })

    const bundle = await collectRescueBundle()

    expect(bundle.kind).toBe('notion-test-rescue')
    expect(bundle.pages).toEqual([
      { id: PAGE_ID, title: 'Ghi chú quan trọng', order: 0, createdAt: '2026-08-02T00:00:00.000Z' },
    ])
    const pageDoc = bundle.docs.find((d) => d.name === `page:${PAGE_ID}`)
    expect(pageDoc?.title).toBe('Ghi chú quan trọng')
    expect(pageDoc?.text).toBe('nội dung cần cứu')

    // Bản base64 phải khôi phục lại được nguyên trạng — đây mới là thứ dùng để
    // dựng lại dữ liệu, `text` chỉ để người dùng đọc ngay.
    const restored = new Y.Doc()
    Y.applyUpdate(restored, Uint8Array.from(atob(pageDoc!.updateBase64), (c) => c.charCodeAt(0)))
    expect(restored.getXmlFragment('document-store').toArray()).toHaveLength(1)
  })

  it('không ghi gì vào database đang cứu — số update trong store giữ nguyên sau khi gom', async () => {
    await seedDoc(`page:${PAGE_ID}`, (doc) => {
      const fragment = doc.getXmlFragment('document-store')
      const text = new Y.XmlText()
      text.insert(0, 'chỉ đọc thôi')
      fragment.insert(0, [text])
    })
    const countUpdates = async (): Promise<number> => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open(`notion-test:page:${PAGE_ID}`)
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
      })
      const n = await new Promise<number>((resolve, reject) => {
        const req = db.transaction('updates', 'readonly').objectStore('updates').count()
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
      })
      db.close()
      return n
    }

    const before = await countUpdates()
    await collectRescueBundle()
    expect(await countUpdates()).toBe(before)
  })

  it('doc không tồn tại → trả null, không ném', async () => {
    expect(await readDocFromIndexedDb('page:khong-he-co')).toBeNull()
  })
})
