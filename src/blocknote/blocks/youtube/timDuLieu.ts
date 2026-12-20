import { TIEU_DE_BANG_PHU_DE_XUAT } from '../../chuXuat'
import { docKhoang } from './thoiGian'
import { docDubtrack } from './youtubeModel'
import type { Dubtrack, DubtrackSegment } from './youtubeModel'

/**
 * Chỉ ID, KHÔNG có nội dung bảng: `YoutubeBlockUI` hỏi "đã có bảng chưa" để mở
 * nút Lồng tiếng, còn `youtubeSyncExtension` đọc hàng thẳng từ ProseMirror để
 * tô và để tua. Nơi duy nhất cần CHỮ của hàng là dòng phụ đề dưới trình phát
 * nổi — nó đi qua `docDoanPhuDe` ở cuối file, tách riêng để hai người gọi kia
 * không phải trả tiền dựng mảng đoạn ở mỗi lượt `editor.onChange`.
 */
export interface KetQuaTim {
  bangId: string | null
  /** The last entry of `dubtracks`: the dub a reader gets without picking one. */
  dubtrack: Dubtrack | null
  /**
   * Every dub of the video, one per voice, in page order. `/xong` replaces the block of the same
   * (videoId, giong), so another voice adds a block and the earlier dubs stay playable.
   */
  dubtracks: Dubtrack[]
}

/** Minimal shape of a BlockNote block needed to locate the subtitle table and dubtrack fence after it. */
export interface BlockLike {
  id: string
  type: string
  props?: Record<string, unknown>
  content?: unknown
  children?: BlockLike[]
}

/** Flattens a BlockNote table cell: inline-content array, `{ type: 'tableCell', content }`, or a plain string. */
export function chuCuaO(cell: unknown): string {
  if (typeof cell === 'string') return cell
  if (Array.isArray(cell)) {
    return cell
      .map((item) => {
        if (typeof item !== 'object' || item === null) return ''
        const it = item as Record<string, unknown>
        if (it.type === 'text' && typeof it.text === 'string') return it.text
        if (it.type === 'link') return chuCuaO(it.content)
        return ''
      })
      .join('')
  }
  if (typeof cell === 'object' && cell !== null) return chuCuaO((cell as Record<string, unknown>).content)
  return ''
}

/**
 * A table block's `rows` array, straight out of `editor.document`.
 *
 * Exported because `layChiSoHangHopLe` — the one place that owns "which row is
 * a valid subtitle row" — takes `rows`, while `timDuLieu` hands back only
 * `bangId`. Callers that need to map a segment index back to a table row
 * (`youtubeSyncExtension`) must read rows the SAME way this file does; a
 * second copy of this shape check silently returns `[]` the day the content
 * shape changes.
 */
export function layHang(content: unknown): unknown[] {
  if (typeof content !== 'object' || content === null) return []
  const rows = (content as Record<string, unknown>).rows
  return Array.isArray(rows) ? rows : []
}

function layOCuaHang(row: unknown, cot: number): unknown {
  if (typeof row !== 'object' || row === null) return undefined
  const cells = (row as Record<string, unknown>).cells
  return Array.isArray(cells) ? cells[cot] : undefined
}

function soOCuaHang(row: unknown): number {
  if (typeof row !== 'object' || row === null) return 0
  const cells = (row as Record<string, unknown>).cells
  return Array.isArray(cells) ? cells.length : 0
}

/**
 * Một lượt đi qua các hàng hợp lệ (header ở 0 bị bỏ). Là nơi DUY NHẤT quyết
 * định "hàng nào hợp lệ": `layChiSoHangHopLe` và `docDoanPhuDe` cùng đi qua đây
 * nên chỉ số của hai bên khớp nhau theo cấu trúc, không theo việc hai chỗ tình
 * cờ dùng cùng một biểu thức.
 */
function duyetHangHopLe(rows: readonly unknown[], moiHang: (idx: number, khoang: NonNullable<ReturnType<typeof docKhoang>>) => void): void {
  for (let idx = 1; idx < rows.length; idx++) {
    const khoang = docKhoang(chuCuaO(layOCuaHang(rows[idx], 0)))
    if (khoang !== null) moiHang(idx, khoang)
  }
}

/** Given a table's `rows` array (header at index 0), returns the indices whose first cell parses as a time range. */
export function layChiSoHangHopLe(rows: readonly unknown[]): number[] {
  const ketQua: number[] = []
  duyetHangHopLe(rows, (idx) => ketQua.push(idx))
  return ketQua
}

