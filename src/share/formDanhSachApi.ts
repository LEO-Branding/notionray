/**
 * Danh sách form của chủ (`GET /api/form`) — TÁCH KHỎI `formPhanHoiApi.ts`
 * cùng lý do với `telegramApi.ts`: `formPhanHoiApi`
 * nằm trong bao đóng tải-ngay của app (App → `useChuaXem`/`xoaHetPhanHoi`), mà
 * chỉ chunk lazy `PanelFormNoiDung` cần danh sách form; để ở đó là mỗi byte
 * (kiểm hình dạng, `tinhTrangThaiForm`) đội `bundleEntrySize` sát trần
 * 193 000 B. Chỉ import module này từ chunk lazy; KHÔNG re-export từ
 * `formPhanHoiApi`.
 */
import { urlServer } from '../lib/gocServer'
import { goiChiaSe } from './publicLinksApi'
import { docPhamVi, type PhamVi } from './phamVi'
import { t } from '../i18n/dich'

export type TrangThaiForm = 'mo' | 'dong' | 'khong-con-form'

export interface FormTomTat {
  pageId: string
  slug: string | null
  title: string
  icon: string | null
  yeuCauDanhTinh: boolean
  dongNhan: boolean
  soPhanHoi: number
  taoLuc: string | null
  trangThai: TrangThaiForm
  thongBao: boolean
  /** Server cũ không trả: coi là cong_khai. */
  phamVi: PhamVi
}

/** Chip trạng thái sau Đóng/Mở nhận — cùng công thức với `GET /api/form` server (`formPhanHoi.ts`). */
export const tinhTrangThaiForm = (dongNhan: boolean): TrangThaiForm => (dongNhan ? 'dong' : 'mo')

export async function layDanhSachForm(): Promise<FormTomTat[]> {
  const body = (await goiChiaSe(urlServer('/api/form'))) as { forms?: unknown } | null
  const forms = body?.forms
  if (!Array.isArray(forms)) throw new Error(t('khung.form.loi.danhSachSaiDang'))
  // Server cũ không có `thongBao` — coi như false, không ném.
  return (forms as (Omit<FormTomTat, 'thongBao' | 'phamVi'> & { thongBao?: unknown; phamVi?: unknown })[])
    .map((f) => ({ ...f, thongBao: f.thongBao === true, phamVi: docPhamVi(f.phamVi) }))
}
