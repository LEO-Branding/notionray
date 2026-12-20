// server/src/dubtrackRef.ts
//
// Reader of the `dubtrack` manifest for server-side bookkeeping (file_refs
// written by /xong, shared dub store). It only USES videoId, giong, phienBan and the file ids, but it must
// ACCEPT exactly what the client's `docDubtrack`
// (`src/blocknote/blocks/youtube/youtubeModel.ts`) accepts.
//
// Why the strictness matters, even though the other fields (e.g. `segments[].tocDoVideo`) are never read: if
// /xong takes a manifest the bundle cannot parse, `thayDubtrackUpdate` finds no
// matching block and APPENDS instead of replacing, and the post-replace sync —
// which parses the page with the bundle's own `docDubtrack` — then sees no
// dubtrack file at all and deletes the refs `ghiFileRefs` has just written.
// A 400 at the door is the only place that chain can be cut.
//
// `youtubeModel.ts` cannot be imported here (nodenext ⇄ bundler), so the checks
// below are a HAND COPY of it. `dubtrackRef.test.ts` runs both validators over
// one fixture set and fails the moment they disagree — update both together.
export const TIEN_TO_FILE = '/api/files/'
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/
/** Bản sao của `ISO_8601` trong `youtubeModel.ts`. */
const ISO_8601 = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/

export interface ThongTinDubtrack {
  videoId: string
  giong: string
  fileIds: string[]
  /** Copy of the `phienBan` rule in `docDubtrack`: integer >= 1, otherwise absent (= 1). */
  phienBan?: number
}

/** Bản sao của `laSoHopLe` trong `youtubeModel.ts`. */
function laSoHopLe(x: unknown): x is number {
  return typeof x === 'number' && Number.isFinite(x) && x >= 0
}

/** Bản sao của `laPhienBanHopLe` trong `youtubeModel.ts`. */
function laPhienBanHopLe(x: unknown): x is number {
  return Number.isInteger(x) && (x as number) >= 1
}

function docManifest(source: unknown): ThongTinDubtrack | null {
  if (typeof source !== 'string') return null
  let m: unknown
  try { m = JSON.parse(source) } catch { return null }
  return docManifestDubtrack(m)
}

/** Same rules as `docManifest`, for a manifest that is already a parsed JSON value (`/tien-do`). */
export function docManifestDubtrack(m: unknown): ThongTinDubtrack | null {
  if (m === null || typeof m !== 'object') return null
  const p = m as Record<string, unknown>
  if (typeof p.videoId !== 'string' || !VIDEO_ID.test(p.videoId)) return null
  if (typeof p.giong !== 'string' || p.giong === '') return null
  if (typeof p.taoLuc !== 'string' || !ISO_8601.test(p.taoLuc)) return null
  // CHẶT HƠN client đúng một điểm, có chủ đích: client cho `files: []` (player
  // chỉ không có gì để phát), còn một task `/xong` không có file nào thì chẳng
  // có ref nào để ghi — 400 rõ ràng hơn một khối câm trên trang.
  if (!Array.isArray(p.files) || p.files.length === 0) return null
  // `Set` (insertion-ordered) thay vì mảng: manifest hợp lệ vẫn có thể liệt kê
  // cùng một file hai lần (segment khác nhau trỏ chung sprite) — id KHÔNG được
  // trùng ở đây, vì `locFileCuaOwner` (SELECT … WHERE id = ANY($2) trên PK)
  // trả một hàng cho mỗi id PHÂN BIỆT, và dedupe sớm cũng tránh ghi trùng ref
  // ở `ghiFileRefs` (agentTasks.ts).
  const fileIds = new Set<string>()
  // `ms` theo đúng thứ tự `p.files` — cần để kiểm `offset + dur` của segment
  // dưới, và index đó KHÔNG phải index của `fileIds` (Set dedupe theo url).
  const filesMs: number[] = []
  for (const raw of p.files) {
    if (raw === null || typeof raw !== 'object') return null
    const f = raw as Record<string, unknown>
    if (typeof f.id !== 'string' || typeof f.url !== 'string' || !laSoHopLe(f.ms)) return null
    if (!f.url.startsWith(TIEN_TO_FILE)) return null
    filesMs.push(f.ms)
    fileIds.add(f.url.slice(TIEN_TO_FILE.length))
  }
  if (!Array.isArray(p.segments)) return null
  // `i` đánh số hàng đóng băng lúc tạo bản lồng tiếng — bản sao của luật ở
  // `docDubtrack`, xem docblock ở đó.
  const iDaThay = new Set<number>()
  let playStartTruoc = -Infinity
  for (const raw of p.segments) {
    if (raw === null || typeof raw !== 'object') return null
    const s = raw as Record<string, unknown>
    if (!laSoHopLe(s.i) || !laSoHopLe(s.file) || !laSoHopLe(s.offset) || !laSoHopLe(s.dur)
      || !laSoHopLe(s.playStart) || !laSoHopLe(s.playDur)) return null
    if (!Number.isInteger(s.i)) return null
    if (s.file >= filesMs.length) return null
    // Cùng luật `AudioBufferSourceNode.start(0, offset, dur)` ở `docDubtrack`:
    // đọc quá cuối buffer phát im lặng thay vì ném, kiểm rẻ ở đây thay thế.
    // `ms === undefined` bắt cả trường hợp `s.file` không nguyên (`files[x.5]`
    // không khớp chỉ số nào).
    const ms = filesMs[s.file]
    if (ms === undefined || s.offset + s.dur > ms) return null
    if (s.playStart < playStartTruoc) return null
    if (iDaThay.has(s.i)) return null
    iDaThay.add(s.i)
    playStartTruoc = s.playStart
  }
  const ra: ThongTinDubtrack = { videoId: p.videoId, giong: p.giong, fileIds: [...fileIds] }
  if (laPhienBanHopLe(p.phienBan)) ra.phienBan = p.phienBan
  return ra
}

export function docDubtrackTuBlocks(blocks: unknown[]): ThongTinDubtrack | null {
  for (const b of blocks) {
    const block = b as { type?: unknown; props?: { source?: unknown } } | null
    if (block?.type === 'dubtrack') return docManifest(block.props?.source)
  }
  return null
}
