// src/blocknote/blocks/youtube/dongBo.ts
//
// Cỗ máy đồng bộ thuần (không DOM/React): tại một thời điểm video, quyết định
// đoạn lồng tiếng nào cần phát, ẩn (duck) âm gốc YouTube suốt lúc phát lồng
// tiếng, và báo chỉ số đoạn đang phát để bảng phụ đề highlight hàng tương ứng.
// Player.tsx nối layThoiGianMs/nguon/duck vào trình phát thật;
// plugin highlight ProseMirror nối onDoan vào bảng.
import { TOC_DO_VIDEO_MIN, type DubtrackSegment } from './youtubeModel'

export interface NguonAm {
  /** Bắt đầu phát `file` tại `offsetMs` trong `durMs`; trả về hàm dừng. */
  phat(file: number, offsetMs: number, durMs: number): () => void
}

export interface DongBoDeps {
  segments: readonly DubtrackSegment[] // sắp theo playStart
  layThoiGianMs: () => number
  /**
   * Đồng hồ đơn điệu (ms) KHÔNG bị tab nền bóp — Player đưa `AudioContext.currentTime`.
   * Có nó thì seek là video nhảy LỆCH đồng hồ; không có thì là video nhảy xa
   * giữa hai tick, và tick trễ của tab nền (≥ 1 s, tới 1 phút) bị đọc nhầm
   * thành seek: nguồn đang phát bị dừng rồi phát lại.
   * The clock drift is scaled by the rate the video really runs at (the viewer's
   * `layTocDo` when it is not 1, else our applied `tocDoVideo`) so a late tick at
   * 0.5–2x is not misread as a seek. Limit: a suspended context stops the
   * clock, which falls back to the behaviour without it.
   */
  layDongHoMs?: () => number
  /** The VIEWER's playback rate, excluding our own `datTocDoVideo`; absent = 1. */
  layTocDo?: () => number
  /**
   * Asks the video for the rate a segment's `tocDoVideo` wants (and 1 to restore). Returns the rate the video will
   * really run at (YouTube floors to its own step), or `null` when it could not be asked at all (no player, the
   * call threw). A refusal only shows later, so it comes back through `tuChoiTocDo`.
   * Only called while the viewer rate is exactly 1: the dub audio is not time-stretched to the viewer's rate,
   * so composing the two would not restore sync. Absent = the slowdown is never applied.
   */
  datTocDoVideo?: (v: number) => number | null
  nguon: NguonAm
  duck: (bat: boolean) => void
  /**
   * Segment vừa vào (null khi rời đoạn/dừng). Cố ý là CẢ segment chứ không
   * phải `i`: `i` là số hàng đóng băng lúc tạo bản lồng tiếng, còn hàng nào
   * của bảng SỐNG đang được đọc thì chỉ nơi cầm bảng sống mới quy được
   * (`chiSoHangSong` trong Player.tsx).
   */
  onDoan: (doan: DubtrackSegment | null) => void
  /**
   * Whether the audio buffer of the segment at array position `i` in `segments` (plus those appended by
   * `themDoan`) is ready; `i` is NOT `DubtrackSegment.i`. Absent = always ready.
   */
  coAm?: (i: number) => boolean
  /**
   * `true`: pause the video and show the wait chip; `false`: resume and clear it. `boQua` = the wait was
   * abandoned after `CHO_TOI_DA_MS`. Absent = never wait (the video always runs, as without progressive dub).
   */
  choAm?: (cho: boolean, boQua?: boolean) => void
  /** True while the dub is still being generated, so segments past the last known one are yet to come. */
  dangSinh?: () => boolean
  /** Wall clock (ms), only for the abandon timer; absent = `Date.now`. */
  layGioMs?: () => number
}

/** Wait for a segment without audio once it is this close ahead. */
export const CHO_TRUOC_MS = 300
/** A wait for late audio longer than this is abandoned and the segment plays silent. */
export const CHO_TOI_DA_MS = 20_000

// Video nhảy lệch đồng hồ (hoặc, thiếu `layDongHoMs`, nhảy) lớn hơn ngưỡng này
// giữa hai tick bị coi là seek (tua tay,
// không phải trôi tự nhiên của video) → buộc dừng nguồn cũ và phát lại từ vị
// trí mới, kể cả khi vẫn rơi vào cùng một đoạn.
const NGUONG_SEEK_MS = 1500
// When the player refuses an odd rate, a slowdown below the midpoint between the slowest step and 1
// snaps to that step; one above it is skipped.
const BAC_CHAM = TOC_DO_VIDEO_MIN
const BAC_GIUA = (BAC_CHAM + 1) / 2

