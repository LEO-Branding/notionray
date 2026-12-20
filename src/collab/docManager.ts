import * as Y from 'yjs'
import { IndexeddbPersistence } from 'y-indexeddb'
import { HocuspocusProvider } from '@hocuspocus/provider'
import { getApiToken, getCollabSocket, getKeyOwner, markQuaTran, markUnauthorized } from './connection'

export interface CollabDoc {
  name: string
  doc: Y.Doc
  provider: HocuspocusProvider | null
  whenLoaded: Promise<void>
  release(): void
}

interface Entry {
  handle: Omit<CollabDoc, 'release'>
  refs: number
  indexeddb: IndexeddbPersistence
}

const open = new Map<string, Entry>()

export function openDoc(name: string): CollabDoc {
  let entry = open.get(name)
  if (entry === undefined) {
    const doc = new Y.Doc()
    // Mỗi Y.Doc đúng MỘT IndexeddbPersistence trong một tab (tránh duplicate update — issue y-indexeddb#25)
    const indexeddb = new IndexeddbPersistence(`notion-test:${name}`, doc)
    const whenLoaded = new Promise<void>((resolve) => {
      indexeddb.on('synced', () => resolve())
    })
    const socket = getCollabSocket()
    const owner = getKeyOwner()
    let provider: HocuspocusProvider | null = null
    // `owner === null` chỉ xảy ra khi không có API key hợp lệ — lúc đó
    // `getCollabSocket()` cũng trả null nên không có provider nào để dựng.
    if (socket !== null && owner !== null) {
      provider = new HocuspocusProvider({
        websocketProvider: socket,
        // Tên TRÊN DÂY mang chủ sở hữu; tên IndexedDB cục bộ giữ nguyên (một
        // profile trình duyệt phục vụ một tài khoản).
        name: `${owner}/${name}`,
        document: doc,
        token: getApiToken() ?? '',
        // BẮT BUỘC vì mọi doc dùng CHUNG một socket: mỗi provider được gắn một
        // sessionId riêng vào khoá định tuyến (`name\0sessionId`) thay vì dùng
        // trần `name`.
        //
        // WHY: khi một provider bị destroy lúc socket CHƯA open (React 18
        // StrictMode double-invoke effect mount đầu của `useWorkspace` làm
        // ref-count về 0 rồi lên lại 1 ngay trong cùng một nhịp), Hocuspocus
        // xếp message CLOSE của provider cũ vào `messageQueue` của socket.
        // Hàng đợi đó chỉ được xả ở frame ĐẦU TIÊN nhận về — tức SAU khi
        // provider MỚI cùng tên đã auth + sync xong. Server khoá connection
        // theo tên doc, nên CLOSE mồ côi đó giết đúng connection đang sống:
        // mọi update sau đó không bao giờ được áp dụng, `onChange`/
        // `onStoreDocument` không bao giờ chạy, tab khác không bao giờ thấy.
        // Có sessionId, CLOSE mồ côi chỉ trỏ tới session đã chết của provider
        // cũ và không đụng tới provider mới.
        sessionAwareness: true,
        // Server từ chối khoá → giao diện phải nói thật, và vòng reconnect phải
        // dừng. Nhận qua CONFIG chứ không `provider.on(...)`: cùng một API chính
        // thức (provider tự nối config này vào sự kiện 'authenticationFailed'),
        // nhưng config chỉ đọc trong constructor nên 18 file test đang mock
        // provider bằng `class { attach() {} destroy() {} }` không phải sửa.
        //
        // `reason === 'qua_tran_trang'` tách riêng: đó là "đã đủ trần số
        // trang", một lỗi VÔ HẠI với các doc khác (khoá vẫn tốt) — không được
        // đánh dấu cả socket là 'unauthorized' như mọi lý do từ chối còn lại.
        // Xem `LoiQuaTranTrang` ở server/src/collab.ts — đó là nơi `.reason`
        // này được set tường minh (throw `Error` trần thì hocuspocus-server
        // rơi về hằng số "permission-denied", không phải message của lỗi).
        //
        // BẮT BUỘC detach() ở nhánh này: `HocuspocusProvider.send()` (thư viện)
        // chỉ kiểm `_isAttached`, KHÔNG kiểm `isAuthenticated` — provider bị từ
        // chối mà còn attach thì mọi sửa đổi tiếp theo trên Y.Doc của NÓ vẫn
        // gửi Update message qua socket DÙNG CHUNG. Server xếp các message đó
        // vào hàng đợi "chưa xác thực" của đúng phiên này; vượt
        // maxUnauthenticatedQueueMessages (1000)/5MB thì server TERMINATE cả
        // kết nối WebSocket — đóng luôn socket dùng chung, mất đồng bộ TOÀN
        // TÀI KHOẢN chứ không riêng trang này (đã đo bằng đọc mã nguồn
        // @hocuspocus/server: `terminate()` đóng `this.websocket`, MỘT kết
        // nối raw cho mọi doc multiplex trên đó).
        //
        // Đọc lại provider từ `open` (không đóng qua biến `provider` ở
        // closure ngoài) để không phụ thuộc thứ tự gán biến cục bộ trong hàm
        // này. Trang bị từ chối coi như offline tới khi đóng/mở lại — mở lại
        // sẽ dựng provider mới, auth lại từ đầu (được nhận nếu lúc đó đã xoá
        // bớt trang, hết chạm trần).
        onAuthenticationFailed: ({ reason }) => {
          // 'loi_may_chu' (server/src/collab.ts): server không kiểm được trần
          // vì Postgres lỗi TẠM — khoá vẫn tốt, chỉ doc này chưa mở được. Không
          // được `markUnauthorized()` (DÍNH tới khi tải lại trang) cho một sự
          // cố thoáng qua; gỡ doc khỏi socket dùng chung như ca trần (xem
          // comment trên) để không bị server terminate cả kết nối.
          if (reason === 'loi_may_chu') {
            console.error(`[collab] Server could not open "${name}" because of a transient server error — this page is not synced yet, reopen it later.`)
            open.get(name)?.handle.provider?.detach()
            return
          }
          if (reason !== 'qua_tran_trang') {
            markUnauthorized()
            return
          }
          markQuaTran(name)
          open.get(name)?.handle.provider?.detach()
        },
      })
      provider.attach()
    }
    entry = { handle: { name, doc, provider, whenLoaded }, refs: 0, indexeddb }
    open.set(name, entry)
  }
  entry.refs += 1
  const e = entry
  let released = false
  return {
    ...e.handle,
    release() {
      if (released) return
      released = true
      e.refs -= 1
      if (e.refs > 0) return
      open.delete(name)
      e.handle.provider?.destroy()
      void e.indexeddb.destroy()
      e.handle.doc.destroy()
    },
  }
}

