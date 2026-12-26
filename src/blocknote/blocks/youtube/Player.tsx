import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ChangeEvent } from 'react'
import { taoDongBo } from './dongBo'
import { taoFadeAmLuong } from './fadeAmLuong'
import { SAI_SO_TOC_DO, taoDatTocDoVideo } from './tocDoYoutube'
import { baoDoanDangPhat, onYeuCauSeek, type ChiSoHangSong } from './youtubeBus'
import { layPhatNen, onPhatNenDoi, tamDung as tamDungPhatNen, type TrangThaiPlayer } from './phatNen'
import { napYtApi, type YtPlayer } from './ytIframeApi'
import { chiSoHangSong, KHONG_DOAN, timDoanTheoMs, type DoanPhuDe } from './timDuLieu'
import KhungVideo from './KhungVideo'
import BangNghe from './BangNghe'
import { docAmLuongGoc, docCheDo, ghiAmLuongGoc, ghiCheDo, onCheDoDoi } from './tuyChonNoi'
import { khoaDubtrack, laPhanMoRong } from './dubtrackTungPhan'
import { taoNguonBufferDan, type NguonBufferDan } from './nguonBufferDan'
import type { Dubtrack, DubtrackSegment } from './youtubeModel'
import { tenGiong as tenGiongDub } from '../../../components/dubbing/giongDub'
import { t, tSo } from '../../../i18n/dich'
import { giaiUrlTep } from '../../../lib/giaiUrlTep'

/** Nhịp hỏi thời gian video. 50ms ≈ hai khung hình: đủ khít để không nghe thấy
 *  đoạn vào trễ, đủ thưa để không ngốn CPU khi trang có nhiều video. */
const NHIP_TICK_MS = 50
/** Nhịp tìm hàng phụ đề đang đọc khi KHÔNG lồng tiếng: chỉ để tô hàng và vẽ
 *  dòng dưới trình phát nổi, mắt người không phân biệt được dưới 250ms. */
export const NHIP_PHU_DE_MS = 250
const AM_LUONG_DAY = 100
/** Cadence of `onTrangThai`: the bar's progress and play button do not need finer than this. */
export const NHIP_TRANG_THAI_MS = 250
/** After the ready-time `playVideo()` of `tuPhat`, a video neither playing nor buffering by now was blocked. */
const HAN_VIDEO_BI_CHAN_MS = 1_500
/**
 * YouTube echoes our `setPlaybackRate` as an `onPlaybackRateChange` event a few ms later. An event this soon after
 * our set, carrying the value we set, is that echo; anything else is the viewer.
 */
const CUA_SO_TOC_DO_CUA_MINH_MS = 2_500
/** Chip trạng thái chờ âm: giữ id, chữ dựng lúc render để đổi ngôn ngữ không để lại chữ cũ. */
type ChipCho = 'cho_am' | 'bo_qua'
const HIEN_BO_QUA_MS = 4_000
const KHONG_BAN: readonly BanLongTieng[] = []

/** `name`/`message` thật của lỗi, nếu đọc được — duck-type vì `decodeAudioData`
 *  reject bằng `DOMException`, thứ KHÔNG phải luôn là instance của `Error`. */
function chiTietLoi(loi: unknown): string | null {
  if (typeof loi !== 'object' || loi === null) return null
  const { name, message } = loi as { name?: unknown; message?: unknown }
  if (typeof message !== 'string' || message === '') return null
  return typeof name === 'string' && name !== '' ? `${name}: ${message}` : message
}

/**
 * Câu báo cho người dùng khi một lượt bật lồng tiếng hỏng.
 *
 * `HTTP nnn` (tự ném ở dưới khi `fetch` không `ok`) giữ đúng mã — 404 có toast
 * riêng (sprite đã bị xoá, khoá `loiAmDaXoa`). Mọi lỗi khác (`decodeAudioData`
 * từ chối mime/codec, `new AudioContext()` bị trình duyệt chặn…) kèm thêm
 * `name`/`message` thật của lỗi, để phân biệt được nguyên nhân khi người dùng
 * báo lỗi.
 */
function thongDiepLoiAm(loi: unknown): string {
  if (loi instanceof Error && loi.message.startsWith('HTTP ')) {
    return loi.message === 'HTTP 404'
      ? t('editor.youtube.loiAmDaXoa') // The sprite was deleted (manager modal or 30-day GC).
      : t('editor.youtube.loiAmKem', { chiTiet: loi.message })
  }
  const ct = chiTietLoi(loi)
  return ct === null ? t('editor.youtube.loiAm') : t('editor.youtube.loiAmKem', { chiTiet: ct })
}
/**
 * Hạn chờ `onReady` sau khi đã dựng `YT.Player`: iframe player có thể bị chặn
 * (adblock/CSP) dù `iframe_api` đã về, và khi ấy không có sự kiện lỗi nào —
 * cùng lý do với `THOI_HAN_NAP_MS` ở `ytIframeApi.ts`.
 */
export const THOI_HAN_SAN_SANG_MS = 15_000

/**
 * `YT.PlayerState.PLAYING` / `BUFFERING`. Dùng làm dự phòng khi `YT.PlayerState`
 * vắng mặt — bảng hằng này thuộc API công khai của YouTube và đã cố định nhiều
 * năm (UNSTARTED -1, ENDED 0, PLAYING 1, PAUSED 2, BUFFERING 3, CUED 5). Với
 * lớp lồng tiếng, mọi giá trị KHÁC 1 đều là "video không chạy"; riêng khung
 * nổi coi BUFFERING là chưa đổi gì (xem `doiTrangThai`).
 */
const TT_DANG_CHAY = 1
const TT_DANG_DEM = 3

/** Handle for ONE block's player; the page-wide `youtubeBus` would seek every video. */
export interface DieuKhienPlayer {
  layThoiGianMs(): number
  tamDung(): void
  tua(ms: number): void
  /** Resumes a `tuPhat` player the browser kept silent: needs a user gesture. */
  phat(): void
  /** The "Tiếng gốc" level, through the same path as the slider of the block. */
  datAmLuongGoc(amLuong: number): void
  /** `null` = original audio only; a voice of `cacBan` = that dub, on. Call inside a user gesture. */
  chonBan(giong: string | null): void
}

