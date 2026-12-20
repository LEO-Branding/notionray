import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { RONG_TOI_THIEU } from './youtubeModel'
import { onDoanDangPhat } from './youtubeBus'
import {
  RONG_NOI, docGocNoi, docPhuDeNoi, docRongNoi, ghiGocNoi, ghiPhuDeNoi, ghiRongNoi, type GocNoi, type PhuDeNoi,
} from './tuyChonNoi'
import type { DoanPhuDe } from './timDuLieu'
import { t } from '../../../i18n/dich'

export { RONG_NOI }

/** Side (px) of the square video box in Listen mode (D6: never smaller while visible). */
export const CO_NGHE = 200

/**
 * Lề (px) giữa khung nổi và mép viewport — phải bằng `--space-4` mà
 * `youtube.css` dùng cho `right`/`bottom`/`max-width` của `.youtube-hop[data-noi]`.
 */
const LE_NOI = 16

/** `max-width` đã tính của khung nổi; jsdom/CSS chưa nạp trả rỗng → viewport trừ lề. */
function tranNoi(hop: HTMLElement): number {
  const px = parseFloat(getComputedStyle(hop).maxWidth)
  return Number.isFinite(px) ? px : window.innerWidth - 2 * LE_NOI
}

interface LuotKeo {
  x0: number
  rong0: number
  toiDa: number
  /** Bề rộng cuối đã vẽ, để `lostpointercapture` ghi được mà không đọc toạ độ. */
  rongCuoi: number
  /** Tay kéo nào đang cầm: hai đích ghi khác nhau (trang / localStorage). */
  noi: boolean
  /**
   * Kéo sang TRÁI mới rộng ra: khung nổi neo góc dưới phải. Khung trong luồng
   * và khung nổi neo dưới trái đều giữ mép trái nên kéo sang phải là rộng ra.
   */
  dao: boolean
}

function kepRong(k: LuotKeo, clientX: number): number {
  const dx = clientX - k.x0
  return Math.round(Math.min(k.toiDa, Math.max(RONG_TOI_THIEU, k.rong0 + (k.dao ? -dx : dx))))
}

/** Lượt dời khung nổi bằng thanh chân: khung đi theo con trỏ, thả ra thì bám góc gần nhất. */
interface LuotDoi {
  x0: number
  y0: number
}

export interface KhungVideoProps {
  /**
   * Key của `.youtube-khung`: mỗi lượt "Thử lại"/đổi video là một host div MỚI
   * (YT API thay host bằng iframe; xem `luotDung` ở `Player.tsx`). Key phải
   * nằm trên phần tử BỌC host chứ không trên host: React gỡ host cũ bằng
   * `removeChild` trên một div đã rời DOM thì ném.
   */
  khungKey: string
  /** px do người dùng kéo; `null` = theo cột. */
  rong: number | null
  /** `null` = trang chỉ đọc, không vẽ tay kéo. */
  onDoiRong: ((rong: number | null) => void) | null
  dangChay: boolean
  doan: readonly DoanPhuDe[]
  /** Bản xem lịch sử phiên bản (xem docblock `PlayerProps.laBanXem`) — không
   *  đăng ký nghe `youtubeBus`, nên chú phụ đề nổi không hiện chữ của một
   *  đoạn đang phát ở TRANG SỐNG. */
  laBanXem?: boolean
  /**
   * Listen mode: the in-flow box shrinks to `CO_NGHE` square. Plain prop (the
   * preference lives in `tuyChonNoi`); the iframe node must stay mounted, so
   * only `style`/`data-nghe` change.
   */
  nghe?: boolean
  children: ReactNode
}

