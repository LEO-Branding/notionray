import * as Y from 'yjs'
import type { Db } from './db.js'
import { parseDocumentName } from './collab.js'

/**
 * Dọn document mồ côi.
 *
 * Xoá một trang chỉ gỡ metadata khỏi workspace doc (cố ý — Hoàn tác cần nội
 * dung còn nguyên), nên `<owner>/page:<id>` ở lại bảng documents mãi mãi.
 * Không có bước dọn nào thì mỗi trang từng bị xoá vẫn tiếp tục được job
 * snapshot nhân lên 54 bản (24 hourly + 30 daily) — bảng snapshots sẽ là thứ
 * to nhất trên đĩa VPS, toàn bản sao của nội dung không ai còn truy cập được.
 */

/** Bằng đúng DAILY_KEEP: doc chỉ bị xoá khi snapshot cuối cùng của nó cũng sắp hết hạn. */
export const ORPHAN_GRACE_MS = 30 * 24 * 60 * 60 * 1000

export const workspaceDocName = (owner: string): string => `${owner}/workspace`

/** Tên các doc trang còn được workspace tham chiếu, đọc từ chính state CRDT. */
export function livePageDocNames(owner: string, workspaceData: Uint8Array): string[] {
  const doc = new Y.Doc()
  try {
    Y.applyUpdate(doc, workspaceData)
    return Array.from(doc.getMap('pages').keys(), (id) => `${owner}/page:${id}`)
  } finally {
    doc.destroy()
  }
}

/**
 * Tập tên doc "còn sống" của MỘT chủ sở hữu, hoặc `null` khi KHÔNG xác định được.
 *
 * `null` là tín hiệu quan trọng chứ không phải tập rỗng: workspace doc của
 * người đó chưa tồn tại hoặc đọc lỗi. Coi nó là "không trang nào còn sống" sẽ
 * xoá sạch dữ liệu của họ — nên mọi caller phải BỎ QUA owner đó khi gặp null.
 */
export async function liveDocNames(db: Db, owner: string): Promise<Set<string> | null> {
  const data = await db.fetchDocument(workspaceDocName(owner))
  if (data === null) return null
  return new Set([workspaceDocName(owner), ...livePageDocNames(owner, data)])
}

/** Tập tên doc còn sống của MỌI chủ sở hữu đang có mặt trong danh sách tên. */
export async function liveDocNamesForAll(db: Db, docNames: string[]): Promise<Set<string>> {
  const owners = new Set<string>()
  for (const name of docNames) {
    const parsed = parseDocumentName(name)
    if (parsed !== null) owners.add(parsed.owner)
  }
  const live = new Set<string>()
  for (const owner of owners) {
    const own = await liveDocNames(db, owner)
    if (own === null) continue
    for (const n of own) live.add(n)
  }
  return live
}

/**
 * Xoá các document không còn được workspace của CHÍNH CHỦ tham chiếu và đã im
 * lặng lâu hơn `graceMs`. Trả về tên các doc đã xoá.
 *
 * Mốc thời gian là `updated_at` của chính document: một trang vừa được tạo
 * nhưng chưa kịp xuất hiện trong workspace (import JSON, hoặc tab đóng giữa
 * chừng) không bị coi là rác cho tới khi qua hết grace period.
 *
 * Doc có tên KHÔNG phân tích được luôn được bỏ qua — GC không bao giờ là nơi
 * phát hiện ra dữ liệu tên sai định dạng.
 */
export async function runOrphanGc(db: Db, now: Date, graceMs = ORPHAN_GRACE_MS): Promise<string[]> {
  const rows = await db.listDocuments()
  const liveByOwner = new Map<string, Set<string> | null>()
  const removed: string[] = []

  for (const row of rows) {
    const parsed = parseDocumentName(row.name)
    if (parsed === null) continue
    if (!liveByOwner.has(parsed.owner)) {
      liveByOwner.set(parsed.owner, await liveDocNames(db, parsed.owner))
    }
    const live = liveByOwner.get(parsed.owner) ?? null
    if (live === null) continue
    if (live.has(row.name)) continue
    if (now.getTime() - row.updatedAt.getTime() < graceMs) continue
    await db.deleteDocumentWithSnapshots(row.name)
    removed.push(row.name)
  }
  return removed
}
