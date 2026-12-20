// Nhãn trang. File này phải giữ 0 import: nó
// được `persistence/storage.ts` value-import ở đường nhập file (nằm trên đồ
// thị tải ĐẦU TIÊN của app) — cùng kỷ luật với `baiBlog.ts`, gate ở
// `storage.test.ts`. Muốn thêm helper đọc Y.Map thì đặt ở workspace.ts.
//
// Khác `dichPhatHanh` (tên cấu hình, regex chặt): nhãn là chữ hiển thị tự do
// — chỉ trim + gộp khoảng trắng, giữ hoa/thường và dấu. Trùng nhau xét theo
// `khoaNhan` (hạ hoa/thường, KHÔNG bỏ dấu — khớp tiền lệ tìm kiếm phân biệt
// dấu): "Kế hoạch" và "kế hoạch" là một nhãn, "ke hoach" là nhãn khác.

export const TRAN_NHAN_MANG = 20
export const TRAN_NHAN_MUC = 40

export interface TrangCoNhan {
  nhan?: readonly string[]
  deletedAt?: string
}

export interface ThongKeNhan {
  nhan: string
  soTrang: number
}

export function chuanHoaMotNhan(s: string): string {
  return s.trim().replace(/\s+/g, ' ')
}

export function khoaNhan(s: string): string {
  return chuanHoaMotNhan(s).toLowerCase()
}

/** Lỗi nhãn: mã kèm tham số, để file này giữ 0 import (không có `t()`); UI tra câu
 *  chữ theo `ma` (NhanTrang). */
export type LoiNhan =
  | { ma: 'quaTranMang'; tran: number }
  | { ma: 'quaTranMuc'; tran: number }
  | { ma: 'rong' }
  | { ma: 'trung' }

/** Lỗi ĐẦU TIÊN; null = hợp lệ. Kiểm trên giá trị đã chuẩn hoá từng mục, nên
 *  "  a " và "a" là trùng. */
export function kiemTraNhan(nhan: readonly string[]): LoiNhan | null {
  if (nhan.length > TRAN_NHAN_MANG) return { ma: 'quaTranMang', tran: TRAN_NHAN_MANG }
  const khoa = new Set<string>()
  for (const tho of nhan) {
    const m = chuanHoaMotNhan(tho)
    if (m === '') return { ma: 'rong' }
    if (m.length > TRAN_NHAN_MUC) return { ma: 'quaTranMuc', tran: TRAN_NHAN_MUC }
    const k = m.toLowerCase()
    if (khoa.has(k)) return { ma: 'trung' }
    khoa.add(k)
  }
  return null
}

/** Đọc KHOAN DUNG — dùng cho CẢ đường đọc Y.Map (listPages) lẫn đường nhập
 *  file (migratePage/importIntoWorkspace), cùng vai `chuanHoaDichPhatHanh`:
 *  mục hỏng bị BỎ (không cắt — cắt tên nhãn là đổi thành nhãn khác), trùng gộp
 *  giữ dạng viết đầu tiên. Luôn trả mảng MỚI: Y.Map trả đúng tham chiếu đã
 *  lưu, để lọt ra ngoài là caller sửa được CRDT ngoài transact. */
export function chuanHoaNhan(v: unknown): string[] | undefined {
  if (!Array.isArray(v)) return undefined
  const ra: string[] = []
  const khoa = new Set<string>()
  for (const tho of v) {
    if (typeof tho !== 'string') continue
    const m = chuanHoaMotNhan(tho)
    if (m === '' || m.length > TRAN_NHAN_MUC) continue
    const k = m.toLowerCase()
    if (khoa.has(k)) continue
    khoa.add(k)
    ra.push(m)
    if (ra.length === TRAN_NHAN_MANG) break
  }
  return ra.length === 0 ? undefined : ra
}

export function coNhan(trang: TrangCoNhan, nhan: string): boolean {
  const k = khoaNhan(nhan)
  return trang.nhan?.some((n) => khoaNhan(n) === k) === true
}

/** Trang SỐNG có nhãn, giữ thứ tự `pages` (sidebar hiện danh sách phẳng). */
export function locTrangTheoNhan<T extends TrangCoNhan>(pages: readonly T[], nhan: string): T[] {
  return pages.filter((p) => p.deletedAt === undefined && coNhan(p, nhan))
}

/** Mọi nhãn trong kho (trang sống) kèm số trang — gộp theo khoá, hiển thị
 *  dạng viết ĐẦU TIÊN gặp theo thứ tự `pages`. Sắp: nhiều trang trước, hoà
 *  thì theo bảng chữ cái tiếng Việt. */
export function tatCaNhan(pages: readonly TrangCoNhan[]): ThongKeNhan[] {
  const theoKhoa = new Map<string, ThongKeNhan>()
  for (const p of pages) {
    if (p.deletedAt !== undefined || p.nhan === undefined) continue
    for (const n of p.nhan) {
      const k = khoaNhan(n)
      const co = theoKhoa.get(k)
      if (co === undefined) theoKhoa.set(k, { nhan: chuanHoaMotNhan(n), soTrang: 1 })
      else co.soTrang += 1
    }
  }
  return [...theoKhoa.values()].sort(
    (a, b) => b.soTrang - a.soTrang || a.nhan.localeCompare(b.nhan, 'vi'),
  )
}