/**
 * Khung bọc trình phát: chiều rộng kéo được, và NỔI ở một góc dưới khi người
 * dùng cuộn qua trong lúc video đang chạy — kèm dòng phụ đề đang phát. Đã nổi
 * thì giữ nguyên kể cả khi video dừng; chỉ × hoặc cuộn về chỗ video mới thôi nổi.
 *
 * Trong lúc kéo, `data-keo` tắt `pointer-events` của iframe (youtube.css): con
 * trỏ đi vào vùng iframe cross-origin là mọi `pointermove`/`pointerup` biến
 * mất, KỂ CẢ khi đã `setPointerCapture` (đo trên Chrome: chỉ còn `pointerdown`
 * và `gotpointercapture`), và tay kéo đứng im ở bề rộng lúc bấm xuống.
 * Ba đường kết thúc kéo, ba nghĩa khác nhau: `pointerup` ghi theo con trỏ;
 * `pointercancel` HUỶ (Chromium dựng nó với `clientX = 0`, đọc toạ độ là ghi
 * `RONG_TOI_THIEU` vào CRDT trên một cử chỉ bị hệ thống chen ngang);
 * `lostpointercapture` không qua hai đường kia ghi bề rộng CUỐI người dùng
 * đã thấy. Tay kéo bị gỡ giữa chừng (khung nổi lên hoặc về chỗ, mất quyền
 * sửa) thì không sự kiện nào tới nữa — effect bên dưới huỷ lượt kéo, nếu
 * không `data-keo` kẹt và iframe mất `pointer-events` vĩnh viễn.
 *
 * Nổi bằng `position: fixed` trên CHÍNH phần tử đang chứa iframe, không portal,
 * không dời node: một iframe rời DOM rồi gắn lại là tải lại từ đầu, mất cả vị
 * trí phát lẫn lớp lồng tiếng đang chạy trên nó. Chỗ trống để lại được giữ
 * bằng chiều cao đo qua ResizeObserver lúc còn trong luồng, nên trang không
 * giật khi khung rời đi hay quay về.
 *
 * Khung nổi có tay kéo cỡ ở góc trên phía đối diện góc neo, và một thanh chân
 * (nút đổi bên, hai nút bật/tắt Gốc/Việt) kéo được để dời khung: thả ở nửa
 * nào của viewport thì bám góc dưới bên đó. Bề rộng nổi, góc neo lẫn cờ phụ
 * đề là tuỳ chọn của người xem (`tuyChonNoi`), có cả trên trang chỉ đọc.
 */
