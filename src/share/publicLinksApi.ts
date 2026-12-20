import { urlServer } from '../lib/gocServer'
import { readSyncSettings } from '../sync/syncStore'
import { docPhamVi, type PhamVi } from './phamVi'
import { t } from '../i18n/dich'
import { thongDiepLoiServer } from './loiServer'

export type CheDoLink = 'trang' | 'form'

export interface PublicLinkInfo {
  pageId: string
  slug: string
  title: string
  icon: string | null
  createdAt: string
  cheDo: CheDoLink
  /** Server cũ không trả: coi là cong_khai (cùng `docPhamVi`). */
  phamVi: PhamVi
}

/** Cấu hình một link của chính mình — `GET /api/public/link/:slug`. */
export interface CauHinhLink {
  slug: string
  pageId: string
  title: string
  icon: string | null
  cheDo: CheDoLink
  yeuCauDanhTinh: boolean
  dongNhan: boolean
  soPhanHoi: number
  /** Server cũ không trả: coi là cong_khai. */
  phamVi: PhamVi
}

/**
 * Lỗi REST link công khai.
 *
 * `status` là mã HTTP, hoặc `null` khi hỏng TRƯỚC lúc có phản hồi (chưa có khoá
 * API, mất mạng). Caller cần nó để phân biệt 404 — nghĩa là link đã biến mất
 * khỏi server (bị thu hồi ở tab/thiết bị khác) nên trạng thái "đang công khai"
 * ở client là SAI và phải sửa — với lỗi mạng/5xx, nơi trạng thái client vẫn
 * đúng và chỉ nên thử lại sau.
 */
export class PublicLinkError extends Error {
  readonly status: number | null
  /** Mã lỗi `{ error }` server trả (vd `chua-co-chat-id`) — `null` khi không có/không parse được. */
  readonly ma: string | null
  constructor(message: string, status: number | null, ma: string | null = null) {
    super(message)
    this.name = 'PublicLinkError'
    this.status = status
    this.ma = ma
  }
}

/** `true` khi lỗi cho biết link không còn tồn tại phía server. */
export function laLinkDaBienMat(error: unknown): boolean {
  return error instanceof PublicLinkError && error.status === 404
}

/**
 * Câu báo cho người dùng khi PATCH meta link công khai hỏng.
 *
 * `status: null` (chưa có khoá) và `401` (khoá hết hạn) KHÔNG cùng hạng với lỗi
 * mạng: chúng nghĩa là MỌI thao tác đồng bộ sau đó cũng hỏng, không riêng lần
 * này — nên dùng thẳng câu hướng dẫn sửa mà `goi()` đã đặt sẵn. Còn lại là sự cố
 * nhất thời, nói đúng phạm vi đó.
 */
export function thongDiepLoiCapNhatLink(error: unknown): string {
  if (error instanceof PublicLinkError && (error.status === null || error.status === 401)) {
    return error.message
  }
  return t('khung.chiaSe.api.khongCapNhatIcon')
}

/**
 * Wrapper REST cho link công khai. Cùng khuôn xử lý lỗi với files/fileUpload.ts:
 * mã lỗi server đã biết dựng câu theo ngôn ngữ UI, mã lạ rơi về `message` server, 401 có câu riêng,
 * còn lại kèm mã HTTP.
 *
 * KHÔNG BAO GIỜ được import từ src/public/** — module này đọc apiKey ở
 * localStorage, mà bundle trang công khai phục vụ khách vãng lai
 * (publicBundleIsolation.test.ts khoá điều này).
 *
 * Export (thay vì giữ riêng file) để `formPhanHoiApi.ts` dùng chung — cùng một
 * khuôn xử lý lỗi, không tạo bản sao thứ hai.
 *
 * Nhận URL đã qua `urlServer`, không tự thêm gốc server.
 */
