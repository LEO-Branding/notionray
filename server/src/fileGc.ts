// Reclaims dub sprites nobody references any more.
// `file_refs` is a cache of "which page mentions which file": /xong fills it
// for worker output, this job refreshes it from page BLOCK content so
// hand-pasted, hand-uploaded (audio/video/file/image blocks) or
// version-restored references count too. Only pages whose
// `documents.updated_at` moved since the last run are decoded.
import type { BoChuyenDoi, ThamChieuFile } from './agentApi.js'
import type { Db, DocumentDataRow, FileRefMoi } from './db.js'
import { liveDocNames } from './orphanGc.js'

export const FILE_GRACE_MS = 30 * 24 * 60 * 60 * 1000
export const TEN_MOC = 'file_refs'
const TIEN_TO = '/api/files/'
const TEN_TRANG = /^([^/]+)\/page:([A-Za-z0-9_-]{1,64})$/

export interface KetQuaFileGc { trangDaQuet: number; trangLoi: number; fileDaXoa: number; byteDaXoa: number }

export function refsTuThamChieu(owner: string, pageId: string, thamChieu: ThamChieuFile[], nguon: 'quet' | 'backfill'): FileRefMoi[] {
  const ra: FileRefMoi[] = []
  for (const t of thamChieu) {
    if (!t.url.startsWith(TIEN_TO)) continue
    ra.push({ fileId: t.url.slice(TIEN_TO.length), owner, pageId, videoId: t.videoId, giong: t.giong, taskId: null, nguon })
  }
  return ra
}

/** Lô mặc định của `duyetTrangTheoMoc` — đủ nhỏ để một lô blob trang vừa RAM
 *  của máy chủ 2 GB, đủ lớn để một kho vài trăm trang chỉ tốn vài round-trip. */
const CO_LO_TRANG = 100

/**
 * Duyệt mọi document khớp `mau` có `updated_at >= moc`, theo lô, dùng chung
 * cho file-GC và backfill.
 *
 * `listDocumentsSau` so mốc bằng `>=` (xem docstring của nó: `>` làm rơi hẳn
 * trang ghi cùng mili giây với max của lô), nên lô sau LUÔN lặp lại các hàng ở
 * biên — bộ `daThay` là thứ biến việc lặp đó thành vô hại. Dừng khi lô trả về
 * ít hơn `limit` hàng (hết bảng) hoặc khi cả lô đều là tên đã thấy (con trỏ
 * không tiến được nữa).
 *
 * HẠN CHẾ ĐÃ BIẾT, CÓ THỂ MẤT DỮ LIỆU (rất khó xảy ra, nhưng đừng đọc nhầm
 * là vô hại): nếu NHIỀU HƠN `limit` trang cùng chung đúng một mili giây
 * `updated_at`, con trỏ đứng yên và phần dư của mili giây đó không được quét.
 * Vì mốc được LƯU đúng mili giây ấy, mọi lượt sau kẹt lại y hệt — những trang
 * đó KHÔNG BAO GIỜ có refs, nên audio người dùng tải tay trong chúng chết sau
 * 30 ngày. Vì vậy lối ra này `console.warn` chứ không im lặng. Muốn hết hẳn
 * thì con trỏ phải là keyset `(updated_at, name)`.
 *
 * Hôm nay không xảy ra vì mọi đường ghi `documents` (`storeDocument`, cả seed)
 * là từng câu autocommit nên `now()` khác nhau theo micro giây. Nó chỉ thành
 * thật nếu ai đó bọc ghi hàng loạt trong MỘT transaction: Postgres `now()` cố
 * định ở đầu transaction, mọi hàng nhận cùng một `updated_at`.
 */
export async function* duyetTrangTheoMoc(
  db: Pick<Db, 'listDocumentsSau'>,
  moc: Date | null,
  mau: string,
  limit = CO_LO_TRANG,
): AsyncGenerator<DocumentDataRow> {
  const daThay = new Set<string>()
  let conTro = moc
  for (;;) {
    const lo = await db.listDocumentsSau(conTro, mau, limit)
    if (lo.length === 0) return
    let moiTrongLo = 0
    let mocLo: Date | null = null
    for (const row of lo) {
      if (mocLo === null || row.updatedAt > mocLo) mocLo = row.updatedAt
      if (daThay.has(row.name)) continue
      daThay.add(row.name)
      moiTrongLo++
      yield row
    }
    if (lo.length < limit) return
    if (moiTrongLo === 0) {
      console.warn(`[file-gc] hơn ${limit} trang cùng một mili-giây updated_at tại ${String(conTro)} — tăng limit`)
      return
    }
    conTro = mocLo
  }
}

