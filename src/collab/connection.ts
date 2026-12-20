import { HocuspocusProviderWebsocket } from '@hocuspocus/provider'
import { urlSync } from '../lib/gocServer'
import { readSyncSettings } from '../sync/syncStore'

export type ConnectionStatus =
  | 'no-key'
  | 'connecting'
  | 'connected'
  | 'disconnected'
  | 'unauthorized'

// Singleton MỘT socket cho cả app — mọi Y.Doc multiplex chung một
// kết nối WebSocket này thay vì mỗi doc tự mở socket riêng.
let socket: HocuspocusProviderWebsocket | null = null
let status: ConnectionStatus = 'no-key'
const listeners = new Set<(s: ConnectionStatus) => void>()

export function collabWsUrl(): string {
  return urlSync()
}

export function getApiToken(): string | null {
  return readSyncSettings().apiKey
}

/**
 * Phần user id của khoá. Literal chứ không import từ server (hai dự án, hai
 * moduleResolution) — server/src/userId.test.ts khoá nó khớp USER_ID_PHAN.
 */
export const CHU_SO_HUU_KEY_RE = /^nk:([A-Za-z0-9._-]{1,64}):/

/**
 * Chủ sở hữu của khoá đang dùng, đọc từ chính API key (`nk:<username>:<hex>`).
 *
 * Server định tuyến tài liệu theo tên, và tên PHẢI mang chủ sở hữu
 * (`<username>/workspace`) — nếu không, hai tài khoản mở cùng tên sẽ dùng
 * chung một Y.Doc trong bộ nhớ server. Client biết username mà không cần gọi
 * thêm API nào vì nó nằm sẵn trong khoá.
 */
export function getKeyOwner(): string | null {
  const key = getApiToken()
  if (key === null) return null
  // Chỉ tách user id, KHÔNG kiểm phần bí mật: xác thực là việc của server.
  // Nếu client tự bắt bẻ định dạng khoá, một khoá lạ sẽ khiến app lặng lẽ
  // không kết nối gì cả — người dùng không có cả thông báo "mất kết nối" để
  // biết mà sửa. Cứ gửi lên, server từ chối thì trạng thái hiện đúng như vậy.
  const m = CHU_SO_HUU_KEY_RE.exec(key)
  return m === null ? null : m[1]
}

function setStatus(next: ConnectionStatus): void {
  // 'unauthorized' DÍNH: server đã từ chối chính khoá này, không sự kiện socket
  // nào sau đó làm nó đúng trở lại. Gỡ dính bằng cách nạp lại trang —
  // SyncSection gọi reloadApp() sau khi lưu khoá mới, tức singleton dựng lại từ
  // đầu và trạng thái về 'no-key'/'connecting' một cách tự nhiên.
  if (status === 'unauthorized') return
  if (status === next) return
  status = next
  for (const cb of listeners) cb(next)
}

export function getCollabSocket(): HocuspocusProviderWebsocket | null {
  if (socket !== null) return socket
  if (getApiToken() === null) return null
  socket = new HocuspocusProviderWebsocket({ url: collabWsUrl() })
  setStatus('connecting')
  socket.on('status', (ev: { status: string }) => {
    if (ev.status === 'connected') setStatus('connected')
    else if (ev.status === 'connecting') setStatus('connecting')
    else setStatus('disconnected')
  })
  return socket
}

/**
 * Server từ chối khoá đang dùng.
 *
 * Sự kiện gốc là `authenticationFailed` của Hocuspocus, phát trên PROVIDER chứ
 * không phải trên socket — socket vẫn "connected", nên nếu chỉ nghe socket thì
 * giao diện khoe "Đã đồng bộ realtime" trong khi không có gì được đồng bộ.
 *
 * Thứ tự hai dòng dưới KHÔNG hoán đổi được: `setStatus` phải chạy trước để guard
 * dính có hiệu lực trước khi ws đóng. `disconnect()` không phát 'status' ngay lập
 * tức — sự kiện 'disconnected' đến muộn từ onClose ở tick sau, nên kết quả không
 * được phép phụ thuộc vào việc nó quay về trước hay sau: đặt setStatus trước đảm
 * bảo guard dính đã có hiệu lực, sự kiện muộn đó sẽ bị chính guard chặn mất.
 */
export function markUnauthorized(): void {
  setStatus('unauthorized')
  // disconnect() đặt shouldConnect = false rồi đóng ws, KHÔNG destroy singleton
  // — nên `socket` vẫn là cùng một đối tượng và guard dính còn nguyên hiệu lực.
  socket?.disconnect()
}

const nguoiNgheQuaTran = new Set<(docName: string) => void>()
/** Đăng ký nhận sự kiện "server từ chối mở trang mới vì đủ trần" — App hiện toast. */
export function onQuaTran(cb: (docName: string) => void): () => void {
  nguoiNgheQuaTran.add(cb)
  return () => nguoiNgheQuaTran.delete(cb)
}
/**
 * Khác `markUnauthorized`: khoá vẫn tốt, chỉ MỘT doc bị từ chối (đã đủ trần
 * trang) — KHÔNG đụng status socket, các doc khác (vd workspace) vẫn đồng bộ
 * bình thường. Xem `src/collab/docManager.ts` (nơi gọi hàm này) và
 * `server/src/collab.ts` (nơi `.reason` này được server phát ra).
 */
export function markQuaTran(docName: string): void {
  for (const cb of nguoiNgheQuaTran) cb(docName)
}

export function getConnectionStatus(): ConnectionStatus {
  return status
}

export function subscribeConnectionStatus(cb: (s: ConnectionStatus) => void): () => void {
  listeners.add(cb)
  return () => listeners.delete(cb)
}

// Chỉ dùng trong test — gỡ singleton giữa các test case
export function resetConnectionForTest(): void {
  socket?.destroy()
  socket = null
  status = 'no-key'
  listeners.clear()
  nguoiNgheQuaTran.clear()
}
