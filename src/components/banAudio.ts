import type { FileAudio, RefTrang } from './fileAudioApi'

/**
 * Một "bản lồng tiếng": các tệp sprite do CÙNG MỘT lượt lồng tiếng (một trang +
 * một giọng) sinh ra. Người dùng xoá theo bản, không theo tệp — xoá lẻ một tệp
 * của bản nhiều tệp làm hỏng cả bản đó mà không báo gì.
 */
export interface BanAudio {
  /** id tệp ĐẦU TIÊN của bản — ổn định trong một lượt xem, dùng làm khoá hàng/hộp chọn. */
  id: string
  files: FileAudio[]
  fileIds: string[]
  size: number
  soPhan: number
  /** Mới nhất trong các tệp. */
  createdAt: string
  lastSeenAt: string
  /** Id giọng của ref đầu tiên; `null` với tệp tải tay hoặc tệp không có ref. */
  giong: string | null
  moCoi: boolean
  /** Trang của bản; `null` với tệp không có ref nào. */
  pageId: string | null
  /** Tiêu đề trang; `null` khi thiếu hoặc rỗng/toàn khoảng trắng (server gửi `''` cho trang chưa đặt tên). */
  tieuDe: string | null
  /** Trang đó đã bị xoá (ref `song: false`) — chỉ có nghĩa với bản mồ côi. */
  trangChet: boolean
  /** Tên tệp đầu tiên: tiêu đề dự phòng khi không có giọng. */
  tenTep: string
  /** Số trang SỐNG khác trang của bản cũng đang trỏ tới tệp của bản. */
  soTrangKhac: number
}

export interface NhomBan {
  /** `pageId` của trang, hoặc `NHOM_MO_COI`. */
  key: string
  pageId: string | null
  tieuDe: string | null
  size: number
  bans: BanAudio[]
}

export const NHOM_MO_COI = 'mo-coi'

/**
 * Khoá gom theo (trang, video, giọng): ref sống đầu tiên cho tệp đang dùng; ref đầu tiên cho tệp mồ côi.
 * Tệp không ref, và tệp tải tay (ref có `giong` VÀ `videoId` đều null), luôn là một bản riêng.
 */
function khoaBan(f: FileAudio): { khoa: string; ref: RefTrang | null; moCoi: boolean } {
  const refSong = f.moCoi ? undefined : f.refs.find((r) => r.song)
  const rieng = (r: RefTrang): boolean => r.giong === null && r.videoId === null
  const khoaRef = (tien: string, r: RefTrang): string =>
    rieng(r) ? `f\u0000${f.id}` : `${tien}\u0000${r.pageId}\u0000${r.videoId ?? ''}\u0000${r.giong ?? ''}`
  if (refSong !== undefined) return { khoa: khoaRef('s', refSong), ref: refSong, moCoi: false }
  const ref = f.refs[0]
  if (ref !== undefined) return { khoa: khoaRef('o', ref), ref, moCoi: true }
  return { khoa: `f\u0000${f.id}`, ref: null, moCoi: true }
}

const muoiMoi = (a: string, b: string): string => (Date.parse(b) > Date.parse(a) ? b : a)

/** Gom tệp thành bản, giữ thứ tự xuất hiện đầu tiên. */
export function gomBan(files: readonly FileAudio[]): BanAudio[] {
  const theoKhoa = new Map<string, { ref: RefTrang | null; moCoi: boolean; files: FileAudio[] }>()
  for (const f of files) {
    const k = khoaBan(f)
    const cu = theoKhoa.get(k.khoa)
    if (cu === undefined) theoKhoa.set(k.khoa, { ref: k.ref, moCoi: k.moCoi, files: [f] })
    else cu.files.push(f)
  }
  return [...theoKhoa.values()].map(({ ref, moCoi, files: fs }) => {
    const first = fs[0]!
    const trangKhac = new Set<string>()
    for (const f of fs) {
      for (const r of f.refs) {
        if (r.song && r.pageId !== ref?.pageId) trangKhac.add(r.pageId)
      }
    }
    return {
      id: first.id,
      files: fs,
      fileIds: fs.map((f) => f.id),
      size: fs.reduce((s, f) => s + f.size, 0),
      soPhan: fs.length,
      createdAt: fs.reduce((m, f) => muoiMoi(m, f.createdAt), first.createdAt),
      lastSeenAt: fs.reduce((m, f) => muoiMoi(m, f.lastSeenAt), first.lastSeenAt),
      giong: ref?.giong ?? null,
      moCoi,
      pageId: ref?.pageId ?? null,
      tieuDe: ref === null || ref.tieuDe === null || ref.tieuDe.trim() === '' ? null : ref.tieuDe,
      trangChet: ref !== null && !ref.song,
      tenTep: first.name,
      soTrangKhac: trangKhac.size,
    }
  })
}

/**
 * Nhóm bản theo trang đang dùng. Mọi bản mồ côi (kể cả ref chết) về nhóm
 * `mo-coi`, xếp CUỐI; các nhóm còn lại lớn nhất trước, trong nhóm bản lớn nhất trước.
 */
export function gomNhomBan(bans: readonly BanAudio[]): NhomBan[] {
  const theoKhoa = new Map<string, NhomBan>()
  for (const b of bans) {
    const key = b.moCoi || b.pageId === null ? NHOM_MO_COI : b.pageId
    let nhom = theoKhoa.get(key)
    if (nhom === undefined) {
      nhom = { key, pageId: key === NHOM_MO_COI ? null : b.pageId, tieuDe: key === NHOM_MO_COI ? null : b.tieuDe, size: 0, bans: [] }
      theoKhoa.set(key, nhom)
    }
    if (nhom.tieuDe === null && key !== NHOM_MO_COI) nhom.tieuDe = b.tieuDe
    nhom.bans.push(b)
    nhom.size += b.size
  }
  const lonTruoc = (a: { size: number }, b: { size: number }): number => b.size - a.size
  const tatCa = [...theoKhoa.values()]
  for (const n of tatCa) n.bans.sort(lonTruoc)
  return [...tatCa.filter((n) => n.key !== NHOM_MO_COI).sort(lonTruoc), ...tatCa.filter((n) => n.key === NHOM_MO_COI)]
}

/** Số trang PHÂN BIỆT còn sống (`song: true`) trong tham chiếu của một tập file. */
export function soTrangDangDung(files: readonly FileAudio[]): number {
  const trang = new Set<string>()
  for (const f of files) {
    for (const r of f.refs) {
      if (r.song) trang.add(r.pageId)
    }
  }
  return trang.size
}
