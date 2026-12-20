import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { cauTaiThoiDiem, dungCauDuyet, nhayCanhBao } from './canhBaoLongTieng'
import { DanhSachCau, type LocCau } from './DanhSachCau'
import { dinhDangMs } from './duyetChung'
import { taoDongBo } from './dongBo'
import { taoFadeAmLuong } from './fadeAmLuong'
import { taoNguonAmThe, type NguonAmThe } from './nguonAmThe'
import { ThanhThoiGian } from './ThanhThoiGian'
import type { DoanPhuDe } from './timDuLieu'
import { taoDatTocDoVideo } from './tocDoYoutube'
import { docAmLuongGoc } from './tuyChonNoi'
import type { Dubtrack } from './youtubeModel'
import { napYtApi, type YtPlayer } from './ytIframeApi'
import { t } from '../../../i18n/dich'

export interface DuyetLongTiengProps {
  videoId: string
  dubtrack: Dubtrack
  doan: readonly DoanPhuDe[]
  canSua: readonly number[]
  batDauMs: number
  onBatTatCanSua(batDauMs: number): void
  onDong(viTriMs: number): void
}

/** Same watchdog as Player.tsx: a blocked iframe never fires an error, only no `onReady`. */
export const THOI_HAN_SAN_SANG_MS = 15_000
const NHIP_TICK_MS = 50
const TOC_DO = [0.5, 1, 1.5, 2] as const
const BUOC_TUA_MS = 1_000
const BUOC_TUA_SHIFT_MS = 5_000
const AM_LUONG_DAY = 100
/** getCurrentTime this close to a seek target (or to where playback has carried it since) means the seek has landed. */
const SAI_SO_TUA_MS = 250
/** Stop waiting for getCurrentTime to reflect a seek after this long (e.g. the seek was clamped). */
export const THOI_HAN_TUA_MS = 1_000
// YT.PlayerState fallbacks, as in Player.tsx.
const TT_DANG_CHAY = 1
const TT_DANG_DEM = 3

/** What Tab can land on inside the overlay; the inert video wrapper holds none. */
const CHON_TAB = 'button:not([disabled]), select:not([disabled]), input:not([disabled]), textarea:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'

const KIEU_KHONG_GO = new Set(['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color', 'file', 'image'])

/** Checkboxes and buttons keep the shortcuts: after a mouse click focus stays on them, and Space must still play/pause. */
function laOGoChu(el: Element): boolean {
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) return true
  if (el instanceof HTMLInputElement) return !KIEU_KHONG_GO.has(el.type)
  return el instanceof HTMLElement && el.isContentEditable
}

/**
 * Full-screen dub review: the video with the dub in sync at 0.5–2x, the
 * warnings timeline and the line list. Sync decisions stay in `taoDongBo`;
 * this file wires it to the iframe and to `taoNguonAmThe`.
 */
