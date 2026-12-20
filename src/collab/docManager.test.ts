import { describe, it, expect, beforeEach, vi } from 'vitest'
import 'fake-indexeddb/auto' // vá indexedDB toàn cục cho jsdom

vi.mock('@hocuspocus/provider', () => ({
  HocuspocusProviderWebsocket: class {
    on() {}
    disconnect() {}
    destroy() {}
  },
  HocuspocusProvider: class {
    opts: Record<string, unknown>
    attached = false
    destroyed = false
    detached = false
    constructor(opts: Record<string, unknown>) {
      this.opts = opts
    }
    attach() {
      this.attached = true
    }
    detach() {
      this.attached = false
      this.detached = true
    }
    destroy() {
      this.destroyed = true
    }
  },
}))

import { choDocGhiXong, choGhiLenMayChu, openDoc, openedDocCountForTest } from './docManager'
import { resetConnectionForTest, getConnectionStatus, onQuaTran } from './connection'
import { updateSyncSettings } from '../sync/syncStore'

beforeEach(() => {
  localStorage.clear()
  resetConnectionForTest()
})

describe('docManager', () => {
  it('không có key: mở doc chỉ IndexedDB, provider null, whenLoaded resolve', async () => {
    const h = openDoc('page:x1')
    expect(h.provider).toBeNull()
    await h.whenLoaded
    h.doc.getMap('m').set('a', 1)
    h.release()
    expect(openedDocCountForTest()).toBe(0)
  })
  it('có key: tạo provider gắn token + document + name', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:abc' })
    const h = openDoc('page:x2')
    expect(h.provider).not.toBeNull()
    const opts = (h.provider as unknown as { opts: Record<string, unknown> }).opts
    // Tên TRÊN DÂY mang chủ sở hữu (lấy từ chính API key) — server định tuyến
    // tài liệu theo tên, nên đây là chỗ duy nhất tách được dữ liệu giữa hai
    // tài khoản. Tên cục bộ truyền vào openDoc vẫn là 'page:x2'.
    expect(opts.name).toBe('leo/page:x2')
    expect(opts.token).toBe('nk:leo:abc')
    expect(opts.document).toBe(h.doc)
    h.release()
  })
  it('ref-count: mở 2 lần cùng tên → cùng instance; release đủ 2 lần mới đóng', () => {
    const a = openDoc('page:x3')
    const b = openDoc('page:x3')
    expect(a.doc).toBe(b.doc)
    a.release()
    expect(openedDocCountForTest()).toBe(1)
    b.release()
    expect(openedDocCountForTest()).toBe(0)
  })
  it('provider nhận onAuthenticationFailed — lý do khác trần thì trạng thái thành unauthorized', async () => {
    // Khe hở nằm ở chỗ NỐI hai tầng: sự kiện từ chối phát trên provider, còn
    // trạng thái hiển thị đọc từ socket. Test này khoá đúng sợi dây đó.
    updateSyncSettings({ apiKey: 'nk:leo:abc' })
    const h = openDoc('page:tuchoi')
    const opts = (h.provider as unknown as { opts: Record<string, unknown> }).opts
    expect(typeof opts.onAuthenticationFailed).toBe('function')
    // Hocuspocus rơi về hằng số "permission-denied" khi server ném `Error`
    // trần (không có field `.reason`) — xem `server/src/collab.ts`.
    ;(opts.onAuthenticationFailed as (d: { reason: string }) => void)({ reason: 'permission-denied' })
    expect(getConnectionStatus()).toBe('unauthorized')
    h.release()
  })

  it('reason "loi_may_chu" (server lỗi DB tạm khi mở doc) → KHÔNG đánh dấu unauthorized (khoá vẫn tốt), chỉ console.error + detach doc đó', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:abc' })
    const h = openDoc('page:dbloi')
    const opts = (h.provider as unknown as { opts: Record<string, unknown> }).opts
    const detach = vi.spyOn(h.provider as NonNullable<typeof h.provider>, 'detach')
    const loiError = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      ;(opts.onAuthenticationFailed as (d: { reason: string }) => void)({ reason: 'loi_may_chu' })
      expect(getConnectionStatus()).not.toBe('unauthorized')
      expect(detach).toHaveBeenCalledTimes(1)
      expect(loiError).toHaveBeenCalledTimes(1)
    } finally {
      loiError.mockRestore()
      h.release()
    }
  })

  it('provider nhận onAuthenticationFailed với reason "qua_tran_trang" — KHÔNG đổi status socket, chỉ báo qua onQuaTran', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:abc' })
    const h = openDoc('page:qua-tran')
    const opts = (h.provider as unknown as { opts: Record<string, unknown> }).opts
    const nhan: string[] = []
    const huy = onQuaTran((docName) => nhan.push(docName))
    ;(opts.onAuthenticationFailed as (d: { reason: string }) => void)({ reason: 'qua_tran_trang' })
    // Khoá vẫn tốt — chỉ MỘT doc bị từ chối, không phải cả socket.
    expect(getConnectionStatus()).not.toBe('unauthorized')
    expect(nhan).toEqual(['page:qua-tran'])
    huy()
    h.release()
  })

  // `HocuspocusProvider.send()` (thư viện)
  // chỉ kiểm `_isAttached`, KHÔNG kiểm `isAuthenticated` — nếu provider bị từ
  // chối vẫn còn attach, mọi sửa Y.Doc tiếp theo trên NÓ vẫn gửi Update message
  // qua socket dùng chung; server xếp vào hàng đợi chưa xác thực, vượt trần thì
  // TERMINATE cả kết nối, mất đồng bộ toàn tài khoản (không riêng trang này).
  // Ca này ĐỎ trước khi thêm `open.get(name)?.handle.provider?.detach()` ở
  // docManager.ts (fake provider không có detach() gọi tới → TypeError; sau khi
  // thêm cả detach() lẫn lời gọi, ca xanh và khẳng định đúng provider bị gỡ).
  it('reason "qua_tran_trang" → gỡ (detach) ĐÚNG provider của doc đó khỏi socket dùng chung', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:abc' })
    const h = openDoc('page:qua-tran-detach')
    const opts = (h.provider as unknown as { opts: Record<string, unknown> }).opts
    ;(opts.onAuthenticationFailed as (d: { reason: string }) => void)({ reason: 'qua_tran_trang' })
    expect((h.provider as unknown as { detached: boolean; attached: boolean }).detached).toBe(true)
    expect((h.provider as unknown as { detached: boolean; attached: boolean }).attached).toBe(false)
    h.release()
  })
})