export interface PlayerProps {
  videoId: string
  dubtrack: Dubtrack | null
  /** `dubtrack` is a still-growing partial manifest (the dub task is running). */
  dangSinh?: boolean
  /** Lines dubbed so far of the lines to dub; non-null only while the manifest is partial. */
  tienDo?: { xong: number; tong: number } | null
  /** `null` = xoá lỗi cũ (lượt bật lại thành công). */
  onLoiAm?: (thongBao: string | null) => void
  /** Bề rộng người dùng kéo (px); `null` = theo cột. */
  rong?: number | null
  /** `null`/vắng = trang chỉ đọc, không vẽ tay kéo. */
  onDoiRong?: ((rong: number | null) => void) | null
  /** Các hàng hợp lệ của bảng phụ đề, chỉ số khớp `youtubeBus`. */
  doan?: readonly DoanPhuDe[]
  /**
   * Bản xem lịch sử phiên bản (`Editor.tsx`'s `laBanXem`, đọc qua
   * `editor.extensions` trong `YoutubeBlockUI.tsx` — xem docblock ở đó).
   * Bảng của bản xem là bảng của SNAPSHOT, không phải bảng sống mà
   * `youtubeBus` đang mang chỉ số, nên `true` = ẩn toggle "Nghe lồng tiếng"
   * và không đăng ký nghe/báo lên bus — nếu không, tua/tô ở trang sống làm
   * video của bản xem tua theo, và ngược lại.
   */
  laBanXem?: boolean
  /** Filled while the player is ready, `null` otherwise (review overlay). */
  dieuKhienRef?: { current: DieuKhienPlayer | null }
  /** The page's dubs of this video, one per voice; a picker shows from two on. */
  cacBan?: readonly BanLongTieng[]
  /** The viewer picked the dub of voice `giong`; the parent then passes it as `dubtrack`. */
  onChonBan?: (giong: string) => void
  /** Start position in ms; the seek happens once the player is ready, `playerVars` stay untouched. */
  batDauMs?: number
  /** Start playing (and the dub, when complete) as soon as the player is ready. */
  tuPhat?: boolean
  /**
   * Hosted by the app-level bar instead of a block: no `youtubeBus` traffic, no `KhungVideo`, no
   * controls. A `trongNen` player is the one the page's other players must not pause.
   */
  trongNen?: boolean
  /** Called every `NHIP_TRANG_THAI_MS` while ready, and right after each YouTube state change. */
  onTrangThai?: (t: TrangThaiPlayer) => void
  /** The viewer hands this player's position over to the bar ("Phát nền" button). */
  onPhatNen?: (thoiGianMs: number) => void
  /** The host draws dub on/off, voice, Xem|Nghe, Tiếng gốc; Player keeps frame, Listen panel, API error, load/wait chips. */
  anDieuKhien?: boolean
}

export interface BanLongTieng {
  /** Voice display name. */
  ten: string
  dubtrack: Dubtrack
}

/**
 * Trình phát YouTube + lớp lồng tiếng tiếng Việt phát ĐÈ lên video gốc.
 *
 * Chunk RIÊNG (`lazy(() => import('./Player'))` trong `YoutubeBlockUI.tsx`):
 * IFrame API và Web Audio chỉ cần cho trang thật sự có video, còn `schema.ts`
 * thì tải-ngay ở cả app chính lẫn trang công khai.
 *
 * Quyết định nghe đoạn nào nằm TRỌN trong `taoDongBo` (thuần, có test riêng);
 * file này chỉ nối ba đầu dây vào thế giới thật: thời gian video, nguồn âm
 * Web Audio, và âm lượng của player.
 */
