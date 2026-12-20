import { urlServer } from '../lib/gocServer'
import type { QuestionKind } from '../blocknote/blocks/form/formModel'
import { goiChiaSe } from './publicLinksApi'
import { t } from '../i18n/dich'
import type { PhamVi } from './phamVi'

/** Một dòng trong danh sách phản hồi — đủ để hiển thị bảng, chưa có câu trả lời. */
export interface PhanHoiGon {
  id: string
  ten: string | null
  email: string | null
  nopLuc: string
  /** User SSO đã nộp; undefined (server cũ) hay null = tự khai/khách. */
  nguoiDungId?: string | null
  /** Phạm vi link LÚC NỘP (snapshot); undefined = server cũ. "(xác minh)" chỉ có nghĩa khi 'dich_danh'. */
  phamViLucNop?: PhamVi
}

/** Snapshot câu hỏi LÚC NỘP — hiển thị phản hồi phải đọc từ đây, không từ doc hiện tại. */
export interface CauHoiSnapshot {
  blockId: string
  key: string
  prompt: string
  kind: QuestionKind
  options: { id: string; label: string }[]
  unit: string
  scaleMax: number
  /** Hàng cũ (nộp trước khi có câu hỏi bắt buộc) không có trường này — coi như `false`. */
  batBuoc?: boolean
}

export interface PhanHoiChiTiet extends PhanHoiGon {
  docName: string
  cauHoi: CauHoiSnapshot[]
  traLoi: Record<string, string[]>
}

const duong = (pageId: string) => urlServer(`/api/form/${encodeURIComponent(pageId)}/phan-hoi`)

/** `tong` là số thật trong DB; `tiep` là cursor trang sau — `null` nghĩa là hết. */
export interface DanhSachPhanHoi {
  phanHoi: PhanHoiGon[]
  tong: number
  tiep: string | null
}

export interface TuyChonListPhanHoi {
  gioiHan?: number
  sau?: string | null
}

function queryTrang(t: TuyChonListPhanHoi, chiTiet: boolean): string {
  const q = new URLSearchParams()
  if (chiTiet) q.set('chiTiet', '1')
  if (t.gioiHan !== undefined) q.set('gioiHan', String(t.gioiHan))
  if (t.sau !== undefined && t.sau !== null) q.set('sau', t.sau)
  const s = q.toString()
  return s === '' ? '' : `?${s}`
}

export async function listPhanHoi(pageId: string, tuyChon: TuyChonListPhanHoi = {}): Promise<DanhSachPhanHoi> {
  const body = (await goiChiaSe(`${duong(pageId)}${queryTrang(tuyChon, false)}`)) as { phanHoi: PhanHoiGon[]; tong?: unknown; tiep?: unknown }
  return {
    phanHoi: body.phanHoi,
    // Server cũ không có `tong`/`tiep` — coi như danh sách đã đủ.
    tong: typeof body.tong === 'number' ? body.tong : body.phanHoi.length,
    tiep: typeof body.tiep === 'string' ? body.tiep : null,
  }
}

export async function docPhanHoi(pageId: string, id: string): Promise<PhanHoiChiTiet> {
  return (await goiChiaSe(`${duong(pageId)}?id=${encodeURIComponent(id)}`)) as PhanHoiChiTiet
}

export async function xoaPhanHoi(pageId: string, id: string): Promise<void> {
  await goiChiaSe(`${duong(pageId)}/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

/**
 * Xoá vĩnh viễn trang: dọn phản hồi + mốc đã xem của cả lô pageId trong một
 * request (server `POST /api/form/xoa-phan-hoi`). Trả số phản hồi đã xoá.
 */
export async function xoaHetPhanHoi(pageIds: readonly string[]): Promise<number> {
  if (pageIds.length === 0) return 0
  const body = (await goiChiaSe(urlServer('/api/form/xoa-phan-hoi'), { method: 'POST', body: JSON.stringify({ pageIds }) })) as { daXoa?: unknown }
  return typeof body.daXoa === 'number' ? body.daXoa : 0
}

/** Trang lớn nhất server cho phép (`GIOI_HAN_PHAN_HOI_TOI_DA`) — trần form 1000 → ≤ 5 request. */
const GIOI_HAN_CHI_TIET = 200

/**
 * Tải HẾT chi tiết (tab Tổng hợp, Xuất CSV) — thay vì `Promise.all` hàng trăm GET.
 * Lỗi giữa chừng ném luôn: nửa danh sách mà tổng hợp là con số sai.
 */
export async function docTatCaPhanHoi(pageId: string, onTienDo?: (daTai: number, tong: number) => void): Promise<PhanHoiChiTiet[]> {
  const ra: PhanHoiChiTiet[] = []
  let sau: string | null = null
  const daThay = new Set<string>()
  for (;;) {
    const body = (await goiChiaSe(`${duong(pageId)}${queryTrang({ gioiHan: GIOI_HAN_CHI_TIET, sau }, true)}`)) as { phanHoi: Partial<PhanHoiChiTiet>[]; tong?: unknown; tiep?: unknown }
    for (const p of body.phanHoi) {
      if (!Array.isArray(p.cauHoi) || p.traLoi === undefined) throw new Error(t('khung.form.api.chuaCapNhat'))
      ra.push(p as PhanHoiChiTiet)
    }
    onTienDo?.(ra.length, typeof body.tong === 'number' ? body.tong : ra.length)
    const tiep = typeof body.tiep === 'string' ? body.tiep : null
    if (tiep === null) return ra
    // Cursor lặp lại = server hỏng/giả — không được xoay vô tận.
    if (daThay.has(tiep)) throw new Error(t('khung.form.api.phanTrangLap'))
    daThay.add(tiep)
    sau = tiep
  }
}

// Cờ cấp module: warn MỘT lần mỗi phiên khi entry sai dạng bị lọc — poll 60 s
// mà warn mỗi lượt là spam console, còn im lặng hẳn là server trả sai hình mãi
// không ai biết.
let daCanhBaoEntryLoc = false

/** Badge chưa xem: `{ pageId: số }`, chỉ số nguyên > 0 — kiểm hình dạng trước khi tin. */
export async function layChuaXem(): Promise<Record<string, number>> {
  const body = await goiChiaSe(urlServer('/api/form/chua-xem'))
  if (body === null || typeof body !== 'object' || Array.isArray(body)) throw new Error(t('khung.form.api.chuaXemSaiDang'))
  const ra: Record<string, number> = {}
  let soBiLoc = 0
  for (const [k, v] of Object.entries(body as Record<string, unknown>)) {
    if (typeof v === 'number' && Number.isInteger(v) && v > 0) ra[k] = v
    // `0` là hợp lệ về hình dạng (chỉ không đáng hiện) — không tính là bị lọc.
    else if (v !== 0) soBiLoc += 1
  }
  if (soBiLoc > 0 && !daCanhBaoEntryLoc) {
    daCanhBaoEntryLoc = true
    console.warn('[chua-xem] Dropped malformed entries.', { soBiLoc })
  }
  return ra
}

export async function danhDauDaXem(pageId: string): Promise<void> {
  await goiChiaSe(urlServer(`/api/form/${encodeURIComponent(pageId)}/da-xem`), { method: 'PATCH' })
}
