import { Server, type Extension } from '@hocuspocus/server'
import { Database } from '@hocuspocus/extension-database'
import type { DocumentStore } from './db.js'
import { USER_ID_PHAN, kiemTraUserId } from './userId.js'

/**
 * Tên tài liệu MANG luôn chủ sở hữu: `<username>/workspace` hoặc
 * `<username>/page:<id>`.
 *
 * WHY prefix nằm trong chính tên doc chứ không phải một cột `owner` trong DB:
 * Hocuspocus định tuyến connection theo TÊN tài liệu. Hai người cùng mở tên
 * `workspace` sẽ dùng CHUNG một Document trong bộ nhớ server — cùng một Y.Doc,
 * cùng một luồng update — dù tầng lưu trữ có lọc theo owner đến đâu. Phân vùng
 * phải nằm ở đúng khoá định tuyến thì mới thật sự tách được người dùng.
 *
 * `username` theo USER_ID_PHAN (userId.ts) — `user.id` của better-auth hoặc
 * username cũ dạng email đã làm sạch — nên không bao giờ chứa '/' và dấu phân
 * cách này không nhập nhằng.
 */
const DOC_NAME_RE = new RegExp(`^(${USER_ID_PHAN})\\/(workspace|page:[A-Za-z0-9_-]{1,64})$`)

export function parseDocumentName(name: string): { owner: string; doc: string } | null {
  const m = DOC_NAME_RE.exec(name)
  // '.'/'..' khớp bảng chữ nhưng bị kiemTraUserId cấm — cùng chốt với keyAuth.ts.
  if (m === null || !kiemTraUserId(m[1])) return null
  return { owner: m[1], doc: m[2] }
}

/** Tên hợp lệ VÀ thuộc đúng người đang cầm token. */
export function isAllowedDocumentName(name: string, username: string): boolean {
  const parsed = parseDocumentName(name)
  return parsed !== null && parsed.owner === username
}

/**
 * `@hocuspocus/server` (4.4.0) đưa lý do từ chối xuống client qua field
 * `.reason` của lỗi ném trong `onAuthenticate` — KHÔNG phải `.message`:
 *
 *   const error = err || Forbidden
 *   writePermissionDenied(error.reason ?? "permission-denied")
 *
 * `Error` thường không có field `.reason`, nên `throw new Error('x')` luôn
 * rơi về hằng số `"permission-denied"` phía client, bất kể message là gì —
 * ĐÃ ĐO bằng socket thật (xem `collab.test.ts`, ca "vượt trần số trang").
 * Lớp này set `.reason` tường minh để client (`docManager.ts`) phân biệt được
 * "hết trần trang" với "khoá sai"/"tên doc không hợp lệ" — hai lỗi kia vẫn
 * `throw new Error(...)` như cũ nên client thấy đúng `"permission-denied"`.
 */
class LoiQuaTranTrang extends Error {
  readonly reason = 'qua_tran_trang'
  constructor() {
    super('qua_tran_trang')
  }
}

/**
 * `kiemTaoDoc` chạm Postgres (docNguoiDung, fetchDocument, fetchDocumentUpdatedAt);
 * pool cạn hay Postgres restart là lỗi TẠM của máy chủ, không phải của khoá.
 * Hocuspocus NUỐT lỗi ném trong `onAuthenticate` (không log) và gửi
 * `error.reason ?? 'permission-denied'` — để `Error` trần lọt ra thì client
 * `markUnauthorized()` (DÍNH, chỉ hết khi tải lại trang) và server không
 * có một dòng log nào. Lớp này phát reason riêng để client chỉ gỡ đúng doc
 * đó (xem `src/collab/docManager.ts`), còn server tự console.error lỗi gốc.
 */
class LoiMayChu extends Error {
  readonly reason = 'loi_may_chu'
  constructor() {
    super('loi_may_chu')
  }
}

