import { urlServer } from '../lib/gocServer'
import { useEffect, useState } from 'react'
import { fetchCoKey } from './fetchCoKey'
import { LoiHttp, laHetPhien } from './loiHttp'
import { readSyncSettings } from './syncStore'

export const NGUOI_DUNG_KEY = 'notion-test:nguoi-dung'

export interface ThongTinNguoiDung {
  id: string
  email: string
  role: 'admin' | 'user'
  /** Server: admin, hoặc cờ DUBBING_MO_CHO_USER bật. Vắng ở cache cũ = chưa biết. */
  dubbing?: boolean
  tran: { tepMb: number; trang: number; linkCongKhai: number }
  daDung: { tepMb: number; trang: number; linkCongKhai: number }
}

let cache: ThongTinNguoiDung | null = null
const listeners = new Set<(v: ThongTinNguoiDung | null) => void>()

function laSo3(o: unknown): o is { tepMb: number; trang: number; linkCongKhai: number } {
  return typeof o === 'object' && o !== null &&
    ['tepMb', 'trang', 'linkCongKhai'].every((k) => typeof (o as Record<string, unknown>)[k] === 'number')
}

function hopLe(o: unknown): o is ThongTinNguoiDung {
  if (typeof o !== 'object' || o === null) return false
  const r = o as Record<string, unknown>
  return typeof r.id === 'string' && typeof r.email === 'string' &&
    (r.role === 'admin' || r.role === 'user') &&
    (r.dubbing === undefined || typeof r.dubbing === 'boolean') && laSo3(r.tran) && laSo3(r.daDung)
}

function datCache(v: ThongTinNguoiDung | null): void {
  cache = v
  try {
    if (v === null) localStorage.removeItem(NGUOI_DUNG_KEY)
    else localStorage.setItem(NGUOI_DUNG_KEY, JSON.stringify(v))
  } catch (error) {
    console.error('[nguoi-dung] Could not save the cache.', error)
  }
  for (const cb of listeners) cb(v)
}

/** Đọc đồng bộ: cache bộ nhớ, rồi localStorage (để lần mở sau không nháy nút AI). */
export function docNguoiDung(): ThongTinNguoiDung | null {
  if (cache !== null) return cache
  try {
    const raw = localStorage.getItem(NGUOI_DUNG_KEY)
    const parsed: unknown = raw === null ? null : JSON.parse(raw)
    if (hopLe(parsed)) cache = parsed
  } catch { /* cache hỏng → coi như chưa có */ }
  return cache
}

export async function taiNguoiDung(): Promise<ThongTinNguoiDung | null> {
  // ĐỐI XỨNG với nhánh catch bên dưới: cache
  // cũ (module lẫn localStorage) có thể còn role/trần của một khoá đã bị thu
  // hồi (vd `ApiKeyModal.thuHoi` tự thu hồi key của chính máy). Không dọn ở
  // đây thì `docNguoiDung()` gọi ngay sau vẫn đọc localStorage ra dữ liệu CŨ —
  // nút AI/Quản lý key hiện sai cho một máy đã mất quyền.
  if (readSyncSettings().apiKey === null) {
    datCache(null)
    return null
  }
  try {
    const res = await fetchCoKey(urlServer('/api/me'))
    if (!res.ok) throw new LoiHttp(res.status)
    const body: unknown = await res.json()
    if (!hopLe(body)) throw new Error('malformed response')
    datCache(body)
    return body
  } catch (error) {
    console.error('[nguoi-dung] Could not load /api/me.', error)
    // App offline-first: mất mạng / 5xx là trạng thái
    // bình thường, KHÔNG phải bằng chứng key đã chết. Xoá cache ở đây làm admin
    // mở app lúc Wi-Fi chập mất nút AI/Quản lý key tới khi tải lại có mạng —
    // đúng thứ cache localStorage sinh ra để tránh. Chỉ 401 (key bị thu hồi)
    // hay response sai hình (server đổi hợp đồng) mới xoá; còn lại giữ cache.
    if (laHetPhien(error) || !(error instanceof LoiHttp || error instanceof TypeError)) {
      datCache(null)
      return null
    }
    return docNguoiDung()
  }
}

export function xoaCacheNguoiDung(): void {
  datCache(null)
}

export function useNguoiDung(): ThongTinNguoiDung | null {
  const [v, setV] = useState<ThongTinNguoiDung | null>(() => docNguoiDung())
  useEffect(() => {
    listeners.add(setV)
    void taiNguoiDung()
    return () => { listeners.delete(setV) }
  }, [])
  return v
}
