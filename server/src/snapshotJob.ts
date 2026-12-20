import type { BoChuyenDoi } from './agentApi.js'
import type { Db } from './db.js'
import { runFileGc } from './fileGc.js'
import { liveDocNamesForAll, runOrphanGc } from './orphanGc.js'
import { parseDocumentName } from './collab.js'

export const HOURLY_KEEP = 24
export const DAILY_KEEP = 30
export const SNAPSHOT_INTERVAL_MS = 900_000

export function hourlySlotName(now: Date): string {
  return now.toISOString().slice(0, 13) // 'YYYY-MM-DDTHH'
}
export function dailySlotName(now: Date): string {
  return now.toISOString().slice(0, 10) // 'YYYY-MM-DD'
}

// Chụp bản CRDT hiện hành của mọi document CÒN SỐNG vào slot giờ + ngày, rồi
// tỉa slot cũ.
//
// "Còn sống" = được workspace doc tham chiếu. Doc của trang đã xoá vẫn nằm
// trong bảng documents (Hoàn tác cần nó), nhưng nội dung không bao giờ đổi
// nữa — chụp tiếp chỉ nhân thêm tối đa 54 bản sao y hệt cho mỗi trang đã xoá.
// Snapshot CŨ của chúng vẫn giữ nguyên cho tới khi prune/GC dọn.
export async function runSnapshotRotation(db: Db, now: Date): Promise<void> {
  const hourly = hourlySlotName(now)
  const daily = dailySlotName(now)
  const names = await db.listDocumentNames()
  // Tập doc còn sống của MỌI chủ sở hữu. Owner nào không đọc được workspace thì
  // không góp tên nào vào tập này — doc của họ rơi vào nhánh "không phân tích
  // được / không rõ" bên dưới và vẫn được chụp: thà thừa snapshot còn hơn bỏ
  // sót bản lưu của dữ liệu thật vì một lần đọc lỗi.
  const live = await liveDocNamesForAll(db, names)
  const ownersWithLiveSet = new Set(
    Array.from(live, (n) => parseDocumentName(n)?.owner).filter((o): o is string => o !== undefined),
  )
  for (const name of names) {
    const parsed = parseDocumentName(name)
    // Chỉ bỏ qua khi CHẮC CHẮN doc này mồ côi: tên phân tích được, chủ của nó
    // có danh sách trang sống đọc được, và tên không nằm trong đó.
    if (parsed !== null && ownersWithLiveSet.has(parsed.owner) && !live.has(name)) continue
    const data = await db.fetchDocument(name)
    if (data === null) continue
    await db.insertSnapshotIfMissing(name, 'hourly', hourly, data)
    await db.insertSnapshotIfMissing(name, 'daily', daily, data)
  }
  await db.pruneSnapshots('hourly', HOURLY_KEEP)
  await db.pruneSnapshots('daily', DAILY_KEEP)
}

export interface FileGcDeps { layChuyenDoi: () => BoChuyenDoi | null; tran: { tepMbHeThong: number } }

export function startSnapshotJob(db: Db, fileGc?: FileGcDeps): () => void {
  const timer = setInterval(() => {
    runSnapshotRotation(db, new Date())
      .then(() => runOrphanGc(db, new Date()))
      .then((removed) => {
        if (removed.length > 0) {
          console.log(`[gc] đã xoá ${removed.length} document mồ côi:`, removed.join(', '))
        }
        // Dub-audio GC rides the same tick. Needs the
        // conversion bundle to read page blocks → no-op until it is loaded.
        const chuyenDoi = fileGc?.layChuyenDoi() ?? null
        if (fileGc === undefined || chuyenDoi === null) return
        return runFileGc(db, chuyenDoi, new Date(), fileGc.tran).then(() => undefined)
      })
      .catch((err: unknown) => {
        // Snapshot/GC hỏng không được giết server — chỉ log để điều tra
        console.error('snapshot rotation lỗi:', err)
      })
  }, SNAPSHOT_INTERVAL_MS)
  return () => clearInterval(timer)
}
