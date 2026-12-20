/**
 * Nháp và nộp của trang form công khai. Thuần TS, không React, không import
 * gì ngoài bundle công khai (gate publicBundleIsolation).
 */
import { headerBearer } from './khoaDangNhap'

export interface NhapForm {
  ten: string
  email: string
  traLoi: Record<string, string[]>
}

export const NHAP_RONG: NhapForm = { ten: '', email: '', traLoi: {} }

export function khoaNhap(slug: string): string {
  return `notion-test:form-nhap:${slug}`
}

function laTraLoi(v: unknown): v is Record<string, string[]> {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return false
  return Object.values(v as Record<string, unknown>).every(
    (gia) => Array.isArray(gia) && gia.every((g) => typeof g === 'string'),
  )
}

/** Nháp hỏng hay storage bị chặn (Safari private) → rỗng, không ném. */
export function docNhap(slug: string, storage: Storage = localStorage): NhapForm {
  try {
    const raw = storage.getItem(khoaNhap(slug))
    if (raw === null) return NHAP_RONG
    const r = JSON.parse(raw) as Record<string, unknown>
    if (r === null || typeof r !== 'object' || !laTraLoi(r.traLoi)) return NHAP_RONG
    return { ten: typeof r.ten === 'string' ? r.ten : '', email: typeof r.email === 'string' ? r.email : '', traLoi: r.traLoi }
  } catch {
    return NHAP_RONG
  }
}

/**
 * `false` khi storage từ chối (Safari private, đầy quota): nộp vẫn đi thẳng từ
 * state, nhưng UI phải biết để không hứa "câu trả lời vẫn được giữ trên máy này".
 */
export function ghiNhap(slug: string, nhap: NhapForm, storage: Storage = localStorage): boolean {
  try {
    storage.setItem(khoaNhap(slug), JSON.stringify(nhap))
    return true
  } catch {
    return false
  }
}

export function xoaNhap(slug: string, storage: Storage = localStorage): void {
  try {
    storage.removeItem(khoaNhap(slug))
  } catch {
    // như trên
  }
}

export type KetQuaNop =
  | { kind: 'xong'; id: string }
  | { kind: 'da-dong' }
  /** 409 da-nop — form đích danh, người này đã nộp (đua hai tab); UI xoá nháp như sau khi nộp xong. */
  | { kind: 'da-nop' }
  | { kind: 'loi-cau'; blockId: string | null; ma: 'cau-hoi-la' | 'tra-loi-sai' }
  /**
   * `blockIds` = MỌI câu bắt buộc còn thiếu theo thứ tự tài liệu; server cũ chỉ trả `blockId` → `[blockId]`. `blockId` luôn = phần tử đầu.
   */
  | { kind: 'loi-cau'; blockId: string | null; ma: 'thieu-bat-buoc'; blockIds: string[] }
  | { kind: 'thieu-danh-tinh' }
  /** 413 — rút ngắn câu trả lời rồi gửi lại. */
  | { kind: 'qua-lon' }
  /** 429 rate-limit — thử lại sau. */
  | { kind: 'qua-tai' }
  /** 429 form ĐẦY — vĩnh viễn tới khi chủ xoá bớt. `message` (server soạn, tiếng Anh) KHÔNG được UI
   * dùng: chữ hiển thị lấy từ catalog `loiServer.qua-tran` để người xem thấy đúng ngôn ngữ. */
  | { kind: 'qua-tran'; message: string | null }
  | { kind: 'khong-ton-tai' }
  /** 401 — form đích danh mà khoá trên máy hết hạn/bị thu hồi giữa chừng: phải đăng nhập lại, "thử lại" vô ích. */
  | { kind: 'can-dang-nhap' }
  /** 403 — chủ đã gỡ email này khỏi danh sách mời sau khi khách mở trang. */
  | { kind: 'khong-duoc-moi' }
  | { kind: 'loi' }

