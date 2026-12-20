import { describe, it, expect } from 'vitest'
import * as Y from 'yjs'
import type { Db, DocumentRow } from './db.js'
import { liveDocNames, livePageDocNames, runOrphanGc } from './orphanGc.js'

/** State workspace THẬT (Y.Doc + encodeStateAsUpdate), không phải byte giả. */
function workspaceState(pageIds: string[]): Uint8Array {
  const doc = new Y.Doc()
  const pages = doc.getMap('pages')
  doc.transact(() => {
    for (const id of pageIds) {
      const entry = new Y.Map<unknown>()
      entry.set('title', `Trang ${id}`)
      entry.set('order', 0)
      entry.set('createdAt', '2026-08-01T00:00:00.000Z')
      pages.set(id, entry)
    }
  })
  const update = Y.encodeStateAsUpdate(doc)
  doc.destroy()
  return update
}

interface FakeOpts {
  /** state workspace theo từng chủ sở hữu; thiếu tên = chưa có workspace doc */
  workspaces: Record<string, Uint8Array>
  documents: DocumentRow[]
}

function fakeDb(opts: FakeOpts): { db: Db; deleted: string[] } {
  const deleted: string[] = []
  const db = {
    async fetchDocument(name: string) {
      if (name.endsWith('/workspace')) {
        return opts.workspaces[name.slice(0, -'/workspace'.length)] ?? null
      }
      return new Uint8Array([1])
    },
    async listDocuments() {
      return opts.documents
    },
    async deleteDocumentWithSnapshots(name: string) {
      deleted.push(name)
    },
  } as unknown as Db
  return { db, deleted }
}

const NOW = new Date('2026-09-01T00:00:00Z')
const truoc = (ngay: number): Date => new Date(NOW.getTime() - ngay * 24 * 60 * 60 * 1000)

describe('livePageDocNames', () => {
  it('đọc được id trang từ state CRDT của workspace, kèm tiền tố chủ sở hữu', () => {
    expect(livePageDocNames('leo', workspaceState(['a', 'b'])).sort()).toEqual(['leo/page:a', 'leo/page:b'])
  })

  it('workspace rỗng → không trang nào', () => {
    expect(livePageDocNames('leo', workspaceState([]))).toEqual([])
  })
})

describe('liveDocNames', () => {
  it('trả null khi chưa có workspace doc — KHÔNG phải tập rỗng', async () => {
    const { db } = fakeDb({ workspaces: {}, documents: [] })
    expect(await liveDocNames(db, 'leo')).toBeNull()
  })

  it('luôn kể cả chính doc workspace', async () => {
    const { db } = fakeDb({ workspaces: { leo: workspaceState(['a']) }, documents: [] })
    expect(await liveDocNames(db, 'leo')).toEqual(new Set(['leo/workspace', 'leo/page:a']))
  })
})

describe('runOrphanGc', () => {
  it('xoá doc không còn trong workspace và đã quá grace period', async () => {
    const { db, deleted } = fakeDb({
      workspaces: { leo: workspaceState(['con-song']) },
      documents: [
        { name: 'leo/workspace', updatedAt: truoc(100) },
        { name: 'leo/page:con-song', updatedAt: truoc(100) },
        { name: 'leo/page:da-xoa-lau', updatedAt: truoc(45) },
      ],
    })
    expect(await runOrphanGc(db, NOW)).toEqual(['leo/page:da-xoa-lau'])
    expect(deleted).toEqual(['leo/page:da-xoa-lau'])
  })

  it('doc mồ côi nhưng còn trong grace period thì để yên (Hoàn tác/khôi phục còn dùng)', async () => {
    const { db, deleted } = fakeDb({
      workspaces: { leo: workspaceState([]) },
      documents: [{ name: 'leo/page:vua-xoa', updatedAt: truoc(3) }],
    })
    expect(await runOrphanGc(db, NOW)).toEqual([])
    expect(deleted).toEqual([])
  })

  it('trang vừa tạo chưa kịp vào workspace KHÔNG bị coi là rác', async () => {
    const { db, deleted } = fakeDb({
      workspaces: { leo: workspaceState([]) },
      documents: [{ name: 'leo/page:vua-tao', updatedAt: NOW }],
    })
    await runOrphanGc(db, NOW)
    expect(deleted).toEqual([])
  })

  it('KHÔNG xoá gì khi không đọc được workspace — dù mọi doc trông như mồ côi', async () => {
    const { db, deleted } = fakeDb({
      workspaces: {},
      documents: [
        { name: 'leo/page:a', updatedAt: truoc(365) },
        { name: 'leo/page:b', updatedAt: truoc(365) },
      ],
    })
    expect(await runOrphanGc(db, NOW)).toEqual([])
    expect(deleted).toEqual([])
  })

  it('không bao giờ xoá chính doc workspace, kể cả khi nó cũ', async () => {
    const { db, deleted } = fakeDb({
      workspaces: { leo: workspaceState([]) },
      documents: [{ name: 'leo/workspace', updatedAt: truoc(999) }],
    })
    await runOrphanGc(db, NOW)
    expect(deleted).toEqual([])
  })

  it('mỗi chủ sở hữu xét theo workspace CỦA CHÍNH MÌNH — trang của mai không bị leo làm mồ côi', async () => {
    const { db, deleted } = fakeDb({
      workspaces: { leo: workspaceState(['cua-leo']), mai: workspaceState(['cua-mai']) },
      documents: [
        { name: 'leo/page:cua-leo', updatedAt: truoc(100) },
        { name: 'mai/page:cua-mai', updatedAt: truoc(100) },
        { name: 'mai/page:mai-da-xoa', updatedAt: truoc(100) },
      ],
    })
    expect(await runOrphanGc(db, NOW)).toEqual(['mai/page:mai-da-xoa'])
    // Assert cả DANH SÁCH TRẢ VỀ lẫn thứ THỰC SỰ bị xoá: giá trị trả về chỉ
    // là lời khai của hàm, `deleted` mới là dấu chân nó để lại trên fake db.
    // Hai cái lệch nhau đúng là hình dạng của lỗi tệ nhất ở đây — báo xoá
    // trang A mà xoá trang B của chủ khác.
    expect(deleted).toEqual(['mai/page:mai-da-xoa'])
  })

  it('chủ sở hữu không đọc được workspace thì doc của họ được để yên, không kéo theo chủ khác', async () => {
    const { db, deleted } = fakeDb({
      workspaces: { leo: workspaceState([]) },
      documents: [
        { name: 'leo/page:leo-mo-coi', updatedAt: truoc(100) },
        { name: 'mai/page:khong-ro', updatedAt: truoc(100) },
      ],
    })
    expect(await runOrphanGc(db, NOW)).toEqual(['leo/page:leo-mo-coi'])
    expect(deleted).not.toContain('mai/page:khong-ro')
  })

  it('doc tên cũ chưa migrate (không có chủ) luôn được bỏ qua', async () => {
    const { db, deleted } = fakeDb({
      workspaces: { leo: workspaceState([]) },
      documents: [
        { name: 'page:chua-migrate', updatedAt: truoc(365) },
        { name: 'workspace', updatedAt: truoc(365) },
      ],
    })
    expect(await runOrphanGc(db, NOW)).toEqual([])
    expect(deleted).toEqual([])
  })
})
