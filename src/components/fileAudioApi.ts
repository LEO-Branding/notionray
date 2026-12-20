import { urlServer } from '../lib/gocServer'
import { fetchCoKey } from '../sync/fetchCoKey'
import { LoiHttp } from '../sync/loiHttp'

/** Một trang còn trỏ tới file (`song: true`) hoặc từng trỏ rồi bị xoá (`song: false`).
 *  `videoId`/`giong` là `null` cho file audio tải tay (không qua dub-worker) —
 *  server gán vậy ở `refsTuThamChieu` (`server/src/fileGc.ts`), xem `docThamChieuFile`
 *  trả `videoId: null, giong: null` cho mọi khối audio/image/video/file thường. */
export interface RefTrang {
  pageId: string
  tieuDe: string | null
  videoId: string | null
  giong: string | null
  song: boolean
}

/** Một file audio lồng tiếng như server trả về ở `GET /api/files?loai=audio`. */
export interface FileAudio {
  id: string
  name: string
  mime: string
  size: number
  createdAt: string
  lastSeenAt: string
  moCoi: boolean
  refs: RefTrang[]
}

export interface Dung {
  daDung: number
  tran: number
  heThong?: { daDung: number; tran: number }
}

/** Shape hợp lệ của một tham chiếu — response sai kiểu bị loại thay vì render `undefined`. */
function laRefTrang(x: unknown): x is RefTrang {
  if (x === null || typeof x !== 'object') return false
  const r = x as Partial<RefTrang>
  return (
    typeof r.pageId === 'string' &&
    (r.tieuDe === null || typeof r.tieuDe === 'string') &&
    (r.videoId === null || typeof r.videoId === 'string') &&
    (r.giong === null || typeof r.giong === 'string') &&
    typeof r.song === 'boolean'
  )
}

/** Shape hợp lệ của một dòng file — cùng lý do `laKeyRow` ở ApiKeyModal. */
function laFileAudio(x: unknown): x is FileAudio {
  if (x === null || typeof x !== 'object') return false
  const r = x as Partial<FileAudio>
  return (
    typeof r.id === 'string' &&
    typeof r.name === 'string' &&
    typeof r.mime === 'string' &&
    typeof r.size === 'number' &&
    typeof r.createdAt === 'string' &&
    typeof r.lastSeenAt === 'string' &&
    typeof r.moCoi === 'boolean' &&
    Array.isArray(r.refs) &&
    r.refs.every(laRefTrang)
  )
}

export function laDungHopLe(x: unknown): x is Dung {
  if (x === null || typeof x !== 'object') return false
  const r = x as Partial<Dung>
  if (typeof r.daDung !== 'number' || typeof r.tran !== 'number') return false
  if (r.heThong === undefined) return true
  if (r.heThong === null || typeof r.heThong !== 'object') return false
  const h = r.heThong as Partial<{ daDung: number; tran: number }>
  return typeof h.daDung === 'number' && typeof h.tran === 'number'
}

/**
 * Danh sách audio của chủ khoá (`GET /api/files?loai=audio`), dùng chung cho
 * màn quản lý audio và "Video của tôi" của chế độ lồng tiếng. Ném `LoiHttp`
 * khi server trả lỗi — người gọi tự quyết định báo thế nào. Dòng sai hình bị
 * loại; `dung` sai hình là `null`.
 */
export async function napFileAudio(): Promise<{ files: FileAudio[]; dung: Dung | null }> {
  const res = await fetchCoKey(urlServer('/api/files?loai=audio'))
  if (!res.ok) throw new LoiHttp(res.status)
  const body = (await res.json()) as { files?: unknown; dung?: unknown }
  return {
    files: Array.isArray(body.files) ? body.files.filter(laFileAudio) : [],
    dung: laDungHopLe(body.dung) ? body.dung : null,
  }
}