export async function goiChiaSe(duongDan: string, init: RequestInit = {}): Promise<unknown> {
  const { apiKey } = readSyncSettings()
  if (apiKey === null) {
    throw new PublicLinkError(
      t('khung.chiaSe.api.chuaKetNoiChiaSe'),
      null,
    )
  }
  const res = await fetch(duongDan, {
    ...init,
    headers: { ...init.headers, Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
  })
  if (!res.ok) {
    if (res.status === 401) {
      throw new PublicLinkError(t('khung.chiaSe.api.keyHetHan'), 401)
    }
    const duPhong = (): string => t('khung.chiaSe.api.httpChiaSe', { ma: res.status })
    // Body không phải JSON (proxy chết giữa đường) thì chỉ còn câu chung kèm mã HTTP.
    const than: unknown = await res.json().catch(() => null)
    const ma = typeof than === 'object' && than !== null && typeof (than as { error?: unknown }).error === 'string'
      ? (than as { error: string }).error
      : null
    throw new PublicLinkError(thongDiepLoiServer(than, duPhong), res.status, ma)
  }
  // 204 (No Content) không có body — gọi res.json() sẽ ném lỗi parse.
  if (res.status === 204) return null
  return res.json()
}

export async function listPublicLinks(): Promise<PublicLinkInfo[]> {
  const links = ((await goiChiaSe(urlServer('/api/public'))) as { links: (Omit<PublicLinkInfo, 'phamVi'> & { phamVi?: unknown })[] }).links
  return links.map((l) => ({ ...l, phamVi: docPhamVi(l.phamVi) }))
}

/** `phamVi`: tạo thẳng `dich_danh` — server cũ bỏ qua và tạo cong_khai như trước. */
export async function createPublicLink(
  pageId: string,
  title: string,
  icon?: string,
  cheDo?: CheDoLink,
  phamVi?: PhamVi,
): Promise<{ slug: string; cheDo: CheDoLink }> {
  const body = (await goiChiaSe(urlServer('/api/public'), { method: 'POST', body: JSON.stringify({ pageId, title, icon, cheDo, phamVi }) })) as { slug: string; cheDo?: unknown }
  // Server cũ không trả `cheDo` — publish mới luôn ở 'trang'.
  return { slug: body.slug, cheDo: body.cheDo === 'form' ? 'form' : 'trang' }
}

export async function updatePublicLink(slug: string, title: string, icon?: string): Promise<void> {
  await goiChiaSe(urlServer(`/api/public/link/${encodeURIComponent(slug)}`), {
    method: 'PATCH',
    body: JSON.stringify({ title, icon }),
  })
}

export async function revokePublicLink(slug: string): Promise<void> {
  await goiChiaSe(urlServer(`/api/public/link/${encodeURIComponent(slug)}`), { method: 'DELETE' })
}

export async function docLinkCongKhai(slug: string): Promise<CauHinhLink> {
  const b = (await goiChiaSe(urlServer(`/api/public/link/${encodeURIComponent(slug)}`))) as Omit<CauHinhLink, 'phamVi'> & { phamVi?: unknown }
  return { ...b, phamVi: docPhamVi(b.phamVi) }
}

/** Chỉ gửi trường CÓ MẶT — server không áp "rỗng = xoá" cho các trường này. */
export async function capNhatCauHinhLink(
  slug: string,
  patch: { cheDo?: CheDoLink; yeuCauDanhTinh?: boolean; dongNhan?: boolean; thongBao?: boolean; phamVi?: PhamVi },
): Promise<void> {
  await goiChiaSe(urlServer(`/api/public/link/${encodeURIComponent(slug)}`), { method: 'PATCH', body: JSON.stringify(patch) })
}

/** Danh sách email được mời của link CỦA MÌNH. */
export async function docDanhSachMoi(slug: string): Promise<string[]> {
  return ((await goiChiaSe(urlServer(`/api/public/link/${encodeURIComponent(slug)}/moi`))) as { emails: string[] }).emails
}

/**
 * Thay CẢ danh sách (server dedupe + chuẩn hoá). 400 chỉ ném câu chung
 * "Thao tác chia sẻ thất bại (HTTP 400)" — server trả `{ error: 'bad-request',
 * email }` KHÔNG có `message`, và `thongDiepLoiServer` chỉ lấy câu từ `message` khi có; email
 * sai đầu tiên nằm trong body nhưng chưa được lộ ra qua `PublicLinkError`.
 */
export async function datDanhSachMoi(slug: string, emails: string[]): Promise<void> {
  await goiChiaSe(urlServer(`/api/public/link/${encodeURIComponent(slug)}/moi`), { method: 'PUT', body: JSON.stringify({ emails }) })
}
