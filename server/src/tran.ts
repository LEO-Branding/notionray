import type { TranNguoiDung } from './config.js'
import type { Db } from './db.js'
import { livePageDocNames, workspaceDocName } from './orphanGc.js'

export type LoaiTran = 'tep' | 'trang' | 'linkCongKhai' | 'longTiengNgay'

/**
 * Lý do từ chối. `message` là câu tiếng Anh dự phòng đưa thẳng vào JSON; `loai` + `gioiHan`
 * là phần máy đọc được để client dựng câu theo ngôn ngữ của nó (số = MB cho
 * `he_thong`/`tai_khoan`, số link/trang/lượt cho các loại còn lại).
 */
export interface LoiTran {
  message: string
  loai: 'he_thong' | 'tai_khoan' | 'trang' | 'link' | 'long_tieng_ngay'
  gioiHan: number
}

type DbTran = Pick<
  Db,
  'docNguoiDung' | 'sumFileBytes' | 'fetchDocument' | 'demLinkCongKhai' | 'sumFileBytesToanBo' | 'demTaskWorker24h'
>

/**
 * Số trang CÒN TRONG WORKSPACE của một người (tính cả Thùng rác — xoá mềm chỉ
 * đặt `deletedAt`, key vẫn nằm trong map `pages`; xoá HẲN mới gỡ key).
 *
 * KHÔNG đếm dòng bảng `documents`: xoá hẳn một trang chỉ gỡ meta khỏi
 * workspace, dòng `documents` của nó nằm lại tới khi `orphanGc` dọn (ân hạn
 * 30 ngày). Đếm theo dòng thì người vừa dọn sạch Thùng rác vẫn "đủ trần" thêm
 * một tháng, trong khi thông điệp bảo họ "xoá bớt trang" — chỉ sai đường.
 *
 * `boQuaDoc`: doc page đang được mở. Trang mới được ghi vào workspace TRƯỚC
 * khi doc page của nó mở, và persist debounce 2s có thể đã kịp ghi — không
 * trừ chính nó thì người có N-1 trang bị chặn tạo trang thứ N (lệch một).
 */
export async function demTrangSong(db: Pick<Db, 'fetchDocument'>, owner: string, boQuaDoc?: string): Promise<number> {
  const data = await db.fetchDocument(workspaceDocName(owner))
  if (data === null) return 0
  return livePageDocNames(owner, data).filter((n) => n !== boQuaDoc).length
}

/**
 * Trần theo user cho bản free. Trả `null` khi được phép, `LoiTran` khi
 * từ chối (nơi gọi đưa `message` thẳng vào JSON, kèm `loai` + số giới hạn). Admin không bị trần. Key chưa có
 * dòng `nguoi_dung` (cấp trước SSO) coi như user thường — an toàn hơn là mở.
 */
export async function kiemTran(
  db: DbTran,
  tran: TranNguoiDung,
  owner: string,
  loai: LoaiTran,
  themBytes = 0,
  boQuaDoc?: string,
): Promise<LoiTran | null> {
  if (loai === 'tep') {
    // System-wide cap applies to everyone, admin included: the per-owner cap
    // exempts admins, and the real ceiling is the VPS disk.
    const tong = await db.sumFileBytesToanBo()
    if (tong + themBytes > tran.tepMbHeThong * 1024 * 1024) {
      return {
        message: `The system file storage is full (${tran.tepMbHeThong} MB) — clear out old audio.`,
        loai: 'he_thong',
        gioiHan: tran.tepMbHeThong,
      }
    }
  }
  const nd = await db.docNguoiDung(owner)
  if (nd?.role === 'admin') return null
  switch (loai) {
    case 'tep': {
      const daDung = await db.sumFileBytes(owner)
      return daDung + themBytes > tran.tepMb * 1024 * 1024
        ? {
            message: `Storage is full (${tran.tepMb} MB per account) — delete some old files.`,
            loai: 'tai_khoan',
            gioiHan: tran.tepMb,
          }
        : null
    }
    case 'trang': {
      return (await demTrangSong(db, owner, boQuaDoc)) >= tran.trang
        ? {
            message: `You have reached the limit of ${tran.trang} pages for a free account (Trash included) — permanently delete some old pages from the Trash.`,
            loai: 'trang',
            gioiHan: tran.trang,
          }
        : null
    }
    case 'linkCongKhai': {
      return (await db.demLinkCongKhai(owner)) >= tran.linkCongKhai
        ? {
            message: `You have reached the limit of ${tran.linkCongKhai} public links — remove an old link first.`,
            loai: 'link',
            gioiHan: tran.linkCongKhai,
          }
        : null
    }
    case 'longTiengNgay': {
      const message = await kiemTranLongTiengNgay(db, tran, owner)
      return message === null ? null : { message, loai: 'long_tieng_ngay', gioiHan: tran.longTiengNgay }
    }
    default: {
      const _x: never = loai
      return _x
    }
  }
}

