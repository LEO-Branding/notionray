export const GIONG_OPENAI = ['alloy', 'ash', 'ballad', 'coral', 'echo', 'fable', 'onyx', 'nova', 'sage', 'shimmer'] as const
// CapCut voiceTypes are plain strings (see giongCapcut.ts), so the union is `string`
// at the type level; the server whitelist is what actually rejects unknown names.
export type Giong = (typeof GIONG_OPENAI)[number] | (string & {})

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/

/**
 * Chiều rộng nhỏ nhất (px) người dùng kéo được. Dưới mức này nút play của
 * YouTube đè lên thanh tiến độ và không còn bấm được.
 */
export const RONG_TOI_THIEU = 240

/**
 * `rong` (px) là chiều rộng người dùng kéo; vắng = theo cột. Nằm TRONG `source`
 * chứ không thành prop riêng để sống qua vòng markdown ↔ block của agent API
 * (`toExternalHTML` chỉ xuất `source`); worker đọc fence bỏ qua trường lạ.
 */
export interface NguonYoutube {
  url: string
  videoId: string
  rong?: number
  /** Start (ms) of the table rows the owner marked "cần sửa" while reviewing the dub. Sorted, unique; absent = none. */
  canSua?: number[]
}

/** Sorted and unique so the stored JSON is stable across clients. */
export function batTatCanSua(canSua: readonly number[], batDauMs: number): number[] {
  const co = canSua.includes(batDauMs)
  const ra = co ? canSua.filter((m) => m !== batDauMs) : [...canSua, batDauMs]
  return [...new Set(ra)].sort((a, b) => a - b)
}

/** Marks that still match a live row; a mark whose row was edited or deleted is not counted. */
export function demCanSuaSong(canSua: readonly number[], doan: readonly { batDauMs: number }[]): number {
  const song = new Set(doan.map((d) => d.batDauMs))
  return canSua.filter((m) => song.has(m)).length
}

export function docNguonYoutube(source: string): NguonYoutube | null {
  let parsed: unknown
  try { parsed = JSON.parse(source) } catch { return null }
  if (typeof parsed !== 'object' || parsed === null) return null
  const p = parsed as Record<string, unknown>
  if (typeof p.url !== 'string' || typeof p.videoId !== 'string') return null
  if (!VIDEO_ID.test(p.videoId)) return null
  // `rong` hỏng thì chỉ mất chiều rộng, không mất video: fence có thể do tay
  // người hay worker ghi.
  const rong = typeof p.rong === 'number' && Number.isFinite(p.rong) && p.rong >= RONG_TOI_THIEU
    ? Math.round(p.rong)
    : undefined
  const ra: NguonYoutube = { url: p.url, videoId: p.videoId }
  if (rong !== undefined) ra.rong = rong
  // Bad elements are dropped one by one (hand/agent-edited fence) so one typo never loses the other marks.
  if (Array.isArray(p.canSua)) {
    const canSua = [...new Set(p.canSua.filter(laSoHopLe))].sort((a, b) => a - b)
    if (canSua.length > 0) ra.canSua = canSua
  }
  return ra
}

export function ghiNguonYoutube(n: NguonYoutube): string {
  const { canSua, ...con } = n
  return JSON.stringify(canSua !== undefined && canSua.length > 0 ? { ...con, canSua } : con)
}

export interface DubtrackFile { id: string; url: string; ms: number }
/** Slowest `tocDoVideo` a manifest may ask for: YouTube's 0.75 step. */
export const TOC_DO_VIDEO_MIN = 0.75
export interface DubtrackSegment {
  /** Row number in the subtitle table AT DUB TIME — frozen; never index the live table with it. */
  i: number
  file: number
  offset: number
  dur: number
  playStart: number
  playDur: number
  /** Start (ms) of the source row at dub time — the key that survives row insert/delete in the live table. Absent in manifests from older dub-worker versions. */
  batDauMs?: number
  /**
   * Speed-up factor dub-worker applied to fit the clip (1 = not sped up). Only present when a finite number in [1, 2].
   * An invalid value drops just this field, unlike an invalid `batDauMs` which rejects the segment: `heSo` feeds
   * review warnings only and never playback, so a bad value must not silence the whole segment.
   */
  heSo?: number
  /**
   * YouTube playback rate while this segment plays, a finite number in [`TOC_DO_VIDEO_MIN`, 1]; absent = 1.
   * With `v`, `playDur` (video time) is about `dur × v` — within one AAC frame, since `dur` is measured after
   * encoding — and the audio offset at video time `t` is `(t − playStart) / v`.
   * Any other value drops just this field, the `heSo` rule: the segment still plays, only without the slowdown.
   */
  tocDoVideo?: number
}
export interface Dubtrack {
  videoId: string
  giong: string
  taoLuc: string
  files: DubtrackFile[]
  segments: DubtrackSegment[]
  /** Dubbing pipeline version; absent = 1. The server reuses only current-pipeline dubs (`PHIEN_BAN_DUNG_LAI`). */
  phienBan?: number
}

function laSoHopLe(x: unknown): x is number {
  return typeof x === 'number' && Number.isFinite(x) && x >= 0
}