describe('choDocGhiXong', () => {
  it('không có doc mở → resolve ngay', async () => {
    await expect(choDocGhiXong(500)).resolves.toBeUndefined()
  })

  it('doc chỉ IndexedDB: chờ giao dịch ghi của lần sửa hoàn tất trước khi resolve', async () => {
    const h = openDoc('page:cho-idb')
    await h.whenLoaded
    // Capture the readwrite transaction y-indexeddb opens for the edit itself.
    const ghi: { mode: string; xong: boolean }[] = []
    const goc = IDBDatabase.prototype.transaction
    const spy = vi.spyOn(IDBDatabase.prototype, 'transaction').mockImplementation(function (this: IDBDatabase, ...a: Parameters<typeof goc>) {
      const tx = goc.apply(this, a)
      if (tx.mode === 'readwrite') {
        const m = { mode: tx.mode, xong: false }
        tx.addEventListener('complete', () => { m.xong = true })
        ghi.push(m)
      }
      return tx
    })
    try {
      h.doc.getMap('m').set('a', 1)
      expect(ghi.length).toBeGreaterThan(0)
      expect(ghi.every((m) => m.xong)).toBe(false) // still in flight
      await choDocGhiXong(1000)
      expect(ghi.every((m) => m.xong)).toBe(true)
    } finally {
      spy.mockRestore()
      h.release()
    }
  })

  it('provider đã xác thực còn thay đổi chưa đồng bộ → chờ tới khi về 0', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:abc' })
    const h = openDoc('page:cho-ws')
    const p = h.provider as unknown as { isAuthenticated: boolean; unsyncedChanges: number }
    p.isAuthenticated = true
    p.unsyncedChanges = 2
    let xong = false
    const cho = choDocGhiXong(2000).then(() => { xong = true })
    await new Promise((r) => setTimeout(r, 120))
    expect(xong).toBe(false)
    p.unsyncedChanges = 0
    await cho
    expect(xong).toBe(true)
    h.release()
  })

  it('provider không bao giờ về 0 → thoát theo timeout, không treo', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:abc' })
    const h = openDoc('page:cho-ws-treo')
    const p = h.provider as unknown as { isAuthenticated: boolean; unsyncedChanges: number }
    p.isAuthenticated = true
    p.unsyncedChanges = 1
    const t0 = Date.now()
    await choDocGhiXong(150)
    expect(Date.now() - t0).toBeLessThan(1000)
    h.release()
  })
})

describe('choGhiLenMayChu', () => {
  const mk = (provider: unknown) => ({ name: 'x', doc: null, provider, whenLoaded: Promise.resolve(), release() {} }) as unknown as Parameters<typeof choGhiLenMayChu>[0][number]

  it('false when a handle has no provider (nothing to acknowledge)', async () => {
    await expect(choGhiLenMayChu([mk(null)], 100)).resolves.toBe(false)
  })
  it('true once synced, authenticated and nothing unsynced', async () => {
    const p = { synced: true, isAuthenticated: true, unsyncedChanges: 0 }
    await expect(choGhiLenMayChu([mk(p)], 500)).resolves.toBe(true)
  })
  it('false after the deadline while changes stay unsynced', async () => {
    vi.useFakeTimers()
    try {
      const p = { synced: true, isAuthenticated: true, unsyncedChanges: 1 }
      const kq = choGhiLenMayChu([mk(p)], 200)
      await vi.advanceTimersByTimeAsync(300)
      await expect(kq).resolves.toBe(false)
    } finally {
      vi.useRealTimers()
    }
  })
  it('false at the deadline while the provider is not authenticated', async () => {
    vi.useFakeTimers()
    try {
      const p = { synced: true, isAuthenticated: false, unsyncedChanges: 0 }
      const kq = choGhiLenMayChu([mk(p)], 200)
      await vi.advanceTimersByTimeAsync(300)
      await expect(kq).resolves.toBe(false)
    } finally {
      vi.useRealTimers()
    }
  })
  it('true when unsyncedChanges drops 1 -> 0 inside the wait loop', async () => {
    vi.useFakeTimers()
    try {
      const p = { synced: true, isAuthenticated: true, unsyncedChanges: 1 }
      const kq = choGhiLenMayChu([mk(p)], 1000)
      await vi.advanceTimersByTimeAsync(60)
      p.unsyncedChanges = 0
      await vi.advanceTimersByTimeAsync(60)
      await expect(kq).resolves.toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })
  it('false when only one of two handles acknowledges', async () => {
    vi.useFakeTimers()
    try {
      const ack = { synced: true, isAuthenticated: true, unsyncedChanges: 0 }
      const cho = { synced: true, isAuthenticated: true, unsyncedChanges: 2 }
      const kq = choGhiLenMayChu([mk(ack), mk(cho)], 200)
      await vi.advanceTimersByTimeAsync(300)
      await expect(kq).resolves.toBe(false)
    } finally {
      vi.useRealTimers()
    }
  })
})
