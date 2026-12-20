import { beforeEach, describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import { docCay, xoaCacheCay, type NguonCay } from './publicTreeCache.js'

/** Workspace doc tối giản: một trang mỗi id, không cha con. */
function bytesCay(ids: string[]): Uint8Array {
  const doc = new Y.Doc()
  const map = doc.getMap('pages')
  for (const id of ids) {
    const entry = new Y.Map<unknown>()
    entry.set('title', `Trang ${id}`)
    entry.set('order', 0)
    entry.set('createdAt', '2026-08-08T00:00:00.000Z')
    map.set(id, entry)
  }
  return Y.encodeStateAsUpdate(doc)
}

/** Nguồn đếm được số lần thật sự kéo blob — thứ mà cache sinh ra để tránh. */
function nguon(khoiTao: Record<string, { moc: number; ids: string[] }> = {}) {
  const doc = new Map(Object.entries(khoiTao))
  let demFetch = 0
  let demMoc = 0
  const db: NguonCay = {
    async fetchDocument(name) {
      demFetch += 1
      const d = doc.get(name)
      return d === undefined ? null : bytesCay(d.ids)
    },
    async fetchDocumentUpdatedAt(name) {
      demMoc += 1
      const d = doc.get(name)
      return d === undefined ? null : new Date(d.moc)
    },
  }
  return {
    db,
    doc,
    demFetch: () => demFetch,
    demMoc: () => demMoc,
  }
}

beforeEach(() => xoaCacheCay())

describe('docCay — cache cây theo updated_at', () => {
  it('gọi hai lần với cùng updated_at → chỉ decode một lần', async () => {
    const n = nguon({ 'leo/workspace': { moc: 1000, ids: ['a', 'b'] } })
    const mot = await docCay(n.db, 'leo/workspace')
    const hai = await docCay(n.db, 'leo/workspace')
    expect([...mot.keys()].sort()).toEqual(['a', 'b'])
    expect(hai).toBe(mot) // cùng tham chiếu ⇒ không dựng lại
    expect(n.demFetch()).toBe(1)
    // Mốc vẫn được hỏi mỗi lần — đó là cái giá (rẻ) để không có cửa sổ lệch.
    expect(n.demMoc()).toBe(2)
  })

  // Ràng buộc SỐNG CÒN của tính năng: mất quyền phải có hiệu lực ngay ở request
  // kế tiếp. Cache theo thời gian sẽ vi phạm; cache theo updated_at thì không.
  it('doc đổi → updated_at đổi → cây được dựng lại ngay lần gọi kế tiếp', async () => {
    const n = nguon({ 'leo/workspace': { moc: 1000, ids: ['a'] } })
    expect([...(await docCay(n.db, 'leo/workspace')).keys()]).toEqual(['a'])
    n.doc.set('leo/workspace', { moc: 2000, ids: ['a', 'b'] })
    expect([...(await docCay(n.db, 'leo/workspace')).keys()].sort()).toEqual(['a', 'b'])
    expect(n.demFetch()).toBe(2)
  })

  it('doc biến mất → trả cây rỗng và KHÔNG giữ lại bản cũ', async () => {
    const n = nguon({ 'leo/workspace': { moc: 1000, ids: ['a'] } })
    expect((await docCay(n.db, 'leo/workspace')).size).toBe(1)
    n.doc.delete('leo/workspace')
    expect((await docCay(n.db, 'leo/workspace')).size).toBe(0)
    // Doc quay lại (khôi phục từ snapshot) → phải đọc lại, không dùng bản đã xoá.
    n.doc.set('leo/workspace', { moc: 3000, ids: ['z'] })
    expect([...(await docCay(n.db, 'leo/workspace')).keys()]).toEqual(['z'])
  })

  it('nhiều workspace khác nhau không lẫn cây của nhau', async () => {
    const n = nguon({
      'leo/workspace': { moc: 1, ids: ['cua-leo'] },
      'mai/workspace': { moc: 1, ids: ['cua-mai'] },
    })
    expect([...(await docCay(n.db, 'leo/workspace')).keys()]).toEqual(['cua-leo'])
    expect([...(await docCay(n.db, 'mai/workspace')).keys()]).toEqual(['cua-mai'])
    expect([...(await docCay(n.db, 'leo/workspace')).keys()]).toEqual(['cua-leo'])
  })

  // Bộ nhớ này do request KHÔNG auth điều khiển: không có trần thì gọi lần lượt
  // nhiều slug là bơm cache phình mãi.
  it('vượt trần số mục → mục lâu không dùng nhất bị loại, mục mới vẫn đúng', async () => {
    const khoiTao: Record<string, { moc: number; ids: string[] }> = {}
    for (let i = 0; i < 70; i += 1) khoiTao[`o${i}/workspace`] = { moc: 1, ids: [`p${i}`] }
    const n = nguon(khoiTao)
    for (let i = 0; i < 70; i += 1) await docCay(n.db, `o${i}/workspace`)
    expect(n.demFetch()).toBe(70)
    // Mục mới nhất còn trong cache → không fetch thêm.
    await docCay(n.db, 'o69/workspace')
    expect(n.demFetch()).toBe(70)
    // Mục đầu tiên đã bị loại → phải fetch lại, và vẫn trả đúng cây của nó.
    expect([...(await docCay(n.db, 'o0/workspace')).keys()]).toEqual(['p0'])
    expect(n.demFetch()).toBe(71)
  })
})