function laPhienBanHopLe(x: unknown): x is number {
  return Number.isInteger(x) && (x as number) >= 1
}

/**
 * `taoLuc` là ISO-8601 date-time có múi giờ (`Z` hoặc `±HH:mm`) — worker ghi
 * bằng `Date.toISOString()`. Không kiểm thì một chuỗi bất kỳ vẫn qua được
 * `typeof === 'string'` và `DubtrackBlock` in ra "Invalid Date".
 */
const ISO_8601 = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/

/**
 * Tiền tố BẮT BUỘC của `files[].url`.
 *
 * Manifest đi vào đây từ `props.source` của một block trên trang — tức dữ liệu
 * chưa kiểm chứng: worker ghi nó, nhưng bất kỳ ai sửa được trang cũng ghi được.
 * `Player` fetch thẳng từng `url`, nên một URL tuyệt đối là mời trình duyệt của
 * người xem gọi sang host lạ. Luật ghim file âm vào `/api/files/<id>`, và
 * đây là chỗ duy nhất luật đó được áp trước khi phát.
 */
const TIEN_TO_FILE = '/api/files/'

function docDubtrackFile(x: unknown): DubtrackFile | null {
  if (typeof x !== 'object' || x === null) return null
  const f = x as Record<string, unknown>
  if (typeof f.id !== 'string' || typeof f.url !== 'string' || !laSoHopLe(f.ms)) return null
  if (!f.url.startsWith(TIEN_TO_FILE)) return null
  return { id: f.id, url: f.url, ms: f.ms }
}

function docDubtrackSegment(x: unknown, files: readonly DubtrackFile[]): DubtrackSegment | null {
  if (typeof x !== 'object' || x === null) return null
  const s = x as Record<string, unknown>
  if (!laSoHopLe(s.i) || !laSoHopLe(s.file) || !laSoHopLe(s.offset) || !laSoHopLe(s.dur) || !laSoHopLe(s.playStart) || !laSoHopLe(s.playDur)) return null
  // `i` đánh số hàng — không phải một mốc thời gian, nên phải là số NGUYÊN.
  // Một `i` lẻ làm `onDoan`/`chiSoHangSong` so lệch hàng.
  if (!Number.isInteger(s.i)) return null
  if (s.file >= files.length) return null
  // `AudioBufferSourceNode.start(0, offset, dur)` đọc quá cuối buffer là phát
  // im lặng, không ném — kiểm rẻ ở đây thay vì để người dùng nghe duck câm.
  const file = files[s.file]
  if (file === undefined || s.offset + s.dur > file.ms) return null
  const ra: DubtrackSegment = { i: s.i, file: s.file, offset: s.offset, dur: s.dur, playStart: s.playStart, playDur: s.playDur }
  if (s.batDauMs !== undefined) {
    if (!laSoHopLe(s.batDauMs)) return null
    ra.batDauMs = s.batDauMs
  }
  if (typeof s.heSo === 'number' && Number.isFinite(s.heSo) && s.heSo >= 1 && s.heSo <= 2) ra.heSo = s.heSo
  if (typeof s.tocDoVideo === 'number' && Number.isFinite(s.tocDoVideo) && s.tocDoVideo >= TOC_DO_VIDEO_MIN && s.tocDoVideo <= 1) {
    ra.tocDoVideo = s.tocDoVideo
  }
  return ra
}

// `giong` accepts any non-empty string here: the OpenAI voice whitelist (GIONG_OPENAI)
// is enforced server-side when the dub-worker job is created, not when replaying a manifest.
export function docDubtrack(source: string): Dubtrack | null {
  let parsed: unknown
  try { parsed = JSON.parse(source) } catch { return null }
  if (typeof parsed !== 'object' || parsed === null) return null
  const p = parsed as Record<string, unknown>
  if (typeof p.videoId !== 'string' || !VIDEO_ID.test(p.videoId)) return null
  if (typeof p.giong !== 'string' || p.giong.length === 0) return null
  if (typeof p.taoLuc !== 'string' || !ISO_8601.test(p.taoLuc)) return null
  if (!Array.isArray(p.files)) return null
  const files: DubtrackFile[] = []
  for (const raw of p.files) {
    const f = docDubtrackFile(raw)
    if (f === null) return null
    files.push(f)
  }
  if (!Array.isArray(p.segments)) return null
  const segments: DubtrackSegment[] = []
  // `i` là chỉ số hàng ĐÓNG BĂNG lúc tạo bản lồng tiếng: hai
  // segment cùng `i` làm `onDoan(i)` tô ambiguous, không rõ tô hàng nào.
  const iDaThay = new Set<number>()
  let playStartTruoc = -Infinity
  for (const raw of p.segments) {
    const s = docDubtrackSegment(raw, files)
    if (s === null || s.playStart < playStartTruoc || iDaThay.has(s.i)) return null
    iDaThay.add(s.i)
    playStartTruoc = s.playStart
    segments.push(s)
  }
  const ra: Dubtrack = { videoId: p.videoId, giong: p.giong, taoLuc: p.taoLuc, files, segments }
  if (laPhienBanHopLe(p.phienBan)) ra.phienBan = p.phienBan
  return ra
}
