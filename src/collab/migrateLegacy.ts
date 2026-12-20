import { urlServer } from '../lib/gocServer'
import type * as Y from 'yjs'
import { loadState, STORAGE_KEY, type AppState } from '../persistence/storage'
import {
  isWorkspaceEmpty,
  getMigratedFrom,
  setMigratedFrom,
  upsertPageMeta,
  listPages,
  markLegacyAppended,
  getLegacyAppendedIds,
  clearLegacyAppended,
} from './workspace'
import { blocksIntoFragment } from './conversion'
import { openDoc, waitProviderSynced, type CollabDoc } from './docManager'
import { getApiToken } from './connection'
import { createId } from '../utils/id'
import type { Block } from '../models/types'

// Giữ handle mở thêm một lúc sau khi ghi để provider/IndexedDB kịp đẩy update đi
// (cùng kỷ luật RELEASE_DELAY_MS đã dùng ở exportImport.ts).
const RELEASE_DELAY_MS = 5_000
const SYNC_WAIT_MS = 8_000
const VALID_ID = /^[A-Za-z0-9_-]{1,64}$/

export async function fetchLegacyServerState(apiKey: string): Promise<AppState | null> {
  try {
    const res = await fetch(urlServer('/api/state'), { headers: { Authorization: `Bearer ${apiKey}` } })
    if (!res.ok) return null
    const body = (await res.json()) as { state?: AppState }
    return body.state ?? null
  } catch {
    return null
  }
}

export function readLegacyLocalState(): AppState | null {
  if (localStorage.getItem(STORAGE_KEY) === null) return null
  const loaded = loadState()
  return loaded.pages.length > 0 ? loaded : null
}

// waitProviderSynced dùng chung với readPageBlocks (exportImport.ts) — định
// nghĩa ở docManager.ts. Chờ provider synced với server để chắc chắn
// "workspace trống" là trống THẬT, không phải "chưa tải về". Không synced
// kịp → không migrate (an toàn hơn migrate nhầm).

// Khoá in-flight theo Y.Doc — chặn race TOCTOU: giữa lúc kiểm tra "workspace
// trống + chưa migrate" và lúc `setMigratedFrom` có một `await` thật (fetch
// server-legacy), nên hai lời gọi chồng nhau (StrictMode, 2 tab cùng mở app
// lần đầu trong cùng tiến trình, v.v.) đều có thể lọt qua guard và migrate
// SONG SONG → nhân đôi trang. `WeakMap<Y.Doc, ...>` để một Y.Doc đã bị
// `release()`/destroy không giữ entry sống mãi; `finally` xoá khi xong để lần
// gọi SAU (không chồng lấn) vẫn chạy lại guard bình thường — marker
// `migratedFrom` trong chính Y.Doc mới là chốt chặn lâu dài, khoá này chỉ
// chặn đúng cửa sổ song song.
const inFlight = new WeakMap<Y.Doc, Promise<number | null>>()

export async function migrateLegacyIfNeeded(workspace: CollabDoc): Promise<number | null> {
  const existing = inFlight.get(workspace.doc)
  if (existing !== undefined) return existing
  const run = doMigrateLegacyIfNeeded(workspace)
  inFlight.set(workspace.doc, run)
  try {
    return await run
  } finally {
    inFlight.delete(workspace.doc)
  }
}

async function doMigrateLegacyIfNeeded(workspace: CollabDoc): Promise<number | null> {
  await workspace.whenLoaded
  if (!(await waitProviderSynced(workspace, SYNC_WAIT_MS))) return null
  if (!isWorkspaceEmpty(workspace.doc) || getMigratedFrom(workspace.doc) !== null) return null

  const token = getApiToken()
  const server = token !== null ? await fetchLegacyServerState(token) : null
  const source = server ?? readLegacyLocalState()
  if (source === null || source.pages.length === 0) return null

  // Đặt marker TRƯỚC vòng lặp: nếu crash giữa chừng (tab đóng, lỗi mạng khi ghi
  // page doc), lần mở lại sau sẽ thấy marker đã có và KHÔNG migrate lại từ đầu
  // (tránh nhân đôi những trang đã kịp ghi) — đánh đổi có ý thức, chấp nhận rủi
  // ro một vài trang cuối chưa kịp ghi hơn là rủi ro nhân đôi toàn bộ.
  setMigratedFrom(workspace.doc, server !== null ? 'server-legacy' : 'local-storage')
  // workspace trống nên không có id nào bị chiếm — set rỗng giữ hành vi cũ
  // nguyên vẹn (id cũ được giữ nguyên khi hợp lệ, xem writeLegacyPages).
  return writeLegacyPages(workspace, source, 0, new Set())
}

/** Ghi các trang `source.pages` vào `workspace`, bắt đầu từ `startOrder`, tăng
 * dần theo thứ tự trong mảng. `takenIds` là các id ĐANG bị trang hiện có
 * chiếm — trang cũ trùng id với `takenIds` (hoặc có id không hợp lệ) được cấp
 * id MỚI thay vì ghi đè, giữ dữ liệu hiện có bất khả xâm phạm. */