/** Binary search trên `[playStart, playStart + playDur)`; -1 nếu `ms` không rơi vào đoạn nào. */
export function timDoan(segments: readonly DubtrackSegment[], ms: number): number {
  let lo = 0
  let hi = segments.length - 1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    const doan = segments[mid]
    if (ms < doan.playStart) hi = mid - 1
    else if (ms >= doan.playStart + doan.playDur) lo = mid + 1
    else return mid
  }
  return -1
}

/** Index of the first segment (by playStart) starting at or after `ms`; `segments.length` past the last one. */
function viTriKeTiep(segments: readonly DubtrackSegment[], ms: number): number {
  let lo = 0
  let hi = segments.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (segments[mid].playStart < ms) lo = mid + 1
    else hi = mid
  }
  return lo
}

export interface DongBo {
  tick(): void
  dung(): void
  /** The viewer changed the rate: YouTube now runs theirs, so our slowdown is gone and the clip is out of step. */
  doiTocDoNguoiXem(): void
  /** The player did not take rate `v` that `datTocDoVideo` asked for: fall back (snap or skip) on the next tick. */
  tuChoiTocDo(v: number): void
  /** Appends segments of a growing (partial) dub; throws if `playStart` would not keep ascending. */
  themDoan(moi: readonly DubtrackSegment[]): void
  /** The viewer pressed play during a wait: the video already runs, that segment plays silent. */
  nguoiXemPhat(): void
  /** The viewer paused during a wait: the audio arriving later must not resume the video. */
  nguoiXemDung(): void
}

