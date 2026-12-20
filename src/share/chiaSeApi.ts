import { urlServer } from '../lib/gocServer'
import { goiChiaSe, type CheDoLink } from './publicLinksApi'

/** Một dòng "Được chia sẻ với tôi". `chuEmail` null = chủ là namespace cũ → UI hiện "—". */
export interface ChiaSeVoiToi {
  slug: string
  pageId: string
  title: string
  icon: string | null
  cheDo: CheDoLink
  chuEmail: string | null
}

/**
 * `khongCoEmail`: key namespace cũ không có hàng `nguoi_dung`
 * → không ai mời được, danh sách rỗng là "tài khoản này không nhận được lời
 * mời" chứ không phải "chưa ai chia sẻ". Server cũ không trả → false.
 */
export async function layChiaSeVoiToi(): Promise<{ items: ChiaSeVoiToi[]; khongCoEmail: boolean }> {
  const b = (await goiChiaSe(urlServer('/api/chia-se/voi-toi'))) as { items: ChiaSeVoiToi[]; khongCoEmail?: unknown }
  return { items: b.items, khongCoEmail: b.khongCoEmail === true }
}

/** Chỉ admin — user thường nhận PublicLinkError 403 (`ma: 'forbidden'`); caller quyết định ẩn droplist. */
export async function layDanhSachNguoiDung(): Promise<{ id: string; email: string }[]> {
  return ((await goiChiaSe(urlServer('/api/nguoi-dung'))) as { items: { id: string; email: string }[] }).items
}