/**
 * Context của một direct connection do route agent mở. `khongGhi` được BẬT
 * trong transact khi gate từ chối lượt ghi (403/404/409): doc chưa đổi byte
 * nào, nhưng `DirectConnection.disconnect()` của Hocuspocus 4.4 vẫn gọi
 * `storeDocumentHooks` vô điều kiện → UPSERT → bump `updated_at` — reset đồng
 * hồ GC 30 ngày của doc mồ côi và làm cache tìm toàn văn miss.
 * Object này được truyền THAM CHIẾU vào Hocuspocus (`lastContext` của payload
 * store), nên đặt cờ sau khi mở kết nối vẫn tới được hook `store`.
 */
export interface NguCanhTrucTiep {
  khongGhi: boolean
}

/**
 * Doc nào còn update CHƯA xuống Postgres. `onChange` của Hocuspocus chạy cho
 * mọi update (client lẫn direct connection) — nạp từ DB thì không, listener
 * chỉ gắn sau khi nạp xong — nên "phiên bản nhận" ≠ "phiên bản đã lưu" là
 * có byte đang chờ. Hook `store` đọc phiên bản TRƯỚC khi ghi và chỉ ghi mốc
 * sau khi ghi xong: update chen vào giữa lượt store vẫn thấy là chưa lưu.
 *
 * Vì sao không dựa vào `clientsCount`: Hocuspocus
 * 4.4 `clientConnection.onClose` KHÔNG flush debounce khi
 * `getConnectionsCount()` còn > 0, mà direct connection của agent có đếm.
 * Client đóng tab trong lúc agent giữ direct connection cho một PUT bị từ
 * chối → timer debounce của client còn treo → `disconnect()` của agent thay
 * timer đó bằng lượt store immediately với `lastContext` của AGENT và
 * `clientsCount = 0` — bỏ qua lúc đó là bỏ luôn 2 s chữ cuối của người dùng
 * rồi unload doc (ca socket thật trong collab.test.ts).
 */
export class BoTheoDoiBan {
  private readonly nhan = new Map<string, number>()
  private readonly luu = new Map<string, number>()
  ghiNhanUpdate(ten: string): void { this.nhan.set(ten, (this.nhan.get(ten) ?? 0) + 1) }
  phienBan(ten: string): number { return this.nhan.get(ten) ?? 0 }
  coBan(ten: string): boolean { return this.phienBan(ten) !== (this.luu.get(ten) ?? 0) }
  daLuu(ten: string, phienBan: number): void { this.luu.set(ten, phienBan) }
  quen(ten: string): void { this.nhan.delete(ten); this.luu.delete(ten) }
}

/**
 * Hook `store` có nên bỏ qua lượt này không: chỉ khi route đã đánh dấu
 * `khongGhi` VÀ doc không còn update nào chưa persist (`coBan` = false).
 * Có update chờ thì luôn ghi, dù lượt persist này do ai kích — UPSERT thừa
 * vô hại, mất một lần flush thì không.
 */
export function boQuaStore(lastContext: unknown, coBan: boolean): boolean {
  if (coBan) return false
  return typeof lastContext === 'object' && lastContext !== null
    && (lastContext as Partial<NguCanhTrucTiep>).khongGhi === true
}

/**
 * Bộ extension persist dùng chung cho server thật và harness test
 * (agentApi.test.ts, agentTasks.fixture.ts): bộ theo dõi update chưa lưu đứng
 * TRƯỚC `Database` để `onChange` của nó vào chuỗi hook trước, còn luật bỏ
 * qua nằm ngay trong hook `store` — đường thật chỉ có một.
 */
