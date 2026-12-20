/**
 * Sổ key CŨ chưa thu hồi được trên server (localStorage).
 *
 * Khi đổi tài khoản, SyncSection DELETE key cũ rồi mới `clearApiKey()`. Nếu
 * DELETE thất bại (500, mất mạng) mà vẫn xoá cục bộ thì key cũ sống vô thời
 * hạn trên server và KHÔNG máy nào còn giữ id để thu hồi — user thường lại
 * không có nút "Quản lý key". Ghi lại {id, key} ở đây để mỗi lần mở app thử
 * thu hồi lại bằng CHÍNH key cũ đó (Bearer), tới khi server xác nhận nó đã
 * chết (200, hoặc 401/404 = đã bị thu hồi từ nơi khác).
 */
import { urlServer } from '../lib/gocServer'

export const KEY_CHO_THU_HOI_KEY = 'notion-test:key-cho-thu-hoi'

export interface KeyChoThuHoi {
  id: string
  key: string
}

function hopLe(o: unknown): o is KeyChoThuHoi {
  return typeof o === 'object' && o !== null &&
    typeof (o as Record<string, unknown>).id === 'string' && typeof (o as Record<string, unknown>).key === 'string'
}

export function docKeyChoThuHoi(): KeyChoThuHoi[] {
  try {
    const raw = localStorage.getItem(KEY_CHO_THU_HOI_KEY)
    const parsed: unknown = raw === null ? [] : JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter(hopLe) : []
  } catch {
    return []
  }
}

function ghiSo(ds: KeyChoThuHoi[]): void {
  if (ds.length === 0) localStorage.removeItem(KEY_CHO_THU_HOI_KEY)
  else localStorage.setItem(KEY_CHO_THU_HOI_KEY, JSON.stringify(ds))
}

export function ghiKeyChoThuHoi(k: KeyChoThuHoi): void {
  ghiSo([...docKeyChoThuHoi().filter((x) => x.id !== k.id), k])
}

/** Thử thu hồi từng key trong sổ; gỡ khỏi sổ khi server xác nhận key đã chết. */
export async function thuHoiKeyChoThuHoi(): Promise<void> {
  const ds = docKeyChoThuHoi()
  if (ds.length === 0) return
  const conLai: KeyChoThuHoi[] = []
  for (const k of ds) {
    try {
      const res = await fetch(urlServer(`/api/keys/${k.id}`), {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${k.key}` },
      })
      // 401/404: key đã bị thu hồi từ nơi khác — mục tiêu đạt, gỡ khỏi sổ.
      if (res.ok || res.status === 401 || res.status === 404) continue
      console.error(`[sync] Revoking old key ${k.id} failed (HTTP ${res.status}) — keeping it to retry later.`)
      conLai.push(k)
    } catch (error) {
      console.error(`[sync] Revoking old key ${k.id} failed (network lost) — keeping it to retry later.`, error)
      conLai.push(k)
    }
  }
  ghiSo(conLai)
}