function laBangHopLe(block: BlockLike): boolean {
  if (block.type !== 'table') return false
  const hang0 = layHang(block.content)[0]
  if (hang0 === undefined || soOCuaHang(hang0) !== TIEU_DE_BANG_PHU_DE_XUAT.length) return false
  return TIEU_DE_BANG_PHU_DE_XUAT.every((tieuDe, cot) => chuCuaO(layOCuaHang(hang0, cot)).trim() === tieuDe)
}

/** `blocks` = editor.document (top-level only; tables/fences never nest inside youtube). */
export function timDuLieu(blocks: readonly BlockLike[], youtubeBlockId: string, videoId: string): KetQuaTim {
  const idx = blocks.findIndex((b) => b.id === youtubeBlockId)
  if (idx === -1) return { bangId: null, dubtrack: null, dubtracks: [] }

  let bang: BlockLike | null = null
  const dubtracks: Dubtrack[] = []

  for (let i = idx + 1; i < blocks.length; i++) {
    const block = blocks[i]
    if (laBangHopLe(block)) bang = block
    if (block.type === 'dubtrack') {
      const source = block.props?.source
      const dt = typeof source === 'string' ? docDubtrack(source) : null
      if (dt !== null && dt.videoId === videoId) {
        // A page written before `/xong` replaced per voice can hold two blocks of one voice: the later one
        // wins and moves to the end, so it is also the default `dubtrack`.
        const cu = dubtracks.findIndex((d) => d.giong === dt.giong)
        if (cu !== -1) dubtracks.splice(cu, 1)
        dubtracks.push(dt)
      }
    }
  }

  return { bangId: bang?.id ?? null, dubtrack: dubtracks.at(-1) ?? null, dubtracks }
}

/** Một hàng phụ đề hợp lệ, đủ chữ để vẽ dưới trình phát nổi. */
export interface DoanPhuDe {
  batDauMs: number
  ketThucMs: number
  goc: string
  viet: string
}

/** Mảng rỗng dùng chung để prop `doan` không đổi danh tính ở mỗi lượt vẽ. */
export const KHONG_DOAN: readonly DoanPhuDe[] = []

/**
 * Các hàng hợp lệ của bảng phụ đề, CÙNG thứ tự và cùng chỉ số với
 * `layChiSoHangHopLe` (cùng đi qua `duyetHangHopLe`): chỉ số chạy trên
 * `youtubeBus` trỏ thẳng vào mảng này — kể cả khi lồng tiếng, vì `Player`
 * quy segment của manifest về đây bằng `chiSoHangSong` trước khi lên bus.
 */
export function docDoanPhuDe(rows: readonly unknown[]): DoanPhuDe[] {
  const ketQua: DoanPhuDe[] = []
  duyetHangHopLe(rows, (idx, khoang) => {
    ketQua.push({
      batDauMs: khoang.batDauMs,
      ketThucMs: khoang.ketThucMs,
      goc: chuCuaO(layOCuaHang(rows[idx], 1)).trim(),
      viet: chuCuaO(layOCuaHang(rows[idx], 2)).trim(),
    })
  })
  return ketQua
}

/** Chỉ số đoạn chứa mốc `ms` (nửa mở `[batDau, ketThuc)`), hoặc `null`. */
export function timDoanTheoMs(doan: readonly DoanPhuDe[], ms: number): number | null {
  for (let i = 0; i < doan.length; i++) {
    const d = doan[i]
    if (ms >= d.batDauMs && ms < d.ketThucMs) return i
  }
  return null
}

/**
 * Hàng SỐNG đang được đọc khi `dongBo` vào một segment của manifest — nơi
 * DUY NHẤT hai không gian chỉ số gặp nhau. `segment.i` là số hàng
 * đóng băng lúc tạo bản lồng tiếng: người dùng chèn/xoá hàng sau đó là nó
 * trỏ lệch, không lỗi, không log. Vì thế KHÔNG dùng `i`:
 *  1. `batDauMs` (worker bản mới ghi) = mốc bắt đầu của hàng nguồn —
 *     khớp đúng hàng bất kể chèn/xoá quanh nó.
 *  2. Không có (manifest cũ) hoặc hàng đó đã bị sửa mốc: hàng chứa
 *     `playStart`. `khopThoiLuong` có thể đẩy `playStart` muộn hơn mốc hàng
 *     khi đoạn trước tràn, nhưng hiếm khi đẩy ra khỏi hàng — và khi ra khỏi
 *     thì trả `null` (không tô) chứ không tô hàng sai.
 */
export function chiSoHangSong(doan: readonly DoanPhuDe[], segment: DubtrackSegment): number | null {
  if (segment.batDauMs !== undefined) {
    const k = doan.findIndex((d) => d.batDauMs === segment.batDauMs)
    if (k >= 0) return k
  }
  return timDoanTheoMs(doan, segment.playStart)
}