export default function Player({
  videoId,
  dubtrack,
  dangSinh = false,
  tienDo = null,
  onLoiAm,
  rong = null,
  onDoiRong = null,
  doan = KHONG_DOAN,
  laBanXem = false,
  dieuKhienRef,
  cacBan = KHONG_BAN,
  onChonBan,
  batDauMs = 0,
  tuPhat = false,
  trongNen = false,
  onTrangThai,
  onPhatNen,
  anDieuKhien = false,
}: PlayerProps) {
  const hostRef = useRef<HTMLDivElement | null>(null)
  const playerRef = useRef<YtPlayer | null>(null)
  const [sanSang, setSanSang] = useState(false)
  /** Ref twin of `sanSang` for callbacks and cleanups, which must not read the state of an older render. */
  const sanSangRef = useRef(false)
  /** YT player methods are attached only at `onReady` (and gone after `destroy`); before that a call throws. */
  const layPlayer = useCallback(() => (sanSangRef.current ? playerRef.current : null), [])
  const [loiApi, setLoiApi] = useState(false)
  /**
   * Mỗi lượt "Thử lại" (và mỗi `videoId`) là một host div MỚI: YT API thay
   * div bằng iframe của nó và `destroy()` không trả lại div, nên dựng player
   * kế tiếp trên `hostRef` cũ là dựng lên một phần tử đã rời DOM. `key` trên
   * khung bọc buộc React tạo div khác trước khi effect dưới chạy.
   */
  const [luotDung, setLuotDung] = useState(0)
  const cheDo = useSyncExternalStore(onCheDoDoi, docCheDo, docCheDo)
  const [bat, setBat] = useState(false)
  const batRef = useRef(bat)
  batRef.current = bat
  const trongNenRef = useRef(trongNen)
  trongNenRef.current = trongNen
  const tuPhatRef = useRef(tuPhat)
  tuPhatRef.current = tuPhat
  const batDauMsRef = useRef(batDauMs)
  batDauMsRef.current = batDauMs
  const onTrangThaiRef = useRef(onTrangThai)
  onTrangThaiRef.current = onTrangThai
  /** The ready-time `playVideo()` of `tuPhat` got no PLAYING/BUFFERING within `HAN_VIDEO_BI_CHAN_MS`. */
  const videoBiChanRef = useRef(false)
  const [dangTaiAm, setDangTaiAm] = useState(false)
  /**
   * Bản state của `tamDungRef` cho phần vẽ (khung nổi chỉ nổi khi đang chạy),
   * nhưng KHÔNG hạ khi BUFFERING: YouTube bắn BUFFERING→PLAYING ở mỗi lượt tua
   * (bấm hàng phụ đề) và mỗi lần mạng khựng — hạ rồi nâng là khung nổi biến
   * mất rồi hiện lại kèm hoạt ảnh ngay trong thao tác chính của tính năng.
   */
  const [dangChay, setDangChay] = useState(false)
  const [chipCho, setChipCho] = useState<ChipCho | null>(null)
  /** Live row THIS player is reading. The bus is shared by every player on the page, so it cannot say whose line it is. */
  const [hangDangDoc, setHangDangDoc] = useState<ChiSoHangSong | null>(null)
  const hangRef = useRef<ChiSoHangSong | null>(null)
  const baoHang = useCallback((i: ChiSoHangSong | null) => {
    hangRef.current = i
    setHangDangDoc(i)
    baoDoanDangPhat(i)
  }, [])
  /** Dub segment being read: its live row must be looked up again when the table changes under it. */
  const segDangDocRef = useRef<DubtrackSegment | null>(null)
  const boQuaHenRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const ctxRef = useRef<AudioContext | null>(null)
  const nguonBufferRef = useRef<NguonBufferDan | null>(null)
  /** The manifest the running dub was built from, to tell an extension from a different dub. */
  const dubtrackApRef = useRef<Dubtrack | null>(null)
  const dongBoRef = useRef<ReturnType<typeof taoDongBo> | null>(null)
  const dangSinhRef = useRef(dangSinh)
  dangSinhRef.current = dangSinh
  /** The video is paused by our wait for late audio, not by the viewer. */
  const tuDungRef = useRef(false)
  /** Our `pauseVideo` / `playVideo` whose PAUSED / PLAYING has not been seen yet. */
  const choPauseRef = useRef(false)
  const choPlayRef = useRef(false)
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const [fade] = useState(() => taoFadeAmLuong((v) => layPlayer()?.setVolume(v), AM_LUONG_DAY))
  /** Original-track level while a segment speaks ("Tiếng gốc" slider, per device). */
  const [amLuongGoc, setAmLuongGoc] = useState(docAmLuongGoc)
  const amLuongGocRef = useRef(amLuongGoc)
  const dangDuckRef = useRef(false)
  /**
   * Số lượt bật/tắt. Nạp âm là async; không có con dấu này thì một lượt bật đã
   * bị người dùng tắt giữa chừng (hoặc đã unmount) vẫn dựng đồng bộ và phát
   * tiếp khi fetch về. Mọi đường DỪNG đều tăng con dấu — xem `dungLongTieng`.
   */
  const luotRef = useRef(0)
  /** Video đang KHÔNG chạy (paused/ended/buffering) → nhịp tick nghỉ. */
  const tamDungRef = useRef(false)
  /** Hằng PLAYING lấy từ chính đối tượng `YT` khi dựng player. */
  const ttDangChayRef = useRef(TT_DANG_CHAY)
  const onLoiAmRef = useRef(onLoiAm)
  onLoiAmRef.current = onLoiAm
  /** The viewer's own rate (YouTube menu), never our slowdown; `layTocDo` of the sync engine. */
  const tocDoNguoiXemRef = useRef(1)
  /** Rates we set and when, pruned lazily when the next rate event arrives. */
  const tocDoDaDatRef = useRef<{ v: number; luc: number }[]>([])

  const baoCao = useCallback(() => {
    const cb = onTrangThaiRef.current
    const p = layPlayer()
    if (cb === undefined || p === null) return
    const dangChayYt = p.getPlayerState() === ttDangChayRef.current
    const ctxBiChan = ctxRef.current?.state === 'suspended'
    cb({
      dangChay: dangChayYt,
      thoiGianMs: p.getCurrentTime() * 1000,
      thoiLuongMs: p.getDuration() * 1000,
      coLongTieng: batRef.current,
      amBiChan: tuPhatRef.current && (ctxBiChan || videoBiChanRef.current),
    })
  }, [layPlayer])
  const baoCaoRef = useRef(baoCao)
  baoCaoRef.current = baoCao

  const chayTick = useCallback(() => {
    if (tickRef.current !== null) return
    tickRef.current = setInterval(() => {
      // The loader ranks its queue from this position, so it must move before dongBo asks `coAm`.
      nguonBufferRef.current?.capNhatViTri(Math.round((layPlayer()?.getCurrentTime() ?? 0) * 1000))
      dongBoRef.current?.tick()
    }, NHIP_TICK_MS)
  }, [layPlayer])

  const datChipCho = useCallback((chip: ChipCho | null) => {
    if (boQuaHenRef.current !== null) clearTimeout(boQuaHenRef.current)
    boQuaHenRef.current = null
    setChipCho(chip)
    if (chip !== 'bo_qua') return
    boQuaHenRef.current = setTimeout(() => {
      boQuaHenRef.current = null
      setChipCho(null)
    }, HIEN_BO_QUA_MS)
  }, [])

  const nghiTick = useCallback(() => {
    if (tickRef.current === null) return
    clearInterval(tickRef.current)
    tickRef.current = null
  }, [])

  // Key of a dub the host's handle turned on while the old `dubtrack` is still the prop: the `bat` edge re-runs
  // the dub-changed effect before the parent hands the new manifest down, and marking `khoaTruocRef` early
  // would read as "the dub changed" there.
  const khoaChoRef = useRef<string | null>(null)

  const dungLongTieng = useCallback(() => {
    // Tăng con dấu Ở ĐÂY chứ không ở từng nơi gọi: đây là đường dừng DUY NHẤT,
    // và nó cũng là cleanup lúc unmount — một lượt nạp còn đang bay so con dấu
    // này ở mỗi callback của bộ nạp (xem `batLongTieng`) để không cắm state lên
    // component đã chết.
    luotRef.current += 1
    const dangChoAm = tuDungRef.current
    nghiTick()
    // `dung()` drops a running wait without `choAm(false)`, so the chip and the pause flags go here.
    dongBoRef.current?.dung()
    dongBoRef.current = null
    // Also aborts the sprite fetches still in flight: a stop mid-load must not pull the remaining MBs.
    nguonBufferRef.current?.huy()
    nguonBufferRef.current = null
    dubtrackApRef.current = null
    khoaChoRef.current = null
    tuDungRef.current = false
    choPauseRef.current = false
    choPlayRef.current = false
    datChipCho(null)
    // The viewer did not pause this video; leaving it paused with no chip would look like a hang.
    if (dangChoAm) layPlayer()?.playVideo()
    fade.dat(AM_LUONG_DAY)
    // Bản xem không đăng ký lên bus (xem `laBanXem` ở dưới) — báo `null` ở đây
    // vẫn chạy trên MỌI unmount (kể cả của bản xem) nên phải tự loại, nếu
    // không mỗi lần đóng dialog lịch sử lại xoá highlight của trang sống.
    if (!laBanXem && !trongNenRef.current) baoHang(null)
    // Lượt nạp bị cắt ngang không còn gọi `onSanSang` nên không tự tắt được chip.
    setDangTaiAm(false)
    const ctx = ctxRef.current
    ctxRef.current = null
    // close() reject khi context đã đóng (tắt hai lần, unmount sau lỗi); không
    // có gì để cứu và cũng không có gì để báo cho người dùng.
    if (ctx !== null) void Promise.resolve(ctx.close()).catch(() => {})
  }, [baoHang, datChipCho, fade, laBanXem, nghiTick])

  /**
   * Lớp lồng tiếng phải đi theo trạng thái của video: `AudioBufferSourceNode`
   * chạy theo đồng hồ THẬT, nên khi người dùng tạm dừng, đoạn tiếng Việt vẫn
   * chạy hết `durMs` của nó trên một video đứng yên. Tệ hơn, lúc phát tiếp
   * `timDoan` trả về đúng đoạn cũ nên `taoDongBo` coi là "không đổi đoạn" và
   * không phát lại, trong khi duck vẫn bật: phần còn lại của đoạn nghe âm gốc ở
   * mức "Tiếng gốc" mà KHÔNG có tiếng Việt nào.
   */
  const doiTrangThai = useCallback(
    (dangChay: boolean, dangDem: boolean) => {
      tamDungRef.current = !dangChay
      const db = dongBoRef.current
      if (db !== null && dangChay) {
        // Any PLAYING ends the window in which a PAUSED could still be the echo of our `pauseVideo`.
        choPauseRef.current = false
        if (choPlayRef.current) choPlayRef.current = false
        else if (tuDungRef.current) {
          db.nguoiXemPhat()
          tuDungRef.current = false
          datChipCho(null)
        }
      } else if (db !== null && dangDem && choPlayRef.current) {
        // YouTube buffers on the way back from our pause: the stop path would blip the original loud.
        return
      } else if (db !== null && (choPauseRef.current || tuDungRef.current)) {
        // Our own pause (and a buffering blip under it) must leave the tick running, or the arriving audio
        // is never noticed, and must keep the duck and highlight.
        if (dangDem) return
        if (choPauseRef.current) {
          choPauseRef.current = false
          return
        }
        db.nguoiXemDung()
        tuDungRef.current = false
        datChipCho(null)
      }
      if (!dangDem) setDangChay(dangChay)
      if (db === null) return
      if (dangChay) {
        chayTick()
        return
      }
      nghiTick()
      // `dung()` dừng nguồn, nhả duck và báo onDoan(null); nó cũng đặt lại
      // `dangPhat`/`tTruoc` nên tick đầu tiên sau khi phát tiếp sẽ phát lại
      // đoạn hiện tại từ đúng offset mới.
      db.dung()
    },
    [chayTick, datChipCho, nghiTick],
  )
  const doiTrangThaiRef = useRef(doiTrangThai)
  doiTrangThaiRef.current = doiTrangThai

  /**
   * Pausing a video our wait already paused raises no PAUSED, so `doiTrangThai` never sees it: the wait would
   * resume the video later (under the review overlay, for one). Treat it as the viewer's pause here.
   */
  const nguoiXemDungKhiCho = useCallback(() => {
    const db = dongBoRef.current
    const dangChoAm = tuDungRef.current
    // Also outside a wait: an echo still pending from our last pause/resume would swallow the PAUSED coming next.
    tuDungRef.current = false
    choPauseRef.current = false
    choPlayRef.current = false
    if (db === null || !dangChoAm) return
    db.nguoiXemDung()
    datChipCho(null)
    nghiTick()
    db.dung()
    setDangChay(false)
  }, [datChipCho, nghiTick])

  const doiTocDo = useCallback((r: number) => {
    const bayGio = Date.now()
    const conHan = tocDoDaDatRef.current.filter((x) => bayGio - x.luc < CUA_SO_TOC_DO_CUA_MINH_MS)
    const k = conHan.findIndex((x) => Math.abs(x.v - r) <= SAI_SO_TOC_DO)
    if (k >= 0) conHan.splice(k, 1)
    tocDoDaDatRef.current = conHan
    if (k >= 0) return
    tocDoNguoiXemRef.current = r
    dongBoRef.current?.doiTocDoNguoiXem()
  }, [])
  const doiTocDoRef = useRef(doiTocDo)
  doiTocDoRef.current = doiTocDo

  const [datTocDoVideo] = useState(() =>
    taoDatTocDoVideo({
      layPlayer: () => playerRef.current,
      onSeDoi: (q) => tocDoDaDatRef.current.push({ v: q, luc: Date.now() }),
      onTuChoi: (q) => dongBoRef.current?.tuChoiTocDo(q),
    }),
  )

  const baoLoiAm = useCallback((loi: unknown) => {
    // 404 là nhánh ĐÃ XỬ LÝ (sprite bị xoá — modal quản lý hoặc GC 30 ngày,
    // khoá `loiAmDaXoa`), không phải lỗi bất ngờ cần soi console; mọi lỗi
    // khác (mime/codec hỏng, AudioContext bị chặn…) vẫn log để chẩn đoán.
    if (!(loi instanceof Error && loi.message === 'HTTP 404')) {
      console.error('[youtube] dubbing: audio load or decode failed', loi)
    }
    onLoiAmRef.current?.(thongDiepLoiAm(loi))
  }, [])

  /** Toggle off and report: the start failed, or a sprite of the dub is gone. */
  const hongLongTieng = useCallback(
    (loi: unknown) => {
      setBat(false)
      dungLongTieng()
      baoLoiAm(loi)
    },
    [baoLoiAm, dungLongTieng],
  )

  const batLongTieng = useCallback(
    (dt: Dubtrack) => {
      const luot = luotRef.current
      setDangTaiAm(true)
      onLoiAmRef.current?.(null)
      let am: AudioContext
      try {
        // AudioContext dựng TRONG handler click: trình duyệt chỉ cho phép phát
        // âm khi context sinh ra từ một cử chỉ người dùng.
        am = new AudioContext()
      } catch (loi) {
        hongLongTieng(loi)
        return
      }
      ctxRef.current = am
      // `huy()` in `dungLongTieng` aborts the fetches still in flight and silences the callbacks of a
      // stopped turn; the `luot` guard also covers a decode that resolves after the stop.
      const nb = taoNguonBufferDan({
        tai: async (url, signal) => {
          const res = await fetch(giaiUrlTep(url), { signal })
          if (!res.ok) throw new Error(`HTTP ${res.status}`)
          return await res.arrayBuffer()
        },
        giaiMa: (bytes) => am.decodeAudioData(bytes),
        onSanSang: () => {
          if (luot === luotRef.current) setDangTaiAm(false)
        },
        onLoi: (loi) => {
          if (luot !== luotRef.current) return
          // A deleted sprite means the whole dub is gone; any other failure only
          // silences that file's segments, so the rest keeps playing.
          if (loi instanceof Error && loi.message === 'HTTP 404') {
            hongLongTieng(loi)
            return
          }
          setDangTaiAm(false)
          baoLoiAm(loi)
        },
      })
      nguonBufferRef.current = nb
      dubtrackApRef.current = dt
      nb.capNhatViTri(Math.round((layPlayer()?.getCurrentTime() ?? 0) * 1000))
      nb.datManifest(dt.files, dt.segments)
      dongBoRef.current = taoDongBo({
        segments: dt.segments,
        layThoiGianMs: () => Math.round((layPlayer()?.getCurrentTime() ?? 0) * 1000),
        // Đồng hồ âm thanh vẫn chạy khi tab nền bóp `setInterval` — dongBo
        // dùng nó để không đọc nhầm tick trễ thành seek.
        layDongHoMs: () => (ctxRef.current?.currentTime ?? 0) * 1000,
        layTocDo: () => tocDoNguoiXemRef.current,
        datTocDoVideo,
        nguon: {
          phat: (file, offsetMs, durMs) => {
            const buffer = nguonBufferRef.current?.layBuffer(file)
            const ctx = ctxRef.current
            if (buffer === undefined || ctx === null) return () => {}
            const nguon = ctx.createBufferSource()
            nguon.buffer = buffer
            nguon.connect(ctx.destination)
            nguon.start(0, offsetMs / 1000, durMs / 1000)
            let daDung = false
            return () => {
              if (daDung) return
              daDung = true
              // stop() ném InvalidStateError khi node đã tự kết thúc.
              try {
                nguon.stop()
              } catch {
                /* node đã chạy hết, không còn gì để dừng */
              }
            }
          },
        },
        duck: (batDuck) => {
          dangDuckRef.current = batDuck
          fade.toi(batDuck ? amLuongGocRef.current : AM_LUONG_DAY)
        },
        // Bus mang chỉ số của bảng SỐNG; segment của manifest phải quy đổi
        // ở đây, nơi duy nhất cầm cả hai (`doanRef` là bảng lúc này).
        onDoan: (seg) => {
          if (trongNenRef.current) return
          segDangDocRef.current = seg
          baoHang(seg === null ? null : chiSoHangSong(doanRef.current, seg))
        },
        coAm: (i) => nb.coAm(i),
        choAm: (cho, boQua) => {
          const p = layPlayer()
          if (cho) {
            tuDungRef.current = true
            choPauseRef.current = true
            choPlayRef.current = false
            datChipCho('cho_am')
            p?.pauseVideo()
            return
          }
          tuDungRef.current = false
          choPlayRef.current = true
          datChipCho(boQua === true ? 'bo_qua' : null)
          p?.playVideo()
        },
        // Read through a ref: the page block replacing the partial flips it without rebuilding the engine.
        dangSinh: () => dangSinhRef.current,
      })
      // Bật lồng tiếng trong lúc video đang tạm dừng thì chưa được chạy nhịp:
      // `onStateChange` chỉ bắn khi trạng thái ĐỔI, nên không có sự kiện nào
      // tới để sửa sai sau đó.
      const tt = layPlayer()?.getPlayerState()
      tamDungRef.current = tt !== undefined && tt !== ttDangChayRef.current
      if (!tamDungRef.current) chayTick()
    },
    [baoHang, baoLoiAm, chayTick, datChipCho, datTocDoVideo, fade, hongLongTieng, layPlayer],
  )

  // Khai báo TRƯỚC effect dựng player: lúc unmount React chạy cleanup theo thứ
  // tự khai báo, nên `setVolume(100)` ở đây còn gặp player sống.
  useEffect(() => dungLongTieng, [dungLongTieng])

  useEffect(() => {
    let daHuy = false
    let dongHo: ReturnType<typeof setTimeout> | null = null
    setLoiApi(false)
    setSanSang(false)
    sanSangRef.current = false
    // Player mới = âm lượng mặc định của YouTube và chưa có trạng thái nào.
    fade.dat(AM_LUONG_DAY)
    tamDungRef.current = false
    tocDoNguoiXemRef.current = 1
    tocDoDaDatRef.current = []
    setDangChay(false)
    napYtApi().then(
      (YT) => {
        if (daHuy || hostRef.current === null) return
        const ttDangChay = YT.PlayerState?.PLAYING ?? TT_DANG_CHAY
        const ttDangDem = YT.PlayerState?.BUFFERING ?? TT_DANG_DEM
        ttDangChayRef.current = ttDangChay
        // Đặt đồng hồ TRƯỚC khi dựng: `onReady` có thể bắn ngay trong constructor.
        dongHo = setTimeout(() => {
          if (!daHuy) setLoiApi(true)
        }, THOI_HAN_SAN_SANG_MS)
        try {
          playerRef.current = new YT.Player(hostRef.current, {
            videoId,
            host: 'https://www.youtube-nocookie.com',
            playerVars: { rel: 0 },
            events: {
              onReady: () => {
                if (daHuy) return
                if (dongHo !== null) clearTimeout(dongHo)
                // A rate the viewer chose before ready raises no event; `onReady` can fire inside the constructor,
                // before `playerRef` is set, and then the default 1 stands.
                const r = playerRef.current?.getPlaybackRate()
                if (typeof r === 'number' && Number.isFinite(r) && r > 0) tocDoNguoiXemRef.current = r
                sanSangRef.current = true
                setSanSang(true)
              },
              onStateChange: (e) => {
                if (daHuy) return
                const dangChayYt = e.data === ttDangChay
                if (dangChayYt) {
                  videoBiChanRef.current = false
                  // One sound source at a time: a block player starting silences the background one.
                  if (!trongNenRef.current) tamDungPhatNen()
                }
                doiTrangThaiRef.current(dangChayYt, e.data === ttDangDem)
                baoCaoRef.current()
              },
              onPlaybackRateChange: (e) => {
                if (!daHuy) doiTocDoRef.current(e.data)
              },
            },
          })
        } catch {
          clearTimeout(dongHo)
          setLoiApi(true)
        }
      },
      () => {
        if (!daHuy) setLoiApi(true)
      },
    )
    return () => {
      daHuy = true
      sanSangRef.current = false
      if (dongHo !== null) clearTimeout(dongHo)
      playerRef.current?.destroy()
      playerRef.current = null
    }
  }, [videoId, luotDung, fade])

  useEffect(() => {
    // Bản xem không đăng ký nghe: bảng của nó không phải bảng sống, nên một
    // yêu cầu seek tới từ cú bấm ở TRANG SỐNG không được phép tua video này
    // (và ngược lại — xem `laBanXem` ở `youtubeSyncExtension.ts`).
    if (!sanSang || laBanXem || trongNen) return
    return onYeuCauSeek((ms) => {
      playerRef.current?.seekTo(ms / 1000, true)
    })
  }, [sanSang, laBanXem, trongNen])

  // The other direction of "one sound source": the bar starting silences this block player. Only the
  // false -> true edge counts, so neither side reacts to the other merely playing (no ping-pong).
  useEffect(() => {
    if (laBanXem || trongNen) return
    let truoc = layPhatNen()?.trangThai.dangChay ?? false
    return onPhatNenDoi(() => {
      const nay = layPhatNen()?.trangThai.dangChay ?? false
      const batDau = nay && !truoc
      truoc = nay
      if (!batDau) return
      nguoiXemDungKhiCho()
      playerRef.current?.pauseVideo()
    })
  }, [laBanXem, trongNen, nguoiXemDungKhiCho])

  const chonBanRef = useRef<(giong: string | null) => void>(() => {})

  const datAmLuongGoc = useCallback(
    (moi: number) => {
      amLuongGocRef.current = moi
      setAmLuongGoc(moi)
      ghiAmLuongGoc(moi)
      // The viewer is listening for the change: no fade, and not only from the next segment on.
      if (dongBoRef.current === null || !dangDuckRef.current) return
      fade.dat(moi)
    },
    [fade],
  )

  useEffect(() => {
    if (!sanSang || dieuKhienRef === undefined) return
    dieuKhienRef.current = {
      layThoiGianMs: () => Math.round((layPlayer()?.getCurrentTime() ?? 0) * 1000),
      tamDung: () => {
        nguoiXemDungKhiCho()
        playerRef.current?.pauseVideo()
      },
      tua: (ms) => {
        const p = playerRef.current
        if (p === null) return
        const dangChay = p.getPlayerState() === ttDangChayRef.current
        p.seekTo(ms / 1000, true)
        // seekTo starts a cued or ended video; only a paused one stays paused.
        if (!dangChay) p.pauseVideo()
      },
      phat: () => {
        // A context born outside a gesture starts suspended; this call comes from the bar's tap.
        const ctx = ctxRef.current
        if (ctx !== null) void Promise.resolve(ctx.resume()).catch(baoLoiAm)
        playerRef.current?.playVideo()
      },
      datAmLuongGoc,
      // Through a ref: the handle outlives renders, `chonBan` reads this render's `bat` and `cacBan`.
      chonBan: (giong) => chonBanRef.current(giong),
    }
    return () => {
      dieuKhienRef.current = null
    }
  }, [sanSang, dieuKhienRef, nguoiXemDungKhiCho, datAmLuongGoc, baoLoiAm])

  const doanRef = useRef(doan)
  doanRef.current = doan

  // The engine reports a segment only on entry, so an edit of the table mid-line would leave the old row number.
  useEffect(() => {
    const seg = segDangDocRef.current
    if (seg === null) return
    const i = chiSoHangSong(doan, seg)
    // `doan` is a new array on every edit of the page: repeating an unmoved row would take the shared
    // highlight back from another video playing at the same time.
    if (i !== hangRef.current) baoHang(i)
  }, [doan, baoHang])

  /**
   * Hàng phụ đề đang đọc khi KHÔNG lồng tiếng. Lúc lồng tiếng, `taoDongBo` đã
   * báo `onDoan` theo segment đang đọc (quy về hàng sống ở `chiSoHangSong`)
   * và nhịp này nhường (`dongBoRef !== null`): hai nguồn cùng bắn lên bus là
   * hai cách đếm đoạn tranh nhau tô một hàng.
   * Chỉ chạy khi video đang chạy — video đứng thì hàng đang tô cũng đứng.
   */
  useEffect(() => {
    // Bản xem không báo lên bus (xem docblock prop `laBanXem`): hàng nó đọc là
    // của snapshot, báo chỉ số đó lên trang sống là tô sai hàng ở đó.
    if (!sanSang || !dangChay || laBanXem || trongNen) return
    let truoc: number | null = null
    const id = setInterval(() => {
      // Quên chỉ số đã báo trong lúc nhường: tắt lồng tiếng ngay trong cùng
      // đoạn thì bus vừa nhận `null` từ `dungLongTieng`, phải báo lại dù
      // đoạn không đổi — nếu không hàng đứng trắng tới khi sang đoạn kế.
      if (dongBoRef.current !== null) {
        truoc = null
        return
      }
      if (playerRef.current === null) return
      const ms = Math.round(playerRef.current.getCurrentTime() * 1000)
      const i = timDoanTheoMs(doanRef.current, ms)
      if (i === truoc) return
      truoc = i
      baoHang(i)
    }, NHIP_PHU_DE_MS)
    return () => {
      clearInterval(id)
      // Chỉ xoá dấu của CHÍNH nhịp này: lúc lồng tiếng, `dungLongTieng` tự báo null.
      if (truoc !== null && dongBoRef.current === null) baoHang(null)
    }
  }, [sanSang, dangChay, laBanXem, trongNen, baoHang])

  const coTrangThai = onTrangThai !== undefined
  useEffect(() => {
    if (!sanSang || !coTrangThai) return
    const id = setInterval(() => baoCaoRef.current(), NHIP_TRANG_THAI_MS)
    return () => clearInterval(id)
  }, [sanSang, coTrangThai])

  const khoa = khoaDubtrack(dubtrack)
  const khoaTruocRef = useRef(khoa)
  const soDoan = dubtrack?.segments.length ?? 0
  const dubtrackRef = useRef(dubtrack)
  dubtrackRef.current = dubtrack

  /**
   * Bản lồng tiếng biến mất hoặc ĐỔI trong lúc đang nghe: dừng âm và tắt toggle.
   *
   * Biến mất (người dùng xoá block `dubtrack`) thì toggle cũng thôi được vẽ, nên
   * không tắt là âm chạy tiếp mà không còn nút nào dừng được. Đổi sang bản mới
   * (bản cuối trang thắng) thì buffer trong tay đã thuộc về manifest
   * cũ — giữ toggle bật là phát tiếp đúng thứ âm mà trang không còn nhận nữa.
   * Tắt rồi để người dùng bấm lại là đường nạp buffer mới DUY NHẤT: `batLongTieng`
   * chỉ chạy từ cú bấm, vì AudioContext cần một cử chỉ người dùng.
   *
   * Exception: a manifest that only appends to the playing one (a new chunk, or the page block
   * replacing the partial once `/xong` lands) is handed to the running engine
   * and loader, so playback goes on with no gap and the clip in flight is not restarted.
   */
  useEffect(() => {
    const cu = dubtrackApRef.current
    const moi = dubtrackRef.current
    const db = dongBoRef.current
    const nb = nguonBufferRef.current
    if (
      bat && cu !== null && moi !== null && db !== null && nb !== null &&
      (khoaDubtrack(cu) !== khoa || cu.segments.length !== soDoan) &&
      laPhanMoRong(cu, moi)
    ) {
      let daThem = true
      try {
        db.themDoan(moi.segments.slice(cu.segments.length))
      } catch (loi) {
        // Out-of-order segments would corrupt dongBo's binary search: treat it as a different dub.
        console.error('[youtube] dubbing: extended version has out-of-order playStart', loi)
        daThem = false
      }
      if (daThem) {
        // Same array as dongBo: `coAm(i)` indexes segments by position in both.
        nb.datManifest(moi.files, moi.segments)
        dubtrackApRef.current = moi
        khoaTruocRef.current = khoa
        return
      }
    }
    if (khoaChoRef.current !== null && khoaChoRef.current === khoa) {
      khoaChoRef.current = null
      khoaTruocRef.current = khoa
      return
    }
    if (khoaTruocRef.current === khoa) return
    khoaTruocRef.current = khoa
    if (!bat) return
    setBat(false)
    dungLongTieng()
  }, [khoa, soDoan, bat, dungLongTieng])

  const doiAmLuongGoc = (e: ChangeEvent<HTMLInputElement>) => datAmLuongGoc(Number(e.currentTarget.value))

  // Both run inside the viewer's gesture (the AudioContext needs it), from the block's controls or the host's handle.
  const datLongTieng = (moi: boolean, dub: Dubtrack | null) => {
    setBat(moi)
    if (moi) {
      // Con dấu mới cho lượt bật này; đường TẮT tự tăng trong `dungLongTieng`.
      luotRef.current += 1
      if (dub !== null) batLongTieng(dub)
    } else {
      dungLongTieng()
    }
  }

  const chuyenBan = (moi: Dubtrack, batNeuTat: boolean) => {
    if (bat) {
      // Reload here, inside the viewer's gesture, instead of letting the dub-changed effect switch the toggle
      // off. Marking the new key as seen keeps that effect from stopping this turn when the parent hands
      // `moi` down.
      dungLongTieng()
      // A new pick replaces any pending one.
      khoaChoRef.current = null
      khoaTruocRef.current = khoaDubtrack(moi)
      batLongTieng(moi)
    } else if (batNeuTat) {
      khoaChoRef.current = khoaDubtrack(moi)
      datLongTieng(true, moi)
    }
    onChonBan?.(moi.giong)
  }

  const doiBan = (e: ChangeEvent<HTMLSelectElement>) => {
    const moi = cacBan.find((b) => b.dubtrack.giong === e.currentTarget.value)?.dubtrack
    if (moi === undefined) return
    chuyenBan(moi, false)
  }

  const doiToggle = (e: ChangeEvent<HTMLInputElement>) => {
    if (!sanSang) return
    datLongTieng(e.currentTarget.checked, dubtrack)
  }

  chonBanRef.current = (giong) => {
    if (!sanSang) return
    if (giong === null) {
      if (bat) datLongTieng(false, null)
      return
    }
    // The prop's own voice counts too: a partial dub is handed down as `dubtrack` and is not a page block.
    const moi =
      cacBan.find((b) => b.dubtrack.giong === giong)?.dubtrack ??
      (dubtrackRef.current?.giong === giong ? dubtrackRef.current : undefined)
    if (moi === undefined) return
    // Re-picking the voice that plays would refetch the sprites and rebuild the AudioContext for nothing.
    if (bat && dubtrackApRef.current?.giong === giong) return
    chuyenBan(moi, true)
  }

  // Runs once per ready player (a retry re-readies); reads the props through refs so a later prop change
  // does not restart the video.
  useEffect(() => {
    if (!sanSang) return
    const p = playerRef.current
    if (p === null) return
    if (batDauMsRef.current > 0) p.seekTo(batDauMsRef.current / 1000, true)
    if (!tuPhatRef.current) return
    p.playVideo()
    const dt = dubtrackRef.current
    if (dt !== null && !dangSinhRef.current) {
      setBat(true)
      batLongTieng(dt)
    }
    videoBiChanRef.current = false
    const id = setTimeout(() => {
      const tt = layPlayer()?.getPlayerState()
      if (tt === undefined) return
      if (tt !== ttDangChayRef.current && tt !== TT_DANG_DEM) videoBiChanRef.current = true
      baoCaoRef.current()
    }, HAN_VIDEO_BI_CHAN_MS)
    return () => clearTimeout(id)
    // Once per ready player: `batLongTieng` only closes over refs and stable callbacks.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sanSang])

  const khoiLoiApi = loiApi ? (
    <div className="youtube-loi" role="alert" data-testid="youtube-player-loi">
      {t('editor.youtube.loiApi')}{' '}
      <button
        type="button"
        className="youtube-thu-lai"
        data-testid="youtube-player-thu-lai"
        onClick={() => setLuotDung((n) => n + 1)}
      >
        {t('editor.youtube.thuLai')}
      </button>
    </div>
  ) : null

  if (trongNen) {
    return (
      <>
        <div key={`${videoId}|${luotDung}`} className="youtube-player-nen" data-testid="phat-nen-iframe">
          <div ref={hostRef} className="youtube-player-host" data-testid="youtube-player-host" />
        </div>
        {khoiLoiApi}
      </>
    )
  }

  // Same condition as the `.youtube-am` group holding the toggle: without a dub there is nothing to listen to.
  const coCheDo = dubtrack !== null && !laBanXem
  const nghe = coCheDo && cheDo === 'nghe'
  // A voice still on its first generation is not in `cacBan` yet; `tenGiongDub` still names local
  // voices (and labels unknown ones as legacy) instead of showing the internal id.
  const tenGiong =
    dubtrack === null ? '' : (cacBan.find((b) => b.dubtrack.giong === dubtrack.giong)?.ten ?? tenGiongDub(dubtrack.giong, []))

  // Children keep fixed positions across modes so toggling never remounts KhungVideo (that would reload the iframe).
  return (
    <div className="youtube-player" data-che-do={nghe ? 'nghe' : 'xem'}>
      <KhungVideo khungKey={`${videoId}|${luotDung}`} rong={rong} onDoiRong={onDoiRong} dangChay={dangChay} doan={doan} laBanXem={laBanXem} nghe={nghe}>
        {/* YT API THAY THẾ phần tử này bằng <iframe> của nó, nên testid nhận
            diện khung nằm ở thẻ cha (`.youtube-khung` trong KhungVideo) chứ không ở đây. */}
        <div ref={hostRef} className="youtube-player-host" data-testid="youtube-player-host" />
      </KhungVideo>

      {nghe ? <BangNghe doan={doan} hang={hangDangDoc} tenGiong={tenGiong} dangChay={dangChay} /> : null}

      {khoiLoiApi}

      {coCheDo ? (
        <div className="youtube-am">
          {anDieuKhien ? null : (
          <>
          <label className="youtube-nghe">
            {/* Khoá tới `onReady`: trước đó `getPlayerState`/`getCurrentTime`
                chưa tồn tại, bật lồng tiếng là phát tiếng Việt từ 0 ms trên
                khung trống và fade ném TypeError mỗi nhịp. */}
            <input
              type="checkbox"
              data-testid="youtube-nghe-long-tieng"
              checked={bat}
              disabled={!sanSang}
              onChange={doiToggle}
            />
            {t('editor.youtube.ngheLongTieng')}
            {tienDo !== null ? ` ${tSo('editor.youtube.dangSinh', tienDo.tong, { xong: tienDo.xong })}` : ''}
          </label>
          <div className="youtube-che-do" role="group" aria-label={t('editor.youtube.cheDoXem')} data-testid="youtube-che-do">
            <button type="button" data-testid="youtube-che-do-xem" aria-pressed={!nghe} onClick={() => ghiCheDo('xem')}>
              {t('editor.youtube.xem')}
            </button>
            <button type="button" data-testid="youtube-che-do-nghe" aria-pressed={nghe} onClick={() => ghiCheDo('nghe')}>
              {t('editor.youtube.nghe')}
            </button>
          </div>
          {/* Hidden while the played dub's voice is not on the page yet (its first generation): `value`
              would match no option and the select would show another voice's name. */}
          {cacBan.length > 1 && cacBan.some((b) => b.dubtrack.giong === dubtrack.giong) ? (
            // Locked while a dub generates: the partial plays no matter what is picked here.
            <select
              data-testid="youtube-chon-ban"
              aria-label={t('editor.youtube.banLongTieng')}
              value={dubtrack.giong}
              disabled={dangSinh}
              onChange={doiBan}
            >
              {cacBan.map((b) => (
                <option key={b.dubtrack.giong} value={b.dubtrack.giong}>
                  {b.ten}
                </option>
              ))}
            </select>
          ) : null}
          <label className="youtube-nghe youtube-am-goc">
            {t('editor.youtube.tiengGoc')}
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              data-testid="youtube-am-luong-goc"
              value={amLuongGoc}
              onChange={doiAmLuongGoc}
            />
          </label>
          {onPhatNen !== undefined && bat && !dangSinh ? (
            <button
              type="button"
              className="youtube-phat-nen"
              data-testid="youtube-phat-nen"
              onClick={() => onPhatNen((layPlayer()?.getCurrentTime() ?? 0) * 1000)}
            >
              {t('editor.youtube.phatNen')}
            </button>
          ) : null}
          </>
          )}
          {dangTaiAm ? (
            <span className="youtube-chip" data-testid="youtube-dang-tai-am">
              {t('editor.youtube.dangTaiAm')}
            </span>
          ) : null}
          {chipCho !== null ? (
            <span className="youtube-chip" data-testid="youtube-cho-am">
              {chipCho === 'cho_am' ? t('editor.youtube.chipChoAm') : t('editor.youtube.chipBoQua')}
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
