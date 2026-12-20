// Logic for the one-shot backfill (CLI tail lives in `server/src/backfillFileRefs.ts`).
// After deploying the file store: hash the files that predate the `sha256`
// column and seed `file_refs` from every page's blocks, so the first GC run
// starts incremental. Safe while the server runs: hashes are row-level
// UPDATEs in batches of 20, and each page sync is its own short transaction.
import { createHash } from 'node:crypto'
import type { BoChuyenDoi } from '../agentApi.js'
import type { Db } from '../db.js'
import { duyetTrangTheoMoc, refsTuThamChieu, TEN_MOC } from '../fileGc.js'

const TEN_TRANG = /^([^/]+)\/page:([A-Za-z0-9_-]{1,64})$/
const TEN_SPRITE = /^([A-Za-z0-9_-]{11})-\d+\.m4a$/

export function docVideoIdTuTen(name: string): string | null {
  return TEN_SPRITE.exec(name)?.[1] ?? null
}

export async function chayBackfill(
  db: Db,
  chuyenDoi: Pick<BoChuyenDoi, 'docThamChieuFile'>,
  log: (s: string) => void,
  // `fileLoi` đi ra ngoài (không chỉ vào log): CLI `backfillFileRefs.ts` in
  // NGUYÊN object này làm tổng kết một lượt chạy.
): Promise<{ daBam: number; fileLoi: number; trangDaQuet: number; trangLoi: number; khongRoTrang: number }> {
  let daBam = 0
  let fileLoi = 0
  // A file that fails to hash keeps sha256 NULL, so the next layFileChuaHash
  // would return it again — it is excluded IN THE QUERY instead. Skipping it
  // client-side is not enough: a batch made entirely of broken rows would then
  // look like "no progress" and any break-on-no-progress rule would abandon
  // the rest of the table. Here the loop ends only when the query runs dry.
  const loi = new Set<string>()
  for (;;) {
    const lo = await db.layFileChuaHash(20, [...loi])
    if (lo.length === 0) break
    for (const f of lo) {
      try {
        await db.ghiHashFile(f.id, createHash('sha256').update(f.data).digest('hex'))
        daBam++
      } catch (e) {
        fileLoi++
        loi.add(f.id)
        log(`[backfill] không băm được file ${f.id}: ${e instanceof Error ? e.message : String(e)}`)
      }
    }
  }
  log(`[backfill] đã băm ${daBam} file (${fileLoi} lỗi)`)

  // Quét theo lô (`duyetTrangTheoMoc`, fileGc.ts): backfill chạy một lần trên
  // toàn bộ bảng `documents`, nạp hết blob cùng lúc là đường chắc chắn OOM.
  let trangLoi = 0
  let trangDaQuet = 0
  let moc: Date | null = null
  for await (const row of duyetTrangTheoMoc(db, null, '%/page:%')) {
    trangDaQuet++
    const m = TEN_TRANG.exec(row.name)
    if (m === null) continue
    try {
      const thamChieu = chuyenDoi.docThamChieuFile(row.data)
      // `null` = không đọc được trang, KHÁC `[]` — xem docstring
      // `docThamChieuFile`. Giữ nguyên refs có sẵn thay vì xoá sạch chúng.
      if (thamChieu === null) {
        trangLoi++
        log(`[backfill] không đọc được khối của trang ${row.name}`)
      } else {
        await db.dongBoFileRefsCuaTrang(m[1], m[2], refsTuThamChieu(m[1], m[2], thamChieu, 'backfill'))
      }
    } catch (e) {
      trangLoi++
      log(`[backfill] bỏ qua trang ${row.name}: ${e instanceof Error ? e.message : String(e)}`)
    }
    if (moc === null || row.updatedAt > moc) moc = row.updatedAt
  }
  if (moc !== null) await db.ghiMocGc(TEN_MOC, moc)
  log(`[backfill] đã quét ${trangDaQuet} trang (${trangLoi} lỗi)`)

  const moCoi = await db.layAudioKhongRef()
  for (const f of moCoi) log(`[backfill] không rõ trang: ${f.id} ${f.owner} ${f.name} ${f.size} B videoId=${docVideoIdTuTen(f.name) ?? '?'}`)
  return { daBam, fileLoi, trangDaQuet, trangLoi, khongRoTrang: moCoi.length }
}