export function taoDongBo(d: DongBoDeps): DongBo {
  // A private copy: `themDoan` grows it, and the caller's array must not change under them.
  const segs: DubtrackSegment[] = [...d.segments]
  const layGioMs = d.layGioMs ?? Date.now
  /** Key of the wait in progress: a segment index, or `khoaChuaSinh()` for a not yet generated one. */
  let dangCho: number | null = null
  /** Wall ms the wait in progress began. */
  let choTu = 0
  /** Keys already auto-waited: each gets at most one wait. */
  const daCho = new Set<number>()
  let dangPhat = -1
  let dungNguonHienTai: (() => void) | null = null
  /** Video ms at which the running clip ends; past its window when no slowdown is in force. */
  let ketThucClipMs: number | null = null
  let dangDuck = false
  let tTruoc: number | null = null
  let dongHoTruoc: number | null = null
  /** Rate last asked of `datTocDoVideo`; `null` = unknown (after a refusal), so the next request always sets. */
  let tocDoDaXin: number | null = 1
  /** Rate the video runs at under our control; 1 = no slowdown in force. Reset whenever the viewer's rate takes over. */
  let tocDoApDung = 1
  /** Segment whose slowdown failed: plays 1:1, no retry on every tick. */
  let tuChoi = -1
  /** The player refused an odd rate once: from then on only the slowest step is asked for. */
  let chiBacChuan = false
  /** The rate changed under a playing clip (viewer change, refusal): re-ask it on the next tick, clip untouched. */
  let canApLai = false
  /** Video ms per audio ms of the running clip, to re-time its end when the rate changes under it. */
  let tiLeClip = 1

  /** Asks for the rate segment `i` wants; returns the video-ms per audio-ms factor for the offset mapping. */
  function apTocDo(i: number, tocDoNguoiXem: number): number {
    // The viewer's own rate is in force and the audio is not stretched to it: map 1:1.
    if (tocDoNguoiXem !== 1) return 1
    let muon = i >= 0 && i !== tuChoi ? segs[i].tocDoVideo ?? 1 : 1
    if (chiBacChuan && muon < 1) muon = muon < BAC_GIUA ? BAC_CHAM : 1
    if (muon === tocDoDaXin) return tocDoApDung
    if (d.datTocDoVideo === undefined) return 1
    const r = d.datTocDoVideo(muon)
    if (r === null) {
      // Not a refusal of the rate (no player to ask): skip this segment without switching to steps only.
      if (muon !== 1) tuChoi = i
      tocDoDaXin = null
      tocDoApDung = 1
      return 1
    }
    tocDoDaXin = muon
    tocDoApDung = r
    return r
  }

  function dungNguon(): void {
    if (dungNguonHienTai !== null) {
      dungNguonHienTai()
      dungNguonHienTai = null
    }
    ketThucClipMs = null
    tiLeClip = 1
  }

  function datDuck(bat: boolean): void {
    if (dangDuck === bat) return
    dangDuck = bat
    d.duck(bat)
  }

  /** Key of the segment that must have audio at video time `t`, or null when none is due yet. */
  function khoaDenHan(t: number): number | null {
    const i = timDoan(segs, t)
    if (i >= 0) return i
    const ke = viTriKeTiep(segs, t)
    if (ke < segs.length) return segs[ke].playStart - t <= CHO_TRUOC_MS ? ke : null
    // Past the last known segment: the next one is not generated yet.
    return d.dangSinh?.() === true ? khoaChuaSinh() : null
  }

  // Negative, apart from segment indexes: an abandoned wait for generation must not count as a wait for
  // the segment that later lands at index `segs.length`, whose own audio can still be late.
  function khoaChuaSinh(): number {
    return -1 - segs.length
  }

  function coAmKhoa(k: number): boolean {
    return k >= 0 && k < segs.length && (d.coAm?.(k) ?? true)
  }

  /** Starts, keeps or ends the wait for video time `t`; true while waiting. */
  function xetCho(t: number): boolean {
    if (d.choAm === undefined) return false
    const k = khoaDenHan(t)
    const canCho = k !== null && !daCho.has(k) && !coAmKhoa(k)
    if (dangCho !== null) {
      if (canCho) {
        // The key can change under one pause (a seek while waiting, or the awaited chunk landing behind the
        // video); it stays one wait, so the 20 s cap still counts from when the video stopped.
        dangCho = k
        if (layGioMs() - choTu <= CHO_TOI_DA_MS) return true
        daCho.add(k)
        dangCho = null
        d.choAm(false, true)
        return false
      }
      // Not marked as waited when the video moved off it, e.g. the next chunk starting further ahead
      // than `CHO_TRUOC_MS`: that segment was never waited for itself and gets its own wait if still late.
      dangCho = null
      d.choAm(false)
      return false
    }
    if (!canCho) return false
    dangCho = k
    choTu = layGioMs()
    d.choAm(true)
    return true
  }

  function tick(): void {
    const t = d.layThoiGianMs()
    const dongHo = d.layDongHoMs?.() ?? null
    const tocDoNguoiXem = d.layTocDo?.() ?? 1
    // At another viewer rate YouTube runs the viewer's rate, so no slowdown of ours is in force.
    if (tocDoNguoiXem !== 1) tocDoApDung = 1
    // The video runs `tocDo` times faster than the wall clock, so the expected drift scales with it.
    const tocDo = tocDoNguoiXem !== 1 ? tocDoNguoiXem : tocDoApDung
    const troiDongHo = dongHo !== null && dongHoTruoc !== null ? (dongHo - dongHoTruoc) * tocDo : 0
    const laSeek = tTruoc !== null && Math.abs(t - tTruoc - troiDongHo) > NGUONG_SEEK_MS
    tTruoc = t
    dongHoTruoc = dongHo
    // The original stays at the "Tiếng gốc" level for the whole dubbed playback, gaps included: the default
    // level is 0, so lifting it between lines put bursts of the source voice into every pause.
    // Only `dung()` (pause, end, dub off) returns it to full volume.
    datDuck(true)

    if (xetCho(t)) {
      // A pause we caused keeps the duck and the highlight: releasing them would blip the original
      // loud at both edges of the wait. Only a clip still speaking stops, since the video no longer moves under it.
      // `dangPhat` stays, so the awaited segment is entered (and plays from its mapped offset) once the wait ends.
      dungNguon()
      return
    }
    const i = timDoan(segs, t)
    const doiDoan = i !== dangPhat
    if (canApLai && !doiDoan && !laSeek) {
      // Restarting the clip here would rewind it: the audio kept its own pace, only the video rate changed.
      const tiLe = tocDoNguoiXem !== 1 ? tocDoNguoiXem : apTocDo(i, tocDoNguoiXem)
      if (ketThucClipMs !== null) ketThucClipMs = t + ((ketThucClipMs - t) / tiLeClip) * tiLe
      tiLeClip = tiLe
    }
    canApLai = false
    // A clip outrunning its window (a `tocDoVideo` clip with no slowdown in force) keeps speaking into the
    // gap so the line is heard whole; it ends by itself, on a seek, or when the next segment starts.
    const conNoi = i < 0 && !laSeek && ketThucClipMs !== null && t < ketThucClipMs
    if (i < 0 && dangPhat < 0 && dungNguonHienTai !== null && !conNoi) dungNguon()
    // Seek chỉ buộc dừng/phát lại + báo onDoan mới khi thực sự (tái) vào một
    // đoạn (`i >= 0`). Seek rơi vào một điểm KHÁC trong CÙNG khe hở (`i` vẫn
    // -1, không đổi) không được phát lại onDoan(null) hay đụng vào nguồn
    // không tồn tại.
    if (doiDoan || (laSeek && i >= 0)) {
      if (!conNoi) dungNguon()

      const v = apTocDo(i, tocDoNguoiXem)
      if (i >= 0) {
        const doan = segs[i]
        // `playStart`/`playDur` are video time; at rate `v` one audio ms covers `v` video ms.
        const daTroi = (t - doan.playStart) / v
        // Chặn ở `dur` chứ không chỉ `playDur`: clip nằm liền các clip khác
        // trong cùng sprite, phát quá độ dài của nó là đọc lấn sang đoạn kế.
        // A `tocDoVideo` clip is meant to be heard whole: its `playDur` is the slowed span, not a cut.
        const dai = (doan.tocDoVideo ?? 1) < 1 ? doan.dur : Math.min(doan.dur, doan.playDur)
        const conLai = dai - daTroi
        if (conLai > 0) {
          dungNguonHienTai = d.nguon.phat(doan.file, doan.offset + daTroi, conLai)
          tiLeClip = tocDoNguoiXem !== 1 ? tocDoNguoiXem : v
          ketThucClipMs = t + conLai * tiLeClip
        }
      }

      dangPhat = i
      d.onDoan(i >= 0 ? segs[i] : null)
    }
  }

  function dung(): void {
    dungNguon()
    datDuck(false)
    if (tocDoDaXin !== 1 && d.datTocDoVideo !== undefined) d.datTocDoVideo(1)
    tocDoDaXin = 1
    tocDoApDung = 1
    tuChoi = -1
    dangPhat = -1
    tTruoc = null
    dongHoTruoc = null
    // Every `dung()` (pause, end, toggle off, unmount) means the video is no longer ours to resume, so a wait in
    // progress is dropped without `choAm(false)`. `daCho` stays: a segment already waited is not waited again.
    dangCho = null
    d.onDoan(null)
  }

  function doiTocDoNguoiXem(): void {
    tocDoDaXin = 1
    tocDoApDung = 1
    canApLai = true
  }

  function tuChoiTocDo(v: number): void {
    // Stale: a later request already replaced it. A refused restore to 1 has nothing to fall back to.
    if (v !== tocDoApDung || v === 1) return
    if (v !== BAC_CHAM && !chiBacChuan) chiBacChuan = true
    else tuChoi = dangPhat
    // The video ran at a rate we do not know: the next tick asks again (the fallback, or 1).
    tocDoDaXin = null
    tocDoApDung = 1
    canApLai = true
  }

  function themDoan(moi: readonly DubtrackSegment[]): void {
    // `timDoan`/`viTriKeTiep` are binary searches over playStart: an out-of-order segment would corrupt them.
    let truoc = segs.length > 0 ? segs[segs.length - 1].playStart : -Infinity
    for (const doan of moi) {
      if (doan.playStart < truoc) throw new Error('themDoan: playStart decreased')
      truoc = doan.playStart
    }
    segs.push(...moi)
  }

  // Both viewer actions end the wait without `choAm(false)`: on play the video already runs, on pause it must
  // stay paused. Both count the segment as waited, since a fresh wait on the next tick would pause the video
  // again and then resume it by itself when the audio lands.
  function thoiChoNguoiXem(): void {
    if (dangCho === null) return
    daCho.add(dangCho)
    dangCho = null
  }

  return {
    tick, dung, doiTocDoNguoiXem, tuChoiTocDo, themDoan,
    nguoiXemPhat: thoiChoNguoiXem, nguoiXemDung: thoiChoNguoiXem,
  }
}
