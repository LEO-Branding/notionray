// src/lichSuPhienBan/lichSuApi.ts
//
// Client cho hai route lịch sử phiên bản theo trang.
// Chỉ Main.tsx (qua LichSuPhienBanDialog) import file này — nó chạm `sync/`
// nên KHÔNG được lọt vào đồ thị bundle công khai (Editor.tsx).
import { urlServer } from '../lib/gocServer'
import { fetchCoKey } from '../sync/fetchCoKey'
import { readSyncSettings } from '../sync/syncStore'
import { t } from '../i18n'

/** Một bản chụp của trang — hợp đồng với `MocSnapshot` phía server (db.ts). */
export interface MocSnapshot {
  kind: 'hourly' | 'daily'
  name: string
  takenAt: string
  bytes: number
  hash: string
}

export class LoiLichSu extends Error {
  readonly status: number | null
  constructor(message: string, status: number | null) {
    super(message)
    this.status = status
    this.name = 'LoiLichSu'
  }
}

// Hàm chứ không phải hằng: catalog chỉ có sau khi nạp, hằng tính lúc nạp module.
const cauChuaDongBo = (): string => t('khung.lichSu.api.chuaDongBo')
const cau401 = (): string => t('khung.lichSu.api.het401')

async function goi(path: string): Promise<unknown> {
  if (readSyncSettings().apiKey === null) throw new LoiLichSu(cauChuaDongBo(), null)
  let res: Response
  try {
    res = await fetchCoKey(path)
  } catch (e) {
    throw new LoiLichSu(t('khung.lichSu.api.khongKetNoi', { loi: e instanceof Error ? e.message : String(e) }), null)
  }
  if (res.status === 401) throw new LoiLichSu(cau401(), 401)
  if (!res.ok) throw new LoiLichSu(t('khung.lichSu.api.khongDoc', { status: res.status }), res.status)
  try {
    return await (res.json() as Promise<unknown>)
  } catch {
    // Dev không chạy `server/` → Vite trả index.html 200: "Unexpected token '<'"
    // là câu của JSON.parse, không phải của người dùng.
    throw new LoiLichSu(cauSaiDang(), res.status)
  }
}

const cauSaiDang = (): string => t('khung.lichSu.api.saiDang')

const laMoc = (x: unknown): x is MocSnapshot =>
  typeof x === 'object' && x !== null &&
  ((x as MocSnapshot).kind === 'hourly' || (x as MocSnapshot).kind === 'daily') &&
  typeof (x as MocSnapshot).name === 'string' && typeof (x as MocSnapshot).takenAt === 'string' &&
  typeof (x as MocSnapshot).bytes === 'number' && typeof (x as MocSnapshot).hash === 'string'

/** Mọi bản chụp của trang, mới nhất trước (server đã sắp). */
export async function layMocCuaTrang(pageId: string): Promise<MocSnapshot[]> {
  const body = await goi(urlServer(`/api/snapshots/trang/${encodeURIComponent(pageId)}`))
  const moc = (body as { moc?: unknown }).moc
  if (!Array.isArray(moc)) throw new LoiLichSu(cauSaiDang(), null)
  // Ném chứ KHÔNG `filter` câm: lọc bỏ phần tử sai khuôn biến lỗi hợp đồng
  // server↔client (kiểu `MocSnapshot` chép tay hai nơi, `tsc -b` không phủ
  // `server/`) thành "Chưa có bản nào" — người dùng kết luận sai là mất lịch sử.
  if (!moc.every(laMoc)) throw new LoiLichSu(cauSaiDang(), null)
  return moc
}

/** Bytes (Yjs update) của đúng một bản chụp. */
export async function taiBanSnapshot(pageId: string, kind: 'hourly' | 'daily', name: string): Promise<Uint8Array> {
  const body = await goi(urlServer(`/api/snapshots/trang/${encodeURIComponent(pageId)}/${kind}/${encodeURIComponent(name)}`))
  const b64 = (body as { dataBase64?: unknown }).dataBase64
  if (typeof b64 !== 'string') throw new LoiLichSu(t('khung.lichSu.api.banChupSaiDang'), null)
  // Bản chụp cỡ KB–MB, giải mã một lượt là đủ; không cần stream.
  let raw: string
  try {
    raw = atob(b64)
  } catch {
    throw new LoiLichSu(t('khung.lichSu.api.banChupSaiDang'), null)
  }
  return Uint8Array.from(raw, (c) => c.charCodeAt(0))
}