async function writeLegacyPages(
  workspace: CollabDoc,
  source: AppState,
  startOrder: number,
  takenIds: ReadonlySet<string>,
  onPageWritten?: (legacyPageId: string) => void,
): Promise<number> {
  let order = startOrder
  for (const page of source.pages) {
    const id = VALID_ID.test(page.id) && !takenIds.has(page.id) ? page.id : createId()
    const h = openDoc(`page:${id}`)
    await h.whenLoaded
    const fragment = h.doc.getXmlFragment('document-store')
    // Lượt thử lại có thể gặp doc ghi dở từ lượt trước (crash giữa lúc ghi
    // content và ghi meta) — THAY toàn bộ thay vì nối thêm, tránh nhân đôi
    // block bên trong trang.
    if (fragment.length > 0) fragment.delete(0, fragment.length)
    blocksIntoFragment(page.blocks as Block[], fragment)
    workspace.doc.transact(() => {
      upsertPageMeta(workspace.doc, {
        id,
        title: page.title,
        order,
        createdAt: new Date().toISOString(),
      })
      // Cùng transaction với meta: không có cửa sổ nào mà trang đã vào danh
      // sách nhưng chưa được đánh dấu "đã ghi" (và ngược lại).
      onPageWritten?.(page.id)
    })
    setTimeout(() => h.release(), RELEASE_DELAY_MS)
    order += 1
  }
  return source.pages.length
}

/** I4: còn dữ liệu cũ trong localStorage mà chưa từng migrate, trong khi
 * workspace ĐÃ có trang (nên nhánh tự động không bao giờ chạy). Caller phải
 * gọi SAU khi provider đã sync — "workspace có trang" phải là sự thật đã
 * hợp nhất, không phải bản cache thiếu. */
export function hasUnmigratedLegacy(workspace: CollabDoc): boolean {
  return (
    getMigratedFrom(workspace.doc) === null &&
    !isWorkspaceEmpty(workspace.doc) &&
    readLegacyLocalState() !== null
  )
}

/** Chuyển-bổ-sung: nối các trang localStorage vào CUỐI danh sách hiện có
 * (order tiếp nối `max(order)+1`), không đụng trang đang có. Trang cũ trùng
 * id với trang hiện có được cấp id mới — dữ liệu hiện có bất khả xâm phạm. */
// Cùng lớp khoá với `inFlight` của nhánh tự động ở trên: hai lời gọi chồng
// nhau TRONG CÙNG TIẾN TRÌNH (double-click, StrictMode) dùng chung một lượt
// chạy thay vì đua nhau — nguy hiểm nhất là legacy id không hợp lệ, mỗi lượt
// tự `createId()` ngẫu nhiên riêng → nhân đôi trang vĩnh viễn.
const appendInFlight = new WeakMap<Y.Doc, Promise<number>>()

export async function migrateLegacyAppend(workspace: CollabDoc): Promise<number> {
  const existing = appendInFlight.get(workspace.doc)
  if (existing !== undefined) return existing
  const run = runAppendExclusive(workspace)
  appendInFlight.set(workspace.doc, run)
  try {
    return await run
  } finally {
    appendInFlight.delete(workspace.doc)
  }
}

/** Tuần tự hoá giữa các TAB cùng trình duyệt bằng Web Locks — dữ liệu legacy
 * nằm trong localStorage nên "2 tab đua nhau" luôn là 2 tab cùng origin, đúng
 * phạm vi mà Web Locks che được. Môi trường không có API (jsdom, trình duyệt
 * cũ) rơi về chạy thẳng — vẫn còn khoá in-process ở trên che ca cùng tiến
 * trình. */
async function runAppendExclusive(workspace: CollabDoc): Promise<number> {
  const doRun = () => doMigrateLegacyAppend(workspace)
  if (typeof navigator !== 'undefined' && navigator.locks !== undefined) {
    return navigator.locks.request('notion-test:legacy-append', doRun) as Promise<number>
  }
  return doRun()
}

async function doMigrateLegacyAppend(workspace: CollabDoc): Promise<number> {
  // Tab khác có thể vừa chuyển xong trong lúc mình chờ khoá — marker đã đặt
  // (và đã sync về doc này) thì không còn gì để làm.
  if (getMigratedFrom(workspace.doc) !== null) return 0
  const source = readLegacyLocalState()
  if (source === null) return 0
  // Lượt thử lại sau thất bại giữa chừng: trang legacy đã ghi xong ở (các)
  // lượt trước được đánh dấu trong meta (xem markLegacyAppended) — lọc ra để
  // không cấp id mới lần nữa và nhân đôi trang.
  const done = getLegacyAppendedIds(workspace.doc)
  const remaining = { ...source, pages: source.pages.filter((p) => !done.has(p.id)) }
  const existing = listPages(workspace.doc)
  const startOrder = existing.reduce((max, p) => Math.max(max, p.order), -1) + 1
  const n = await writeLegacyPages(
    workspace,
    remaining,
    startOrder,
    new Set(existing.map((p) => p.id)),
    (legacyId) => markLegacyAppended(workspace.doc, legacyId),
  )
  // KHÁC nhánh tự động (marker đặt TRƯỚC vòng ghi — xem doMigrateLegacyIfNeeded):
  // "Chuyển ngay" là hành động người dùng bấm lại được, nên marker chỉ đặt SAU
  // khi ghi xong toàn bộ — thất bại giữa chừng thì hasUnmigratedLegacy vẫn true
  // (banner còn hiện lại sau khi tải trang) và lượt bấm sau tiếp tục đúng chỗ
  // dở dang nhờ danh sách đánh dấu ở trên. Đánh dấu tạm dọn cùng transaction —
  // từ đây marker là chốt chặn duy nhất.
  workspace.doc.transact(() => {
    setMigratedFrom(workspace.doc, 'local-storage-append')
    clearLegacyAppended(workspace.doc)
  })
  return n
}