export default function KhungVideo({ khungKey, rong, onDoiRong, dangChay, doan, laBanXem = false, nghe = false, children }: KhungVideoProps) {
  const choRef = useRef<HTMLDivElement | null>(null)
  const hopRef = useRef<HTMLDivElement | null>(null)
  /** Khung đã cuộn ra khỏi viewport. */
  const [khuat, setKhuat] = useState(false)
  /** Người dùng bấm × trên khung nổi: thôi nổi cho tới lượt khuất KẾ TIẾP. */
  const [ghim, setGhim] = useState(false)
  /** Chiều cao trong luồng gần nhất, để giữ chỗ khi khung nổi. */
  const caoRef = useRef(0)
  /** Bề rộng tạm trong lúc kéo; `null` khi không kéo. */
  const [rongKeo, setRongKeo] = useState<number | null>(null)
  const keoRef = useRef<LuotKeo | null>(null)
  const [doanI, setDoanI] = useState<number | null>(null)
  const [rongNoi, setRongNoi] = useState(docRongNoi)
  const [phuDe, setPhuDe] = useState<PhuDeNoi>(docPhuDeNoi)
  const [gocNoi, setGocNoi] = useState<GocNoi>(docGocNoi)
  /** Độ dời tạm trong lúc kéo thanh chân; `null` khi không dời. */
  const [doi, setDoi] = useState<{ dx: number; dy: number } | null>(null)
  const doiRef = useRef<LuotDoi | null>(null)
  /**
   * Trạng thái nổi DÍNH: vào khi khuất + đang chạy + chưa ghim, nhưng chỉ ra
   * khi khung hiện lại hoặc người dùng bấm ×. Video tạm dừng/kết thúc không
   * kéo khung về chỗ cũ: người xem dừng để đọc bảng thì khung
   * biến mất rồi hiện lại mỗi lần bấm play là thứ họ không muốn.
   */
  const [noi, setNoi] = useState(false)

  useEffect(() => {
    if (!khuat) setNoi(false)
    else if (dangChay && !ghim) setNoi(true)
  }, [khuat, dangChay, ghim])

  useEffect(() => {
    const cho = choRef.current
    if (cho === null) return
    // Vắng API (trình duyệt cũ, jsdom) thì khung chỉ không nổi — video vẫn xem được.
    if (typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver((entries) => {
      const thay = entries[entries.length - 1]?.isIntersecting ?? true
      setKhuat(!thay)
      // Ghim chỉ có nghĩa cho MỘT lượt khuất: cuộn về rồi cuộn qua lần nữa là
      // ý muốn mới.
      if (thay) setGhim(false)
    })
    io.observe(cho)
    return () => io.disconnect()
  }, [])

  // Đo chiều cao chỉ khi còn trong luồng: lúc nổi, khung đã rời khỏi cột nên
  // chiều cao của nó không còn là chỗ cần giữ.
  useEffect(() => {
    if (noi) return
    const hop = hopRef.current
    if (hop === null) return
    const ro = new ResizeObserver((entries) => {
      const cao = entries[entries.length - 1]?.contentRect.height
      if (typeof cao === 'number' && cao > 0) caoRef.current = cao
    })
    ro.observe(hop)
    return () => ro.disconnect()
  }, [noi])

  useEffect(() => {
    // Bản xem không tham gia bus: chỉ số tới từ đây luôn là của
    // trang sống, và tô chú phụ đề nổi theo nó là hiện chữ SAI video.
    if (laBanXem) return
    return onDoanDangPhat(setDoanI)
  }, [laBanXem])

  const huyKeo = useCallback(() => {
    keoRef.current = null
    setRongKeo(null)
  }, [])

  const huyDoi = useCallback(() => {
    doiRef.current = null
    setDoi(null)
  }, [])

  const coTayKeo = onDoiRong !== null && !noi && !nghe
  // Tay kéo nào cũng chỉ sống trong một trạng thái (trong luồng có quyền sửa /
  // đang nổi); trạng thái đổi là tay kéo đang cầm đã bị gỡ.
  useEffect(() => {
    huyKeo()
    huyDoi()
  }, [coTayKeo, noi, huyKeo, huyDoi])

  const batDauKeo = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>, keoNoi: boolean) => {
      if (e.button !== 0 || hopRef.current === null || choRef.current === null) return
      e.preventDefault()
      // Bắt con trỏ TRƯỚC khi mở trạng thái kéo: trình duyệt thật cần capture
      // để kéo nhanh ra ngoài tay cầm không mất sự kiện; ném (con trỏ đã
      // không còn hoạt động) thì bỏ lượt kéo thay vì mở một lượt không bao
      // giờ nhận được `pointerup`. jsdom không có hàm này.
      try {
        if (typeof e.currentTarget.setPointerCapture === 'function') e.currentTarget.setPointerCapture(e.pointerId)
      } catch {
        return
      }
      // Khung nổi: trần là `max-width` CSS đang áp, không phải viewport trừ
      // lề — trang /p/ có rail mục lục cắt hẹp hơn (publicPage.css), và kẹp
      // theo số khác CSS thì `rongNoi` đã lưu lớn hơn bề rộng đang hiện, lượt
      // kéo sau có một vùng chết. Khung trong luồng phải đo, vì `null` nghĩa
      // là "theo cột".
      const toiDa = keoNoi ? tranNoi(hopRef.current) : choRef.current.getBoundingClientRect().width
      const rong0 = keoNoi ? Math.min(rongNoi, toiDa) : Math.round(hopRef.current.getBoundingClientRect().width)
      keoRef.current = { x0: e.clientX, rong0, toiDa, rongCuoi: rong0, noi: keoNoi, dao: keoNoi && gocNoi === 'duoi-phai' }
      setRongKeo(rong0)
    },
    [rongNoi, gocNoi],
  )
  const batDauKeoCot = useCallback((e: ReactPointerEvent<HTMLDivElement>) => batDauKeo(e, false), [batDauKeo])
  const batDauKeoNoi = useCallback((e: ReactPointerEvent<HTMLDivElement>) => batDauKeo(e, true), [batDauKeo])

  const dangKeo = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    const k = keoRef.current
    if (k === null) return
    k.rongCuoi = kepRong(k, e.clientX)
    setRongKeo(k.rongCuoi)
  }, [])

  const ghiRong = useCallback(
    (k: LuotKeo) => {
      if (k.noi) {
        setRongNoi(k.rongCuoi)
        ghiRongNoi(k.rongCuoi)
        return
      }
      // Kéo tới hết cột = "theo cột": không ghim một số px sẽ sai ngay khi
      // cửa sổ đổi cỡ.
      const gia = k.rongCuoi >= k.toiDa ? null : k.rongCuoi
      if (gia !== rong) onDoiRong?.(gia)
    },
    [onDoiRong, rong],
  )

  const nhaKeo = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      const k = keoRef.current
      if (k === null) return
      k.rongCuoi = kepRong(k, e.clientX)
      // Đặt lại state TRƯỚC khi ghi: `onDoiRong` ném (block vừa bị xoá) thì
      // không kẹt `data-keo`.
      huyKeo()
      ghiRong(k)
    },
    [ghiRong, huyKeo],
  )

  // Sau `pointerup`/`pointercancel` trình duyệt bắn thêm `lostpointercapture`;
  // `keoRef` đã null nên lượt hai là no-op.
  const matCapture = useCallback(() => {
    const k = keoRef.current
    if (k === null) return
    huyKeo()
    ghiRong(k)
  }, [ghiRong, huyKeo])

  const datGoc = useCallback((goc: GocNoi) => {
    setGocNoi(goc)
    ghiGocNoi(goc)
  }, [])

  const batDauDoi = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    // The corner and Gốc/Việt buttons sit on the same bar: pressing them is a click, not a move.
    if (e.button !== 0 || (e.target as Element).closest('button') !== null) return
    e.preventDefault()
    // Same capture-first rule as `batDauKeo`.
    try {
      if (typeof e.currentTarget.setPointerCapture === 'function') e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      return
    }
    doiRef.current = { x0: e.clientX, y0: e.clientY }
    setDoi({ dx: 0, dy: 0 })
  }, [])

  const dangDoi = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    const d = doiRef.current
    if (d === null) return
    setDoi({ dx: e.clientX - d.x0, dy: e.clientY - d.y0 })
  }, [])

  // Cancel and a capture lost without `pointerup` keep the corner: neither carries a position to trust.
  const nhaDoi = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if (doiRef.current === null) return
      huyDoi()
      const goc: GocNoi = e.clientX < window.innerWidth / 2 ? 'duoi-trai' : 'duoi-phai'
      if (goc !== gocNoi) datGoc(goc)
    },
    [datGoc, gocNoi, huyDoi],
  )

  const doiPhuDe = useCallback((khoa: keyof PhuDeNoi) => {
    setPhuDe((cu) => {
      const moi = { ...cu, [khoa]: !cu[khoa] }
      ghiPhuDeNoi(moi)
      return moi
    })
  }, [])

  const rongHienTai = rongKeo ?? rong
  const rongNoiHienTai = rongKeo ?? rongNoi
  const ngheTrongLuong = nghe && !noi
  const doanHienTai = doanI !== null ? (doan[doanI] ?? null) : null
  // The strip keeps its lines, empty between subtitles, for as long as the float shows: the float is
  // anchored to the bottom, so a strip that came and went or changed line count moved the video.
  // A history preview never gets a line index (see the bus effect), so its strip would stay empty.
  const coDaiPhuDe = noi && !laBanXem && doan.length > 0 && (phuDe.goc || phuDe.viet)
  const nhanDoiGoc = gocNoi === 'duoi-phai' ? t('editor.youtube.khung.doiTrai') : t('editor.youtube.khung.doiPhai')

  return (
    <div
      ref={choRef}
      className="youtube-cho"
      data-testid="youtube-cho"
      style={noi && caoRef.current > 0 ? { height: caoRef.current } : undefined}
    >
      <div
        ref={hopRef}
        className="youtube-hop"
        data-testid="youtube-hop"
        data-noi={noi ? 'true' : undefined}
        data-keo={rongKeo !== null || doi !== null ? 'true' : undefined}
        data-nghe={ngheTrongLuong ? 'true' : undefined}
        data-goc={noi ? gocNoi : undefined}
        data-doi={doi !== null ? 'true' : undefined}
        style={
          noi
            ? { width: rongNoiHienTai, transform: doi === null ? undefined : `translate(${doi.dx}px, ${doi.dy}px)` }
            : ngheTrongLuong
              ? { width: CO_NGHE }
              : rongHienTai !== null
                ? { width: rongHienTai }
                : undefined
        }
      >
        <div key={khungKey} className="youtube-khung" data-testid="youtube-iframe">
          {children}
        </div>
        {noi ? (
          <>
            <div
              className="youtube-tay-keo-noi"
              data-testid="youtube-tay-keo-noi"
              role="separator"
              aria-label={t('editor.youtube.khung.keoCoNoi')}
              onPointerDown={batDauKeoNoi}
              onPointerMove={dangKeo}
              onPointerUp={nhaKeo}
              onPointerCancel={huyKeo}
              onLostPointerCapture={matCapture}
            />
            <button
              type="button"
              className="youtube-noi-ghim"
              data-testid="youtube-noi-ghim"
              aria-label={t('editor.youtube.khung.veChoCu')}
              title={t('editor.youtube.khung.veChoCu')}
              onClick={() => {
                setGhim(true)
                setNoi(false)
              }}
            >
              ×
            </button>
          </>
        ) : null}
        {coDaiPhuDe ? (
          <div className="youtube-noi-phu-de" data-testid="youtube-noi-phu-de">
            {phuDe.goc ? <div className="youtube-noi-goc">{doanHienTai?.goc}</div> : null}
            {phuDe.viet ? <div className="youtube-noi-viet">{doanHienTai?.viet}</div> : null}
          </div>
        ) : null}
        {noi ? (
          <div
            className="youtube-noi-chan"
            data-testid="youtube-noi-chan"
            title={t('editor.youtube.khung.keoDoi')}
            onPointerDown={batDauDoi}
            onPointerMove={dangDoi}
            onPointerUp={nhaDoi}
            onPointerCancel={huyDoi}
            onLostPointerCapture={huyDoi}
          >
            <span className="youtube-noi-cam" aria-hidden="true">
              ⠿
            </span>
            <button
              type="button"
              className="youtube-noi-bat"
              data-testid="youtube-noi-doi-goc"
              aria-label={nhanDoiGoc}
              title={nhanDoiGoc}
              onClick={() => datGoc(gocNoi === 'duoi-phai' ? 'duoi-trai' : 'duoi-phai')}
            >
              {gocNoi === 'duoi-phai' ? '←' : '→'}
            </button>
            {doan.length > 0 ? (
              <>
                <button
                  type="button"
                  className="youtube-noi-bat"
                  data-testid="youtube-noi-bat-goc"
                  aria-pressed={phuDe.goc}
                  title={t('editor.youtube.khung.hienGoc')}
                  onClick={() => doiPhuDe('goc')}
                >
                  {t('editor.youtube.khung.nutGoc')}
                </button>
                <button
                  type="button"
                  className="youtube-noi-bat"
                  data-testid="youtube-noi-bat-viet"
                  aria-pressed={phuDe.viet}
                  title={t('editor.youtube.khung.hienViet')}
                  onClick={() => doiPhuDe('viet')}
                >
                  {t('editor.youtube.khung.nutViet')}
                </button>
              </>
            ) : null}
          </div>
        ) : null}
        {coTayKeo ? (
          <div
            className="youtube-tay-keo"
            data-testid="youtube-tay-keo"
            role="separator"
            aria-orientation="vertical"
            aria-label={t('editor.youtube.khung.keoRong')}
            onPointerDown={batDauKeoCot}
            onPointerMove={dangKeo}
            onPointerUp={nhaKeo}
            onPointerCancel={huyKeo}
            onLostPointerCapture={matCapture}
          />
        ) : null}
      </div>
    </div>
  )
}