export function taoExtensionsPersist(io: {
  fetch(documentName: string): Promise<Uint8Array | null>
  store(documentName: string, state: Uint8Array): Promise<void> | void
}): Extension[] {
  const ban = new BoTheoDoiBan()
  return [
    {
      async onChange({ documentName }) { ban.ghiNhanUpdate(documentName) },
      async afterUnloadDocument({ documentName }) { ban.quen(documentName) },
    },
    new Database({
      fetch: async ({ documentName }) => io.fetch(documentName),
      store: async ({ documentName, state, lastContext }) => {
        const phienBan = ban.phienBan(documentName)
        if (boQuaStore(lastContext, ban.coBan(documentName))) return
        await io.store(documentName, new Uint8Array(state))
        ban.daLuu(documentName, phienBan)
      },
    }),
  ]
}

export interface CollabDeps {
  store: DocumentStore
  verifyToken(token: string): Promise<string | null>
  /** Origin + Host của request upgrade → được nối `/sync` hay không. Bắt buộc: thiếu thì `tsc` đỏ, không lặng lẽ tắt kiểm. */
  choPhepOrigin(origin: string | undefined, host: string | undefined): boolean
  port: number
  /** Địa chỉ nghe; vắng = `127.0.0.1`. */
  host?: string
  /**
   * Trần số trang: `null` = cho mở, chuỗi (bỏ qua nội dung, chỉ dùng làm cờ) =
   * từ chối. Optional — thiếu thì không áp trần (test cũ không phải tiêm gì
   * thêm). Chỉ gọi SAU khi đã qua hai bước auth/allow ở trên, nên owner ở đây
   * luôn đã được xác thực khớp documentName.
   */
  kiemTaoDoc?: (owner: string, documentName: string) => Promise<string | null>
}

export function createCollabServer(deps: CollabDeps): Server {
  return new Server({
    port: deps.port,
    // mặc định loopback — proxy phía trước, không expose trực tiếp ra ngoài
    address: deps.host ?? '127.0.0.1',
    // relay đi trước, persist debounce phía sau — DB không bị ghi từng phím
    debounce: 2000,
    maxDebounce: 10_000,
    // Hocuspocus 4.4.0 bắt lỗi truthy từ onUpgrade và ném lại trong listener
    // 'upgrade' (unhandled rejection), còn giá trị falsy thì bị nuốt và
    // handleUpgrade không chạy. Nên: tự trả 403 qua socket.end (không destroy,
    // vì destroy có thể cắt mất phản hồi) rồi ném giá trị falsy.
    async onUpgrade({ request, socket }) {
      const origin = request.headers.origin
      if (deps.choPhepOrigin(origin, request.headers.host)) return
      console.warn(`[collab] Rejected WebSocket upgrade from origin ${origin}`)
      // Sau 'upgrade' Node gỡ listener 'error' khỏi socket: client cắt ngang (RST)
      // sẽ ném ECONNRESET không ai bắt và làm sập process.
      socket.on('error', () => {})
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n')
      throw null
    },
    async onAuthenticate({ token, documentName }) {
      const username = await deps.verifyToken(token)
      if (username === null) throw new Error('unauthorized')
      // Token hợp lệ của người này KHÔNG mở được tài liệu của người khác.
      if (!isAllowedDocumentName(documentName, username)) throw new Error('forbidden')
      // Trần số trang: từ chối MỞ doc page mới khi đã đủ trần. Lý do từ chối
      // đi xuống client qua `.reason` (xem `LoiQuaTranTrang` ở trên) — client
      // phân biệt 'qua_tran_trang' với các lý do khác để không đánh dấu cả
      // socket là khoá hỏng (xem `src/collab/docManager.ts`).
      if (deps.kiemTaoDoc !== undefined) {
        let loiTran: string | null
        try {
          loiTran = await deps.kiemTaoDoc(username, documentName)
        } catch (err) {
          console.error(`[collab] Không kiểm được trần trang khi mở ${documentName} — từ chối tạm.`, err)
          throw new LoiMayChu()
        }
        if (loiTran !== null) throw new LoiQuaTranTrang()
      }
      return { username }
    },
    extensions: taoExtensionsPersist({
      fetch: (documentName) => deps.store.fetchDocument(documentName),
      store: (documentName, state) => deps.store.storeDocument(documentName, state),
    }),
  })
}