/**
 * Mã 400 server có thể trả (`KetQuaKiemTraLoi['ma']` + `thieu-danh-tinh`),
 * chép tay vì bundle công khai không import `server/`. Map TỪNG mã thay vì
 * if-chain: server thêm mã mới thì rơi về `loi` chung có chủ đích, còn quên
 * một mã đã biết thì `never` ở default đỏ ngay.
 */
const MA_400_DS = ['thieu-danh-tinh', 'cau-hoi-la', 'tra-loi-sai', 'thieu-bat-buoc', 'tra-loi-sai-dang'] as const
type MaLoi400 = (typeof MA_400_DS)[number]
const MA_400 = new Set<string>(MA_400_DS)
function doc400(ma: MaLoi400, blockId: string | null, blockIds: unknown): KetQuaNop {
  switch (ma) {
    case 'thieu-danh-tinh':
      return { kind: 'thieu-danh-tinh' }
    case 'cau-hoi-la':
    case 'tra-loi-sai':
      return { kind: 'loi-cau', blockId, ma }
    case 'thieu-bat-buoc': {
      const ds = Array.isArray(blockIds) ? blockIds.filter((b): b is string => typeof b === 'string') : blockId === null ? [] : [blockId]
      return { kind: 'loi-cau', blockId, ma, blockIds: ds }
    }
    // `traLoi` không phải object — UI luôn gửi object nên chỉ ai gọi API tay mới gặp.
    case 'tra-loi-sai-dang':
      return { kind: 'loi' }
    default: {
      const _x: never = ma
      return _x
    }
  }
}

export async function nopForm(slug: string, nhap: NhapForm, fetchFn: typeof fetch = fetch): Promise<KetQuaNop> {
  let res: Response
  try {
    res = await fetchFn(`/api/public/form/${encodeURIComponent(slug)}/nop`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headerBearer() },
      body: JSON.stringify({ ten: nhap.ten.trim(), email: nhap.email.trim(), traLoi: nhap.traLoi }),
    })
  } catch {
    return { kind: 'loi' }
  }
  let body: { id?: unknown; error?: unknown; blockId?: unknown; blockIds?: unknown; message?: unknown } = {}
  try {
    body = (await res.json()) as typeof body
  } catch {
    body = {}
  }
  if (res.status === 201 && typeof body.id === 'string') return { kind: 'xong', id: body.id }
  if (res.status === 409) return body.error === 'da-nop' ? { kind: 'da-nop' } : { kind: 'da-dong' }
  // 404: link đã bị thu hồi hoặc chủ đã chuyển link về chế độ Trang GIỮA lúc
  // khách đang điền — không phải lỗi mạng, giữ nháp nhưng đừng gợi ý "thử lại".
  // Riêng `chua-dong-bo` (server chưa có bytes của doc — chủ vừa phát hành,
  // đang đồng bộ) là TẠM THỜI: rơi về `loi` để khách còn nút Gửi mà thử lại.
  if (res.status === 404) return body.error === 'chua-dong-bo' ? { kind: 'loi' } : { kind: 'khong-ton-tai' }
  // Cả 401 `can-dang-nhap` (không Bearer) lẫn 401 `unauthorized` (Bearer hỏng)
  // đều cùng một lối ra cho khách: đăng nhập lại.
  if (res.status === 401) return { kind: 'can-dang-nhap' }
  if (res.status === 403) return { kind: 'khong-duoc-moi' }
  if (res.status === 413) return { kind: 'qua-lon' }
  // Hai 429 khác hẳn nhau: `qua-tran` là form đầy (thử lại vô ích, chỉ chủ
  // xoá bớt mới hết), còn lại là rate-limit — gộp là bảo khách "thử lại sau"
  // với một form không bao giờ nhận nữa.
  if (res.status === 429) {
    if (body.error === 'qua-tran') return { kind: 'qua-tran', message: typeof body.message === 'string' ? body.message : null }
    return { kind: 'qua-tai' }
  }
  if (res.status === 400 && typeof body.error === 'string' && MA_400.has(body.error)) {
    return doc400(body.error as MaLoi400, typeof body.blockId === 'string' ? body.blockId : null, body.blockIds)
  }
  return { kind: 'loi' }
}