/** Câu trả `het_luot_ngay`. POST task chặn bằng lượt chèn atomic `taoTaskTrongTranNgay`;
 *  `kiemTran(..., 'longTiengNgay')` là lối vào trần chung, cùng câu này. */
export const THONG_DIEP_HET_LUOT_NGAY = "You have used up today's dubbing quota — try again in 24 hours."

/**
 * Trần task lồng tiếng trong 24 giờ trượt (phụ đề không tính, xem `demTaskWorker24h`). Tách khỏi
 * `kiemTran` với `Pick` hẹp vì `agentTasks.ts` gọi bằng `TaskDb`, vốn không có
 * `sumFileBytes`/`fetchDocument`. Admin được miễn; chưa có dòng `nguoi_dung`
 * coi như user thường.
 */
export async function kiemTranLongTiengNgay(
  db: Pick<Db, 'docNguoiDung' | 'demTaskWorker24h'>,
  tran: TranNguoiDung,
  owner: string,
): Promise<string | null> {
  if ((await db.docNguoiDung(owner))?.role === 'admin') return null
  return (await db.demTaskWorker24h(owner)) >= tran.longTiengNgay
    ? THONG_DIEP_HET_LUOT_NGAY
    : null
}

/** Hàng rào cuối cho số trang: chỉ doc `page:` CHƯA tồn tại mới tính là tạo mới. */
export async function kiemTaoDoc(
  db: DbTran & Pick<Db, 'fetchDocumentUpdatedAt'>,
  tran: TranNguoiDung,
  owner: string,
  documentName: string,
): Promise<string | null> {
  if (!documentName.startsWith(`${owner}/page:`)) return null
  if ((await db.fetchDocumentUpdatedAt(documentName)) !== null) return null
  return (await kiemTran(db, tran, owner, 'trang', 0, documentName))?.message ?? null
}

/**
 * Trần phản hồi theo FORM, không theo user: nó chặn một form bị spam, còn trần
 * user (`kiemTran`) chặn một tài khoản chiếm tài nguyên. Không nhét vào
 * `switch` của `kiemTran` vì chữ ký đó không có `docName`.
 *
 * KHÔNG miễn admin (khác `kiemTran`): trần này chặn ghi của KHÁCH VÃNG LAI vào
 * form, không phải ghi của chính chủ tài khoản — chủ form production là admin
 * nên miễn admin từng biến trần này thành mã chết. Do đó hàm không còn cần tra
 * `docNguoiDung`/`owner` — `docName` đã đủ để đếm, không có nhánh nào phân biệt
 * theo chủ nữa (khác bản trước đợt vá này).
 */
export async function kiemTranPhanHoi(
  db: Pick<Db, 'demPhanHoi'>,
  tran: TranNguoiDung,
  docName: string,
): Promise<string | null> {
  return (await db.demPhanHoi(docName)) >= tran.phanHoiMoiForm ? thongDiepTranPhanHoi() : null
}

/**
 * Một câu cho cả hai nơi từ chối: tiền kiểm ở trên (rẻ, không khoá) và chốt
 * cứng trong `insertPhanHoi` (đếm + ghi một transaction) — khách
 * không được thấy hai thông điệp khác nhau cho cùng một lý do.
 */
export function thongDiepTranPhanHoi(): string {
  return 'This form has reached the maximum number of responses allowed — the owner needs to delete some before it can accept more.'
}
