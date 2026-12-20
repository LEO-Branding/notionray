import * as Y from 'yjs'
import { listPages, type PageMeta } from './workspace'

/**
 * Đường cứu dữ liệu khi app đã hỏng (ErrorBoundary).
 *
 * WHY tồn tại: trên nền CRDT, nội dung nằm trong IndexedDB + server, không còn
 * trong localStorage. Khi cây React chết, người dùng không còn nút Xuất nào
 * trong app để lấy dữ liệu ra — và nếu máy đang offline hoặc server chưa nhận
 * kịp bản mới nhất thì IndexedDB của tab là bản DUY NHẤT.
 *
 * WHY đọc IndexedDB THÔ thay vì dùng IndexeddbPersistence: mở persistence thứ
 * hai cho cùng database trong cùng tab vừa ghi thêm vào store (y-indexeddb ghi
 * lại state khi doc đổi), vừa đúng vào tình huống y-indexeddb#25 mà docManager
 * đã tránh. Cứu hộ thì tuyệt đối KHÔNG được ghi: chỉ đọc store `updates` rồi
 * áp vào một Y.Doc mới trong bộ nhớ. Đổi lại, phần này phụ thuộc layout nội bộ
 * của y-indexeddb v9 — `rescue.test.ts` dựng dữ liệu bằng chính
 * IndexeddbPersistence thật nên layout đổi là test đỏ ngay.
 */

const DB_PREFIX = 'notion-test:'
const UPDATES_STORE = 'updates'
/** Tên fragment BlockNote dùng cho nội dung trang — phải khớp docManager/conversion. */
const FRAGMENT = 'document-store'

export interface RescueDoc {
  /** Tên doc không có tiền tố database, vd `workspace` hoặc `page:<id>`. */
  name: string
  /** Tiêu đề trang (nếu tra được từ workspace doc). */
  title: string | null
  /** Văn bản thuần trích từ nội dung — để người dùng đọc/copy ngay. */
  text: string
  /** Toàn bộ trạng thái Y.Doc, base64 — để khôi phục lại đầy đủ về sau. */
  updateBase64: string
}

export interface RescueBundle {
  kind: 'notion-test-rescue'
  version: 1
  exportedAt: string
  pages: PageMeta[]
  docs: RescueDoc[]
}

function promisify<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'))
  })
}

function toBase64(bytes: Uint8Array): string {
  // Chia khối: `String.fromCharCode(...bytes)` với một trang 100KB là hơn
  // 100.000 tham số — tràn stack trên mọi engine.
  let binary = ''
  const CHUNK = 8192
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK))
  }
  return btoa(binary)
}

/**
 * Ép giá trị lấy từ IndexedDB về Uint8Array.
 *
 * KHÔNG dùng `instanceof Uint8Array` ở đây: giá trị đi ra từ structured clone
 * của IndexedDB có thể thuộc realm khác, khi đó `instanceof` trả FALSE dù
 * `Object.prototype.toString` vẫn nói `[object Uint8Array]` (đã quan sát trực
 * tiếp với fake-indexeddb trong `rescue.test.ts`). Bỏ lọt vì lý do đó nghĩa là
 * đường cứu hộ trả về doc RỖNG — kiểu hỏng tệ nhất, vì nó trông như "máy này
 * không có dữ liệu" thay vì như một lỗi.
 */
function asBytes(value: unknown): Uint8Array | null {
  if (ArrayBuffer.isView(value)) {
    // isView dựa vào internal slot nên đúng cả với typed array khác realm.
    // Uint8Array.from copy phần tử, không mượn buffer — an toàn với mọi realm.
    return Uint8Array.from(value as unknown as ArrayLike<number>)
  }
  if (value instanceof ArrayBuffer || Object.prototype.toString.call(value) === '[object ArrayBuffer]') {
    return new Uint8Array(value as ArrayBuffer)
  }
  return null
}