export function openedDocCountForTest(): number {
  return open.size
}

// Chờ provider đồng bộ XONG với server — "đã tải whenLoaded" (IndexedDB) chỉ
// nghĩa là đã đọc xong bản CỤC BỘ, có thể rỗng nếu máy này chưa từng mở doc.
// `provider === null` (offline/no-key): nguồn duy nhất là local, coi như đã
// "đồng bộ" luôn.
//
// PHẢI gỡ listener 'synced' ở CẢ HAI nhánh thoát (synced kịp lẫn timeout) —
// giữ tham chiếu handler cố định để `off` gỡ đúng đối tượng đã `on`. Thiếu
// bước này thì mỗi lần gọi treo lại một listener trên provider (sống suốt
// vòng đời kết nối WebSocket), và nhánh timeout còn để handler cũ gọi
// `resolve` một lần nữa vô hại nhưng vẫn là rò rỉ tham chiếu thật.
export async function waitProviderSynced(handle: CollabDoc, timeoutMs: number): Promise<boolean> {
  const provider = handle.provider
  if (provider === null) return true
  if (provider.synced) return true
  return new Promise<boolean>((resolve) => {
    const handleSynced = () => {
      clearTimeout(timer)
      provider.off('synced', handleSynced)
      resolve(true)
    }
    const timer = setTimeout(() => {
      provider.off('synced', handleSynced)
      resolve(false)
    }, timeoutMs)
    provider.on('synced', handleSynced)
  })
}

// Resolves once every open doc's local write is committed and, when connected, the server
// has acknowledged its changes. Bounded: a stuck connection must not block the caller.
export async function choDocGhiXong(timeoutMs: number): Promise<void> {
  if (open.size === 0) return
  const hanChot = Date.now() + timeoutMs
  const cho = [...open.values()].map(async (e) => {
    await choIndexedDbXong(e.indexeddb)
    const p = e.handle.provider
    while (p !== null && p.isAuthenticated && p.unsyncedChanges > 0 && Date.now() < hanChot) {
      await new Promise((r) => setTimeout(r, 25))
    }
  })
  let timer: ReturnType<typeof setTimeout> | undefined
  const quaHan = new Promise<void>((r) => { timer = setTimeout(r, timeoutMs) })
  try {
    await Promise.race([Promise.all(cho), quaHan])
  } finally {
    clearTimeout(timer)
  }
}

// Resolves true once every handle's provider is synced and has no unacknowledged local changes,
// false on timeout or when any handle has no provider (nothing can acknowledge). Never rejects.
// Callers that act on the server's copy (POST referencing a new page) must wait for this first.
export async function choGhiLenMayChu(handles: readonly CollabDoc[], timeoutMs: number): Promise<boolean> {
  const hanChot = Date.now() + timeoutMs
  const choMotDoc = async (h: CollabDoc): Promise<boolean> => {
    const p = h.provider
    if (p === null) return false
    if (!(await waitProviderSynced(h, Math.max(0, hanChot - Date.now())))) return false
    while (!(p.isAuthenticated && p.unsyncedChanges === 0)) {
      if (Date.now() >= hanChot) return false
      await new Promise((r) => setTimeout(r, 25))
    }
    return true
  }
  const kq = await Promise.all(handles.map(choMotDoc))
  return kq.every(Boolean)
}

// y-indexeddb queues each update's put synchronously but commits it asynchronously; a
// readonly transaction on the same store starts only after those earlier writes finish.
function choIndexedDbXong(p: IndexeddbPersistence): Promise<void> {
  const db = p.db
  if (db === null) return Promise.resolve()
  return new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(['updates'], 'readonly')
      tx.oncomplete = tx.onerror = tx.onabort = () => resolve()
    } catch {
      resolve()
    }
  })
}