export async function runFileGc(
  db: Db,
  chuyenDoi: Pick<BoChuyenDoi, 'docThamChieuFile'>,
  now: Date,
  tran: { tepMbHeThong: number },
  graceMs = FILE_GRACE_MS,
): Promise<KetQuaFileGc> {
  // 1–3. Incremental rescan. A page that fails is logged and skipped — the
  // watermark still moves past it, otherwise one bad page would make every
  // later run re-scan the same batch forever. Its EXISTING refs are kept
  // (dongBoFileRefsCuaTrang is simply not called for it), so nothing is
  // falsely GC'd — the page gets re-derived correctly the next time it is
  // edited and its updated_at moves again.
  // BOUNDED RACE, ACCEPTED: a batch of page blobs is read first and the pages
  // are then synced one at a time, so a `/xong` that lands on page P between
  // the read and P's sync has its fresh refs overwritten by P's stale block
  // list. It self-heals on the next tick (that `/xong` moved P's `updated_at`,
  // so P is re-scanned) and it never deletes a file, because a file only dies
  // after 30 days without a single sighting.
  const moc = await db.docMocGc(TEN_MOC)
  let mocMoi = moc
  let trangLoi = 0
  let trangDaQuet = 0
  for await (const row of duyetTrangTheoMoc(db, moc, '%/page:%')) {
    trangDaQuet++
    const m = TEN_TRANG.exec(row.name)
    if (m === null) continue
    try {
      const thamChieu = chuyenDoi.docThamChieuFile(row.data)
      // `null` = trang không đọc được (xem docstring `docThamChieuFile`). Giữ
      // NGUYÊN refs hiện có — đưa `[]` vào `dongBoFileRefsCuaTrang` là xoá sạch
      // ref của trang, tức GC audio người dùng vẫn đang nghe. Mốc vẫn tiến,
      // cùng lý do với nhánh catch bên dưới.
      if (thamChieu === null) {
        trangLoi++
        console.error('[file-gc] không đọc được khối của trang', row.name)
      } else {
        await db.dongBoFileRefsCuaTrang(m[1], m[2], refsTuThamChieu(m[1], m[2], thamChieu, 'quet'))
      }
    } catch (e) {
      trangLoi++
      console.error('[file-gc] không đồng bộ được refs của trang', row.name, e)
    }
    if (mocMoi === null || row.updatedAt > mocMoi) mocMoi = row.updatedAt
  }
  // Watermark = max(updated_at) of the batch, never `now()`: a page written
  // while we scanned must be picked up next run.
  if (mocMoi !== null && mocMoi !== moc) await db.ghiMocGc(TEN_MOC, mocMoi)

  // 4. Bump every file some LIVE page points at (trash counts as live). An
  // owner whose workspace cannot be read (`liveDocNames` → null) keeps ALL
  // their refs alive — same "null is not empty" rule as runOrphanGc.
  const refs = await db.layMoiFileRefs()
  const liveByOwner = new Map<string, Set<string> | null>()
  for (const r of refs) {
    if (!liveByOwner.has(r.owner)) liveByOwner.set(r.owner, await liveDocNames(db, r.owner))
  }
  const conSong = new Set<string>()
  for (const r of refs) {
    const live = liveByOwner.get(r.owner) ?? null
    if (live === null || live.has(`${r.owner}/page:${r.pageId}`)) conSong.add(r.fileId)
  }
  await db.danhDauDaThay([...conSong], now)

  // 5. Delete audio unseen for the grace period (audio only).
  const daXoa = await db.xoaFileAudioCu(new Date(now.getTime() - graceMs))
  const byteDaXoa = daXoa.reduce((s, f) => s + f.size, 0)
  if (daXoa.length > 0) console.log(`[file-gc] đã xoá ${daXoa.length} audio mồ côi (${(byteDaXoa / 1048576).toFixed(1)} MB)`)

  // 6. Capacity warning.
  const tong = await db.sumFileBytesToanBo()
  if (tong > tran.tepMbHeThong * 1024 * 1024 * 0.8) {
    console.warn(`[file-gc] kho tệp đã dùng ${Math.round(tong / 1048576)} MB / ${tran.tepMbHeThong} MB (> 80 %)`)
  }
  return { trangDaQuet, trangLoi, fileDaXoa: daXoa.length, byteDaXoa }
}