/** Văn bản thuần của một XmlFragment — đi sâu qua mọi element lồng nhau. */
function fragmentText(fragment: Y.XmlFragment): string {
  const lines: string[] = []
  const walk = (node: unknown): void => {
    if (node instanceof Y.XmlText) {
      const t = node.toJSON()
      if (t !== '') lines.push(t)
    } else if (node instanceof Y.XmlElement || node instanceof Y.XmlFragment) {
      node.toArray().forEach(walk)
    }
  }
  fragment.toArray().forEach(walk)
  return lines.join('\n')
}

/**
 * Mở một database y-indexeddb ở chế độ CHỈ ĐỌC và dựng lại Y.Doc từ các update
 * đã lưu. Trả null nếu database không tồn tại hoặc không có store `updates`.
 */
export async function readDocFromIndexedDb(name: string): Promise<Y.Doc | null> {
  const req = indexedDB.open(`${DB_PREFIX}${name}`)
  // Database chưa tồn tại: `open` sẽ TẠO nó (kèm onupgradeneeded). Không có
  // cách nào chặn, nên chấp nhận tạo một database rỗng rồi bỏ qua — vẫn không
  // ghi gì vào dữ liệu thật.
  const db = await promisify(req)
  try {
    if (!db.objectStoreNames.contains(UPDATES_STORE)) return null
    const tx = db.transaction(UPDATES_STORE, 'readonly')
    const updates = await promisify(tx.objectStore(UPDATES_STORE).getAll() as IDBRequest<unknown[]>)
    if (updates.length === 0) return null
    const doc = new Y.Doc()
    Y.transact(doc, () => {
      for (const u of updates) {
        const bytes = asBytes(u)
        if (bytes !== null) Y.applyUpdate(doc, bytes)
      }
    })
    return doc
  } finally {
    db.close()
  }
}

/**
 * Tên mọi doc còn dấu vết trên máy này. Ưu tiên `indexedDB.databases()` (thấy
 * cả doc mồ côi không còn trong workspace); trình duyệt không hỗ trợ thì suy ra
 * từ chính workspace doc — hẹp hơn nhưng vẫn cứu được phần đang dùng.
 */
export async function listRescueDocNames(): Promise<string[]> {
  if (typeof indexedDB.databases === 'function') {
    const dbs = await indexedDB.databases()
    const names = dbs
      .map((d) => d.name ?? '')
      .filter((n) => n.startsWith(DB_PREFIX))
      .map((n) => n.slice(DB_PREFIX.length))
    if (names.length > 0) return names
  }
  const workspace = await readDocFromIndexedDb('workspace')
  if (workspace === null) return []
  const names = ['workspace', ...listPages(workspace).map((p) => `page:${p.id}`)]
  workspace.destroy()
  return names
}

export async function collectRescueBundle(): Promise<RescueBundle> {
  const names = await listRescueDocNames()
  const workspaceDoc = await readDocFromIndexedDb('workspace')
  const pages = workspaceDoc === null ? [] : listPages(workspaceDoc)
  const titleById = new Map(pages.map((p) => [p.id, p.title]))
  workspaceDoc?.destroy()

  const docs: RescueDoc[] = []
  for (const name of names) {
    const doc = await readDocFromIndexedDb(name)
    if (doc === null) continue
    const id = name.startsWith('page:') ? name.slice('page:'.length) : null
    docs.push({
      name,
      title: id === null ? null : (titleById.get(id) ?? null),
      // Doc `workspace` không có fragment nội dung — `getXmlFragment` trên nó
      // chỉ tạo ra một fragment rỗng, không phá gì (doc này chỉ sống trong bộ
      // nhớ và bị destroy ngay sau đây).
      text: fragmentText(doc.getXmlFragment(FRAGMENT)),
      updateBase64: toBase64(Y.encodeStateAsUpdate(doc)),
    })
    doc.destroy()
  }

  return {
    kind: 'notion-test-rescue',
    version: 1,
    exportedAt: new Date().toISOString(),
    pages,
    docs,
  }
}
