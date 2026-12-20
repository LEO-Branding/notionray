import { describe, it, expect, vi } from 'vitest'
import * as Y from 'yjs'
import { hourlySlotName, dailySlotName, runSnapshotRotation, startSnapshotJob, HOURLY_KEEP, DAILY_KEEP, SNAPSHOT_INTERVAL_MS } from './snapshotJob.js'
import type { Db } from './db.js'

/** State workspace THẬT chứa đúng các trang truyền vào. */
function workspaceState(pageIds: string[]): Uint8Array {
  const doc = new Y.Doc()
  doc.transact(() => {
    for (const id of pageIds) {
      const entry = new Y.Map<unknown>()
      entry.set('title', id)
      entry.set('order', 0)
      entry.set('createdAt', '2026-08-01T00:00:00.000Z')
      doc.getMap('pages').set(id, entry)
    }
  })
  const update = Y.encodeStateAsUpdate(doc)
  doc.destroy()
  return update
}

function fakeDb(docNames: string[], workspaces: Record<string, Uint8Array>): { db: Db; calls: string[] } {
  const calls: string[] = []
  const db = {
    async listDocumentNames() {
      return docNames
    },
    async fetchDocument(name: string) {
      if (name.endsWith('/workspace')) return workspaces[name.slice(0, -'/workspace'.length)] ?? null
      return new Uint8Array([1])
    },
    async insertSnapshotIfMissing(docName: string, kind: string, name: string) {
      calls.push(`ins:${kind}:${name}:${docName}`)
    },
    async pruneSnapshots(kind: string, keep: number) {
      calls.push(`prune:${kind}:${keep}`)
    },
  } as unknown as Db
  return { db, calls }
}

/** Fake tối thiểu cho `startSnapshotJob`: không doc nào → runSnapshotRotation + runOrphanGc no-op êm. */
function fakeDbChoJob(): Db {
  return {
    async listDocumentNames() { return [] },
    async listDocuments() { return [] },
    async fetchDocument() { return null },
    async insertSnapshotIfMissing() {},
    async pruneSnapshots() {},
  } as unknown as Db
}

describe('tên slot', () => {
  it('hourly/daily theo UTC', () => {
    const t = new Date('2026-08-01T14:35:07Z')
    expect(hourlySlotName(t)).toBe('2026-08-01T14')
    expect(dailySlotName(t)).toBe('2026-08-01')
  })
})

describe('runSnapshotRotation', () => {
  const KHI = new Date('2026-08-01T14:05:00Z')

  it('chụp mọi document còn sống vào slot hourly + daily rồi prune đúng hạn mức', async () => {
    const { db, calls } = fakeDb(['leo/workspace', 'leo/page:a'], { leo: workspaceState(['a']) })
    await runSnapshotRotation(db, KHI)
    expect(calls).toEqual([
      'ins:hourly:2026-08-01T14:leo/workspace',
      'ins:daily:2026-08-01:leo/workspace',
      'ins:hourly:2026-08-01T14:leo/page:a',
      'ins:daily:2026-08-01:leo/page:a',
      `prune:hourly:${HOURLY_KEEP}`,
      `prune:daily:${DAILY_KEEP}`,
    ])
  })

  it('KHÔNG chụp thêm doc mồ côi — nội dung không đổi nữa, chụp tiếp chỉ nhân bản sao', async () => {
    const { db, calls } = fakeDb(['leo/workspace', 'leo/page:a', 'leo/page:da-xoa'], {
      leo: workspaceState(['a']),
    })
    await runSnapshotRotation(db, KHI)
    expect(calls.filter((c) => c.includes('page:da-xoa'))).toEqual([])
    expect(calls).toContain('ins:hourly:2026-08-01T14:leo/page:a')
  })

  it('không đọc được workspace của một chủ → vẫn chụp doc của chủ đó (thà thừa còn hơn mất bản lưu)', async () => {
    const { db, calls } = fakeDb(['leo/page:a', 'mai/page:b'], { leo: workspaceState(['a']) })
    await runSnapshotRotation(db, KHI)
    expect(calls).toContain('ins:hourly:2026-08-01T14:leo/page:a')
    expect(calls).toContain('ins:hourly:2026-08-01T14:mai/page:b')
  })

  it('doc tên cũ chưa migrate vẫn được chụp — không im lặng bỏ rơi dữ liệu chưa kịp đổi tên', async () => {
    const { db, calls } = fakeDb(['leo/workspace', 'page:chua-migrate'], { leo: workspaceState([]) })
    await runSnapshotRotation(db, KHI)
    expect(calls).toContain('ins:hourly:2026-08-01T14:page:chua-migrate')
  })
})

describe('startSnapshotJob', () => {
  it('startSnapshotJob chạy runFileGc sau runOrphanGc khi có bundle; bundle null → không chạy; lỗi fileGc không chặn tick sau', async () => {
    vi.useFakeTimers()
    const fileGc = await import('./fileGc.js')
    const spy = vi.spyOn(fileGc, 'runFileGc').mockResolvedValueOnce({ trangDaQuet: 0, trangLoi: 0, fileDaXoa: 0, byteDaXoa: 0 }).mockRejectedValueOnce(new Error('nổ'))
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    let chuyenDoi: unknown = null
    const stop = startSnapshotJob(fakeDbChoJob(), { layChuyenDoi: () => chuyenDoi as never, tran: { tepMbHeThong: 1024 } })
    await vi.advanceTimersByTimeAsync(SNAPSHOT_INTERVAL_MS)
    expect(spy).not.toHaveBeenCalled()
    chuyenDoi = {}
    await vi.advanceTimersByTimeAsync(SNAPSHOT_INTERVAL_MS)
    expect(spy).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(SNAPSHOT_INTERVAL_MS)
    expect(spy).toHaveBeenCalledTimes(2)
    expect(err).toHaveBeenCalled()
    stop()
    vi.useRealTimers()
  })
})