export default function DuyetLongTieng({ videoId, dubtrack, doan, canSua, batDauMs, onBatTatCanSua, onDong }: DuyetLongTiengProps) {
  const rootRef = useRef<HTMLDivElement | null>(null)
  const hostRef = useRef<HTMLDivElement | null>(null)
  const playerRef = useRef<YtPlayer | null>(null)
  const [sanSang, setSanSang] = useState(false)
  const sanSangRef = useRef(false)
  const [loiApi, setLoiApi] = useState(false)
  // A new host div per attempt: the YT API replaces the div with its iframe and destroy() does not give it back.
  const [luotDung, setLuotDung] = useState(0)
  const [tocDo, setTocDo] = useState(1)
  const tocDoRef = useRef(1)
  const [bat, setBat] = useState(true)
  const batRef = useRef(true)
  const [loiAm, setLoiAm] = useState(false)
  const [dangTaiAm, setDangTaiAm] = useState(true)
  /** The dub was switched off by an audio failure, not by the user: a later good source turns it back on. */
  const tatDoLoiRef = useRef(false)
  const [hienTaiMs, setHienTaiMs] = useState(batDauMs)
  const [dangChay, setDangChay] = useState(false)
  const [thoiLuongMs, setThoiLuongMs] = useState<number | null>(null)
  /** YouTube can answer 0 at onReady before the video metadata arrives: read again on the tick until it knows. */
  const coThoiLuongRef = useRef(false)
  const [loc, setLoc] = useState<LocCau>('tat_ca')

  /** Position used until the player is ready (and the seek target applied on ready). */
  const viTriChoRef = useRef(batDauMs)
  /**
   * Last seek target, reported instead of getCurrentTime until that reflects it: the widget
   * API serves getCurrentTime from a cache updated by postMessage, so right after seekTo it
   * can still return the old time and the engine would restart the clip ~1 s off.
   */
  const tuaChoRef = useRef<{ dich: number; luc: number } | null>(null)
  /** Intent, not state: BUFFERING after a seek must not flip what Space does next. */
  const muonPhatRef = useRef(false)
  const nguonRef = useRef<NguonAmThe | null>(null)
  const dongBoRef = useRef<ReturnType<typeof taoDongBo> | null>(null)
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const [fade] = useState(() => taoFadeAmLuong((v) => (sanSangRef.current ? playerRef.current?.setVolume(v) : undefined), AM_LUONG_DAY))
  // A review rate other than 1 is the viewer rate for the engine, which then applies no slowdown:
  // the same rule as the main player at a viewer rate other than 1.
  const [datTocDoVideo] = useState(() =>
    taoDatTocDoVideo({
      layPlayer: () => (sanSangRef.current ? playerRef.current : null),
      onTuChoi: (q) => dongBoRef.current?.tuChoiTocDo(q),
    }),
  )
  const dubtrackRef = useRef(dubtrack)
  dubtrackRef.current = dubtrack
  const onBatTatCanSuaRef = useRef(onBatTatCanSua)
  onBatTatCanSuaRef.current = onBatTatCanSua
  const onDongRef = useRef(onDong)
  onDongRef.current = onDong

  const cau = useMemo(() => dungCauDuyet(doan, dubtrack.segments), [doan, dubtrack])
  const cauRef = useRef(cau)
  cauRef.current = cau
  const canSuaSet = useMemo(() => new Set(canSua), [canSua])
  const tongMs = thoiLuongMs ?? doan.at(-1)?.ketThucMs ?? 0
  const tongMsRef = useRef(tongMs)
  tongMsRef.current = tongMs

  const layMs = useCallback(() => {
    const p = playerRef.current
    if (!sanSangRef.current || p === null) return viTriChoRef.current
    const thuc = Math.round(p.getCurrentTime() * 1000)
    const cho = tuaChoRef.current
    if (cho === null) return thuc
    const troi = performance.now() - cho.luc
    // At 2x the video covers 250 ms in 125 ms, so a fixed window around `dich` could miss the landing.
    const xaNhat = cho.dich + troi * tocDoRef.current + SAI_SO_TUA_MS
    if ((thuc > cho.dich - SAI_SO_TUA_MS && thuc < xaNhat) || troi >= THOI_HAN_TUA_MS) {
      tuaChoRef.current = null
      return thuc
    }
    return cho.dich
  }, [])

  const nghiTick = useCallback(() => {
    if (tickRef.current === null) return
    clearInterval(tickRef.current)
    tickRef.current = null
  }, [])

  const docThoiLuong = useCallback(() => {
    const p = playerRef.current
    if (coThoiLuongRef.current || !sanSangRef.current || p === null) return
    const giay = p.getDuration()
    if (giay > 0) {
      coThoiLuongRef.current = true
      setThoiLuongMs(giay * 1000)
    }
  }, [])

  const chayTick = useCallback(() => {
    if (tickRef.current !== null) return
    tickRef.current = setInterval(() => {
      dongBoRef.current?.tick()
      setHienTaiMs(layMs())
      docThoiLuong()
    }, NHIP_TICK_MS)
  }, [layMs, docThoiLuong])

  const taoEngine = useCallback(() => {
    const nguon = nguonRef.current
    if (!batRef.current || nguon === null || dongBoRef.current !== null) return
    dongBoRef.current = taoDongBo({
      segments: dubtrackRef.current.segments,
      layThoiGianMs: layMs,
      layDongHoMs: () => performance.now(),
      layTocDo: () => tocDoRef.current,
      datTocDoVideo,
      nguon,
      // Read at every duck: the level is the main player's "Tiếng gốc" setting, stored per device.
      duck: (b) => fade.toi(b ? docAmLuongGoc() : AM_LUONG_DAY),
      // The subtitle and the list derive the heard line from the playhead
      // (`cauTaiThoiDiem`), so paused and dub-off states show the same line `M` marks.
      onDoan: () => {},
    })
  }, [layMs, datTocDoVideo, fade])

  const tatEngine = useCallback(() => {
    dongBoRef.current?.dung()
    dongBoRef.current = null
    if (sanSangRef.current) fade.dat(AM_LUONG_DAY)
    else fade.huy()
  }, [fade])

  // Keyed on content, not identity: the block rebuilds the dubtrack object on every editor change.
  const khoaDubtrack = `${dubtrack.taoLuc}|${dubtrack.files.map((f) => f.id).join(',')}`

  // Declared before the player effect so its cleanup still meets a live player on unmount.
  useEffect(() => {
    let conHieuLuc = true
    setLoiAm(false)
    setDangTaiAm(true)
    const tocDoLuc = tocDoRef.current
    const hong = (loi: unknown) => {
      if (!conHieuLuc) return
      setDangTaiAm(false)
      console.error('[duyet] dub audio failed', loi)
      if (batRef.current) tatDoLoiRef.current = true
      batRef.current = false
      setBat(false)
      tatEngine()
      setLoiAm(true)
    }
    taoNguonAmThe(dubtrackRef.current.files, tocDoLuc, { onLoiPhat: hong }).then(
      (n) => {
        // No cancellation in taoNguonAmThe: a late source must still release its audio and blob URLs.
        if (!conHieuLuc) {
          n.huy()
          return
        }
        setDangTaiAm(false)
        if (tocDoRef.current !== tocDoLuc) n.datTocDo(tocDoRef.current)
        nguonRef.current = n
        if (tatDoLoiRef.current) {
          tatDoLoiRef.current = false
          batRef.current = true
          setBat(true)
        }
        taoEngine()
      },
      hong,
    )
    return () => {
      conHieuLuc = false
      tatEngine()
      nguonRef.current?.huy()
      nguonRef.current = null
    }
  }, [khoaDubtrack, taoEngine, tatEngine])

  useEffect(() => {
    let daHuy = false
    let dongHo: ReturnType<typeof setTimeout> | null = null
    setLoiApi(false)
    setSanSang(false)
    sanSangRef.current = false
    coThoiLuongRef.current = false
    tuaChoRef.current = null
    // A new player starts at YouTube's default volume.
    fade.dat(AM_LUONG_DAY)
    napYtApi().then(
      (YT) => {
        if (daHuy || hostRef.current === null) return
        const ttDangChay = YT.PlayerState?.PLAYING ?? TT_DANG_CHAY
        const ttDangDem = YT.PlayerState?.BUFFERING ?? TT_DANG_DEM
        // Armed before construction: onReady may fire inside the constructor.
        dongHo = setTimeout(() => {
          if (!daHuy) setLoiApi(true)
        }, THOI_HAN_SAN_SANG_MS)
        try {
          playerRef.current = new YT.Player(hostRef.current, {
            videoId,
            host: 'https://www.youtube-nocookie.com',
            playerVars: { rel: 0, controls: 0, disablekb: 1, playsinline: 1 },
            events: {
              onReady: () => {
                if (daHuy) return
                if (dongHo !== null) clearTimeout(dongHo)
                // A slow iframe can be ready after the watchdog already showed the error.
                setLoiApi(false)
                sanSangRef.current = true
                setSanSang(true)
              },
              // Removed, private or not embeddable: onReady already fired, so the watchdog cannot catch it.
              onError: (e) => {
                if (daHuy) return
                console.error('[duyet] YouTube player error', e.data)
                setLoiApi(true)
              },
              onStateChange: (e) => {
                if (daHuy) return
                if (e.data === ttDangChay) {
                  muonPhatRef.current = true
                  setDangChay(true)
                  chayTick()
                  return
                }
                // The clip runs on wall-clock time; left alone it would keep talking over a still video.
                nghiTick()
                dongBoRef.current?.dung()
                setHienTaiMs(layMs())
                if (e.data !== ttDangDem) {
                  muonPhatRef.current = false
                  setDangChay(false)
                }
              },
            },
          })
        } catch (loi) {
          clearTimeout(dongHo)
          console.error('[duyet] YouTube player failed to start', loi)
          setLoiApi(true)
        }
      },
      (loi) => {
        if (daHuy) return
        console.error('[duyet] YouTube API failed to load', loi)
        setLoiApi(true)
      },
    )
    return () => {
      daHuy = true
      if (dongHo !== null) clearTimeout(dongHo)
      nghiTick()
      fade.huy()
      sanSangRef.current = false
      playerRef.current?.destroy()
      playerRef.current = null
    }
  }, [videoId, luotDung, chayTick, nghiTick, layMs, fade])

  // Runs after render, when playerRef is assigned (onReady can fire before the constructor returns).
  useEffect(() => {
    const p = playerRef.current
    if (!sanSang || p === null) return
    p.setPlaybackRate(tocDoRef.current)
    p.seekTo(viTriChoRef.current / 1000, true)
    muonPhatRef.current = true
    p.playVideo()
    docThoiLuong()
  }, [sanSang, docThoiLuong])

  useEffect(() => {
    const root = rootRef.current
    root?.focus()
    // Tab can walk out of a portal into the editor behind; keys typed there would edit the page.
    const giuFocus = (e: FocusEvent) => {
      if (root !== null && e.target instanceof Node && !root.contains(e.target)) root.focus()
    }
    document.addEventListener('focusin', giuFocus)
    return () => document.removeEventListener('focusin', giuFocus)
  }, [])

  const tua = useCallback((ms: number) => {
    const tong = tongMsRef.current
    const dich = Math.max(0, tong > 0 ? Math.min(tong, ms) : ms)
    const p = playerRef.current
    if (sanSangRef.current && p !== null) {
      p.seekTo(dich / 1000, true)
      tuaChoRef.current = { dich, luc: performance.now() }
      // dongBo only sees jumps above its 1.5 s threshold as seeks, and YouTube does not always
      // emit BUFFERING on seekTo; a ±1 s seek would leave the clip playing from its old offset.
      dongBoRef.current?.dung()
      if (tickRef.current !== null) dongBoRef.current?.tick()
    } else viTriChoRef.current = dich
    setHienTaiMs(dich)
  }, [])

  const choiTamDung = useCallback(() => {
    const p = playerRef.current
    if (!sanSangRef.current || p === null) return
    if (muonPhatRef.current) {
      muonPhatRef.current = false
      p.pauseVideo()
    } else {
      muonPhatRef.current = true
      p.playVideo()
    }
  }, [])

  const doiTocDo = useCallback((r: number) => {
    tocDoRef.current = r
    setTocDo(r)
    if (sanSangRef.current) playerRef.current?.setPlaybackRate(r)
    nguonRef.current?.datTocDo(r)
    // Our slowdown is gone under the new rate; at 1 the engine asks for it again on the next tick.
    dongBoRef.current?.doiTocDoNguoiXem()
  }, [])

  const doiLongTieng = useCallback(() => {
    const moi = !batRef.current
    batRef.current = moi
    setBat(moi)
    if (moi) taoEngine()
    else tatEngine()
  }, [taoEngine, tatEngine])

  const batTatCanSua = useCallback((ms: number) => onBatTatCanSuaRef.current(ms), [])

  const dong = useCallback(() => {
    const ms = layMs()
    nghiTick()
    dongBoRef.current?.dung()
    if (sanSangRef.current) playerRef.current?.pauseVideo()
    onDongRef.current(ms)
  }, [layMs, nghiTick])

  /** `giuFocus` reacts to focusin only, and Tab past the last control moves focus to the body, which fires none. */
  const giuTab = (e: KeyboardEvent): void => {
    const root = rootRef.current
    if (root === null) return
    const ds = [...root.querySelectorAll<HTMLElement>(CHON_TAB)].filter((el) => el.closest('[inert]') === null)
    const dangO = document.activeElement
    const ngoai = dangO === root || !(dangO instanceof Node) || !root.contains(dangO)
    const dau = ds[0]
    const cuoi = ds.at(-1)
    if (dau === undefined || cuoi === undefined) {
      e.preventDefault()
      root.focus()
      return
    }
    const quaMep = e.shiftKey ? ngoai || dangO === dau : dangO === cuoi || (ngoai && dangO !== root)
    if (!quaMep) return
    e.preventDefault()
    ;(e.shiftKey ? cuoi : dau).focus()
  }

  const xuLyPhim = (e: KeyboardEvent): void => {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    if (e.key === 'Tab') {
      giuTab(e)
      return
    }
    const t = e.target
    if (t instanceof Element && rootRef.current?.contains(t) === true && laOGoChu(t)) return
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key
    const buoc = e.shiftKey ? BUOC_TUA_SHIFT_MS : BUOC_TUA_MS
    let lam: (() => void) | null = null
    if (k === '1' || k === '2' || k === '3' || k === '4') {
      const r = TOC_DO[Number(k) - 1]
      lam = () => doiTocDo(r)
    } else if (k === ' ') lam = choiTamDung
    else if (k === 'ArrowRight') lam = () => tua(layMs() + buoc)
    else if (k === 'ArrowLeft') lam = () => tua(layMs() - buoc)
    else if (k === ']' || k === '[') {
      lam = () => {
        const dich = nhayCanhBao(cauRef.current, layMs(), k === ']' ? 1 : -1)
        if (dich !== null) tua(dich)
      }
    } else if (k === 'm') {
      lam = () => {
        const i = cauTaiThoiDiem(cauRef.current, layMs()).viet
        if (i !== null) batTatCanSua(cauRef.current[i].batDauMs)
      }
    } else if (k === 'd') lam = loiAm ? () => {} : doiLongTieng
    else if (k === 'Escape') lam = dong
    if (lam === null) return
    e.preventDefault()
    e.stopPropagation()
    // A held key repeats keydown: toggles would flicker, seeks should keep going.
    if (e.repeat && (k === ' ' || k === 'm' || k === 'd')) return
    lam()
  }
  const xuLyPhimRef = useRef(xuLyPhim)
  xuLyPhimRef.current = xuLyPhim

  useEffect(() => {
    // Capture on window runs before any listener on the path, so the editor underneath never sees a handled key.
    const nghe = (e: KeyboardEvent) => xuLyPhimRef.current(e)
    window.addEventListener('keydown', nghe, true)
    return () => window.removeEventListener('keydown', nghe, true)
  }, [])

  const dangDoc = cauTaiThoiDiem(cau, hienTaiMs)
  const gocHienTai = dangDoc.goc === null ? '' : cau[dangDoc.goc].goc
  const vietHienTai = dangDoc.viet === null ? '' : cau[dangDoc.viet].viet

  return (
    <div
      ref={rootRef}
      className="duyet"
      role="dialog"
      aria-modal="true"
      aria-label={t('editor.youtube.duyet.tieuDe')}
      data-testid="duyet"
      tabIndex={-1}
    >
      <div className="duyet-video" key={`${videoId}|${luotDung}`}>
        {/* Inert so Tab never enters the iframe, where keydown stops reaching window and every
            shortcut goes dead. On a wrapper because the YT API replaces the host div itself.
            Spread: @types/react 18 does not know `inert`. */}
        <div {...{ inert: '' }}>
          <div ref={hostRef} className="duyet-video-host" />
        </div>
        {/* Takes the clicks so the iframe never gets focus from a click either. */}
        <div className="duyet-lop-bam" data-testid="duyet-lop-bam" aria-hidden="true" onClick={choiTamDung} />
      </div>

      {loiApi ? (
        <div className="duyet-loi" role="alert">
          {t('editor.youtube.loiApi')}{' '}
          <button type="button" className="duyet-nut" onClick={() => setLuotDung((n) => n + 1)}>
            {t('editor.youtube.thuLai')}
          </button>
        </div>
      ) : null}
      {loiAm ? (
        <div className="duyet-loi" role="alert">
          {t('editor.youtube.duyet.loiAm')}
        </div>
      ) : null}
      {dangTaiAm ? (
        <div className="duyet-tai" role="status">
          {t('editor.youtube.duyet.dangTai')}
        </div>
      ) : null}

      <div className="duyet-phu-de">
        <div className="duyet-phu-de-goc" data-testid="duyet-phu-de-goc">{gocHienTai}</div>
        <div className="duyet-phu-de-viet" data-testid="duyet-phu-de-viet">{vietHienTai}</div>
      </div>

      <div className="duyet-dieu-khien">
        <button type="button" className="duyet-nut" disabled={!sanSang} onClick={choiTamDung}>
          {dangChay ? t('editor.youtube.tamDung') : t('editor.youtube.phat')}
        </button>
        <div className="duyet-toc-do" role="group" aria-label={t('editor.youtube.duyet.tocDo')}>
          {TOC_DO.map((r) => (
            <button key={r} type="button" className="duyet-nut" aria-pressed={tocDo === r} onClick={() => doiTocDo(r)}>
              {`${r}×`}
            </button>
          ))}
        </div>
        <button type="button" role="switch" className="duyet-cong-tac" aria-checked={bat} disabled={loiAm} onClick={doiLongTieng}>
          {t('editor.youtube.longTieng')}
        </button>
        <span className="duyet-gio" data-testid="duyet-gio">{`${dinhDangMs(hienTaiMs)} / ${dinhDangMs(tongMs)}`}</span>
        <button type="button" className="duyet-nut duyet-dong" aria-label={t('editor.chung.dong')} onClick={dong}>
          ×
        </button>
      </div>

      <ThanhThoiGian cau={cau} canSua={canSuaSet} tongMs={tongMs} hienTaiMs={hienTaiMs} onTua={tua} />
      <DanhSachCau cau={cau} canSua={canSuaSet} dangDoc={dangDoc.viet} loc={loc} onLoc={setLoc} onTua={tua} onBatTatCanSua={batTatCanSua} />
    </div>
  )
}
