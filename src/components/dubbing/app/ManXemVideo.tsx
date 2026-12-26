import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { PageMeta } from '../../../collab/workspace'
import type { BanLongTieng, DieuKhienPlayer } from '../../../blocknote/blocks/youtube/Player'
import { giao, layPhatNen, onPhatNenDoi, traVe, type TrangThaiPlayer } from '../../../blocknote/blocks/youtube/phatNen'
import { docCheDo, onCheDoDoi } from '../../../blocknote/blocks/youtube/tuyChonNoi'
import '../../../blocknote/blocks/youtube/youtube.css'
import { LoiAi } from '../../../ai/goiAiStream'
import { guiTask } from '../../../ai/taskApi'
import LazyChunkBoundary from '../../LazyChunkBoundary'
import { BlockSkeleton } from '../../Skeleton'
import { dongGiong, tenGiong, type GiongChon, type NhomGiong } from '../giongDub'
import TheVideo from '../TheVideo'
import type { VideoDub } from '../useVideoDub'
import ChipGiong from './ChipGiong'
import DongPhuDe from './DongPhuDe'
import HanhDongVideo from './HanhDongVideo'
import type { KetQuaGuiVideo } from './taoVideoDub'
import { useDuLieuVideo } from './useDuLieuVideo'
import { t as dich } from '../../../i18n/dich'

const copyChuaDongBo = () => dich('khung.dub.chuaDongBo')

// Dynamic on purpose: the IFrame API and Web Audio are only needed once a video is on screen.
const Player = lazy(() => import('../../../blocknote/blocks/youtube/Player'))

export interface ManXemVideoProps {
  pageId: string
  trang: PageMeta | null
  daNapTrang: boolean
  giongLocal: readonly GiongChon[]
  nhomGiong: NhomGiong[]
  laAdmin: boolean
  /** Slug of the page's public link when one exists. */
  slugCongKhai: string | null
  videoKhac: readonly VideoDub[]
  /** Position `traVe()` returned when the tap that opened this screen took the video back from the bar. */
  batDauVe: number | null
  loiGui: KetQuaGuiVideo | null
  /** A creation or retry for this page is still waiting on the load, sync or ack. */
  dangGui: boolean
  onMoVideo(id: string): void
  onVeDanhSach(): void
  onXoa(id: string): void
  onDaChiaSe(slug: string): void
  onHetLuot(): void
  onThuLai(loai: 'phu_de' | 'long_tieng'): void
  /** Bookmark toggle of the page's video; absent when the page has no video. */
  daLuu?: boolean
  onDoiLuu?: () => void
  /** Pin state for the admin; shown only once the video has a dub to pin. `onDoi` gets the video id read from the page's YouTube block. */
  ghim?: { daGhim: boolean; dangGui: boolean; onDoi(videoId: string | null): void }
}

export default function ManXemVideo({
  pageId, trang, daNapTrang, giongLocal, nhomGiong, laAdmin, slugCongKhai, videoKhac, batDauVe, loiGui, dangGui,
  onMoVideo, onVeDanhSach, onXoa, onDaChiaSe, onHetLuot, onThuLai, daLuu, onDoiLuu, ghim,
}: ManXemVideoProps) {
  const du = useDuLieuVideo({ loai: 'trang', pageId }, { trang, daNapTrang, giongLocal })
  const dieuKhienRef = useRef<DieuKhienPlayer | null>(null)
  const [loiAm, setLoiAm] = useState<string | null>(null)
  const [coLongTieng, setCoLongTieng] = useState(false)
  const [dangGuiThem, setDangGuiThem] = useState(false)
  const [loiThem, setLoiThem] = useState<string | null>(null)

  // Last state the player reported. The unmount hand-off reads this and not `dieuKhienRef`: child and
  // parent cleanups run in an order that decides whether `Player` has already nulled the ref.
  const trangThaiRef = useRef<TrangThaiPlayer | null>(null)
  const baoTrangThai = useCallback((t: TrangThaiPlayer) => {
    trangThaiRef.current = t
    setCoLongTieng(t.coLongTieng)
  }, [])

  const { videoId, dubtrackPhat, dangSinh, dubtrackDangSinh, doan } = du
  const banDangSinh = useMemo<BanLongTieng | null>(
    () =>
      dubtrackDangSinh === null
        ? null
        : { ten: tenGiong(dubtrackDangSinh.giong, giongLocal), dubtrack: dubtrackDangSinh },
    [dubtrackDangSinh, giongLocal],
  )
  // The player resolves a tapped voice against this list. The generating voice maps to the partial even when
  // a finished page dub of that voice exists: loading the old one while the hook hands down the partial
  // would read as a different dub and switch the player off.
  const cacBanPlayer = useMemo(() => {
    if (banDangSinh === null) return du.cacBan
    const giong = banDangSinh.dubtrack.giong
    return du.cacBan.some((b) => b.dubtrack.giong === giong)
      ? du.cacBan.map((b) => (b.dubtrack.giong === giong ? banDangSinh : b))
      : [...du.cacBan, banDangSinh]
  }, [du.cacBan, banDangSinh])

  // `duLieu` only: its identity is stable across the bar's periodic state reports.
  const duLieuNen = useSyncExternalStore(onPhatNenDoi, () => layPhatNen()?.duLieu ?? null)
  const dangNen = duLieuNen !== null && videoId !== null && duLieuNen.pageId === pageId && duLieuNen.videoId === videoId
  // Position the card's own tap took back from the bar; wins over the one the shell passes in.
  const [batDauTraVe, setBatDauTraVe] = useState<number | null>(null)
  // Set by the "Phát nền" button: the shell's position is spent, so closing the bar with x remounts the
  // player plainly instead of seeking and autoplaying there.
  const [boBatDauVe, setBoBatDauVe] = useState(false)
  const batDauMs = batDauTraVe ?? (boBatDauVe ? null : batDauVe)
  // While the bar holds this video the last report is the bar's business: unmounting must not hand off again.
  if (dangNen) trangThaiRef.current = null

  const giaoNenRef = useRef<(() => void) | null>(null)
  // A video deleted from this screen must not move to the bar on the unmount that follows.
  const daXoaRef = useRef(false)
  // A dub still being generated never hands off (the bar plays complete dubs only).
  const giaoNen =
    videoId !== null && dubtrackPhat !== null && !dangSinh && !dangNen && !daXoaRef.current
      ? (batDauMs: number) =>
          giao({
            pageId,
            videoId,
            giong: dubtrackPhat.giong,
            nhanGiong: dongGiong(dubtrackPhat.giong, giongLocal),
            dubtrack: dubtrackPhat,
            doan: doan ?? [],
            batDauMs,
          })
      : null
  giaoNenRef.current =
    giaoNen === null
      ? null
      : () => {
          const t = trangThaiRef.current
          if (t !== null && t.dangChay && t.coLongTieng) giaoNen(t.thoiGianMs)
        }
  // Same rule as the block player's own "Phát nền" button: only while the dub is on.
  const phatNen =
    giaoNen !== null && coLongTieng
      ? () => {
          setBatDauTraVe(null)
          setBoBatDauVe(true)
          giaoNen(dieuKhienRef.current?.layThoiGianMs() ?? trangThaiRef.current?.thoiGianMs ?? 0)
        }
      : undefined
  // Same rule as the Player's own Listen mode: there its panel carries the subtitle.
  const nghe = useSyncExternalStore(onCheDoDoi, docCheDo, docCheDo) === 'nghe' && dubtrackPhat !== null
  useEffect(
    () => () => {
      giaoNenRef.current?.()
    },
    [],
  )

  // A fresh dub task was accepted: pick up its row without waiting for the next poll beat.
  const lamMoiTask = du.lamMoiTask
  // Keyed on the result object, not a boolean: a retry after a failed dub yields a new 'dang_chay' result.
  useEffect(() => {
    if (loiGui?.ket === 'dang_chay') lamMoiTask()
  }, [loiGui, lamMoiTask])

  const hetLuotRef = useRef(onHetLuot)
  hetLuotRef.current = onHetLuot
  const maLoiTask = du.trangThaiTask.loai === 'loi' ? du.trangThaiTask.ma : null
  useEffect(() => {
    if (maLoiTask === 'het_luot_ngay') hetLuotRef.current()
  }, [maLoiTask])

  const t = du.trangThaiTask
  const idMoiNhat = du.idTaskMoiNhat
  const idCacTask = du.idCacTask
  // What the newest task row was when each send outcome arrived. An outcome is newer than the rows the
  // screen shows only while no other row has appeared since; a new row then speaks for itself. Initial
  // `null` means an outcome present at mount is treated as older than any row that loads.
  const nhoGui = useRef<{ gui: KetQuaGuiVideo | null; idHang: string | null }>({ gui: loiGui, idHang: null })
  if (nhoGui.current.gui !== loiGui) nhoGui.current = { gui: loiGui, idHang: idMoiNhat }
  const khongCoHangMoi = idMoiNhat === nhoGui.current.idHang

  // A voice added from this screen: its row is not in the list until the next read, and the server does not
  // dedupe, so the controls stay locked in between.
  const [choThem, setChoThem] = useState<{ id: string; idHang: string | null } | null>(null)
  const idMoiNhatRef = useRef(idMoiNhat)
  idMoiNhatRef.current = idMoiNhat
  const themDangCho = choThem !== null && !idCacTask.includes(choThem.id) && idMoiNhat === choThem.idHang

  // The send was accepted (201) and its row has not shown up in the list yet.
  const guiDangCho: 'phu_de' | 'long_tieng' | null =
    loiGui !== null && (loiGui.ket === 'dang_chay' || loiGui.ket === 'may_chu_cu') &&
    !idCacTask.includes(loiGui.taskId) && khongCoHangMoi
      ? (loiGui.ket === 'dang_chay' ? loiGui.loai ?? 'phu_de' : 'phu_de')
      : null
  const dangCho = guiDangCho ?? (themDangCho ? 'long_tieng' : null)

  const metaHong = trang?.deletedAt !== undefined || (daNapTrang && trang === null)
  const coVideoMeta = trang?.videoId !== undefined && trang.deletedAt === undefined
  const loiGuiThatBai = loiGui?.ket === 'chua_dong_bo' || loiGui?.ket === 'loi'
  const dongTienDo =
    t.loai === 'phu_de'
      ? dich('khung.dub.dangTaoPhuDe')
      : t.loai === 'long_tieng'
        ? t.tienDo === null || t.tienDo.tong === 0
          ? dich('khung.dub.dangLongTieng')
          : dich('khung.dub.dangLongTiengPhanTram', { pct: Math.round((100 * t.tienDo.xong) / t.tienDo.tong) })
        : dangCho === 'phu_de'
          ? dich('khung.dub.dangTaoPhuDe')
          : dangCho === 'long_tieng'
            ? dich('khung.dub.dangLongTieng')
            : null
  const theoDoi = (
    dongTienDo === null ? null : (
      <p className="dub-tien-do" data-testid="dub-tien-do" role="status">
        {dongTienDo}
      </p>
    )
  )
  const hangDangSong = t.loai === 'phu_de' || t.loai === 'long_tieng'
  // One error block. The lost-read sentence goes first: the rows it hides cannot be trusted. A send outcome
  // is shown only while it is the newest thing (no live row, no later row); an accepted send never errors.
  // A daily-limit failure fails again the same day, so it gets no retry.
  const loiGuiHieuLuc =
    loiGui !== null && !hangDangSong && dangCho === null &&
    (khongCoHangMoi || (loiGui.ket === 'may_chu_cu' && idMoiNhat === loiGui.taskId))
  const loi: { thongBao: string; thuLai: 'phu_de' | 'long_tieng' | 'lam_moi' | null } | null =
    du.matKetNoiTask
      ? { thongBao: copyChuaDongBo(), thuLai: 'lam_moi' }
      : loiGuiHieuLuc && loiGui.ket === 'may_chu_cu'
        ? { thongBao: dich('khung.dub.mayChuCu'), thuLai: null }
        : loiGuiHieuLuc && loiGui.ket === 'chua_dong_bo'
          ? { thongBao: copyChuaDongBo(), thuLai: 'phu_de' }
          : loiGuiHieuLuc && loiGui.ket === 'loi'
            ? { thongBao: loiGui.thongBao, thuLai: loiGui.ma === 'het_luot_ngay' ? null : 'phu_de' }
            : t.loai === 'loi' && dangCho === null
              ? { thongBao: t.thongBao, thuLai: t.ma === 'het_luot_ngay' ? null : t.loaiTask }
              : null
  const blocLoi =
    loi === null ? null : (
      <div className="dub-loi" role="alert" data-testid="dub-loi">
        <span>{loi.thongBao}</span>
        {loi.thuLai !== null && (
          <button
            type="button"
            className="dub-nut"
            data-testid="dub-thu-lai"
            disabled={dangGui || dangGuiThem}
            onClick={() => (loi.thuLai === 'lam_moi' ? lamMoiTask() : onThuLai(loi.thuLai as 'phu_de' | 'long_tieng'))}
          >
            {dich('editor.youtube.thuLai')}
          </button>
        )}
      </div>
    )
  // Nothing started, nothing running, nothing failed: a creation cut short (tab closed before the POST) left
  // a page that no task will ever fill, so offer the start. The server does not dedupe, hence every guard.
  const choPhepTaoPhuDe =
    coVideoMeta && du.daDocTask && !du.matKetNoiTask && idMoiNhat === null && doan === null &&
    !dangGui && !dangGuiThem && dangCho === null && loi === null
  const nutTaoPhuDe = choPhepTaoPhuDe ? (
    <button type="button" className="dub-nut" data-testid="dub-tao-phu-de" onClick={() => onThuLai('phu_de')}>
      {dich('khung.dub.taoPhuDe')}
    </button>
  ) : null

  if (du.loi !== null) {
    // Reachable only for a page this tab started or can start: a trashed or missing page never gets here.
    // `rong_sau_dong_bo` is the only reason that proves the body is empty: after a timeout or a failed read
    // the page may already hold subtitles, and offering a paid start there would double them.
    if (!metaHong && coVideoMeta && du.loi === 'khong_mo_duoc' && du.lyDoLoi === 'rong_sau_dong_bo' && !loiGuiThatBai) {
      return (
        <section className="dub-xem" data-testid="dub-xem">
          <h1 className="dub-xem-tieu-de" data-testid="dub-xem-tieu-de">
            {du.tieuDe === '' ? dich('khung.trang.khongTen') : du.tieuDe}
          </h1>
          {theoDoi ??
            (dangGui ? (
              <p className="dub-tien-do" data-testid="dub-tien-do" role="status">
                {dich('khung.dub.dangTaoPhuDe')}
              </p>
            ) : (
              blocLoi === null && <p className="dub-xem-trong">{dich('khung.dub.chuaCoPhuDe')}</p>
            ))}
          {blocLoi}
          {nutTaoPhuDe}
          <div className="dub-xem-loi-hanh-dong">
            <button type="button" className="dub-nut" data-testid="dub-ve-danh-sach" onClick={onVeDanhSach}>
              {dich('khung.dub.veDanhSach')}
            </button>
          </div>
        </section>
      )
    }
    // This tab tried to start the page: an empty body is its own start failed or in progress, and the
    // error block below carries the retry that repairs it.
    if (metaHong || !(dangGui || loiGuiThatBai)) {
      return (
        <section className="dub-xem dub-xem-chi-loi" data-testid="dub-xem">
          <p className="dub-loi" role="alert" data-testid="dub-loi">
            {dich('khung.dub.khongMoDuoc')}
          </p>
          <div className="dub-xem-loi-hanh-dong">
            <button type="button" className="dub-nut" data-testid="dub-ve-danh-sach" onClick={onVeDanhSach}>
              {dich('khung.dub.veDanhSach')}
            </button>
            {du.loi === 'khong_co_video' && (
              <a className="dub-nut" href={`/?page=${pageId}`}>
                {dich('khung.dub.moTrongNotion')}
              </a>
            )}
          </div>
        </section>
      )
    }
  }

  const tienDoPlayer = t.loai === 'long_tieng' ? t.tienDo : null

  const chonGiong = (giong: string) => {
    // Inside the tap: the in-gesture handle starts the dub, the hook hands the new dubtrack down in this render.
    dieuKhienRef.current?.chonBan(giong)
    du.chonBan(giong)
  }

  const xoa = (id: string) => {
    daXoaRef.current = true
    giaoNenRef.current = null
    trangThaiRef.current = null
    dieuKhienRef.current?.tamDung()
    onXoa(id)
  }

  const lamTaskGiongMoi = async (giong: string) => {
    if (videoId === null || dangGuiThem) return
    setDangGuiThem(true)
    setLoiThem(null)
    try {
      const id = await guiTask({ loai: 'long_tieng', pageId, duLieu: { videoId, giong } })
      setChoThem({ id, idHang: idMoiNhatRef.current })
      lamMoiTask()
    } catch (e) {
      if (e instanceof LoiAi) {
        setLoiThem(e.thongBao)
        if (e.ma === 'het_luot_ngay') onHetLuot()
      } else {
        console.error('[dubbing]', e)
        setLoiThem(dich('khung.dub.khongGuiLongTieng'))
      }
    } finally {
      setDangGuiThem(false)
    }
  }

  return (
    <section className="dub-xem" data-testid="dub-xem">
      <div className="dub-xem-video" data-testid="dub-xem-video" data-nghe={nghe ? 'true' : undefined}>
        {dangNen && !du.dangTai ? (
          <div className="youtube-block">
            <div className="youtube-dang-nen" data-testid="youtube-dang-phat-nen">
              <span>{dich('editor.youtube.dangNen')}</span>
              <button
                type="button"
                data-testid="youtube-dua-ve-trang"
                onClick={() => setBatDauTraVe(traVe())}
              >
                {dich('editor.youtube.duaVe')}
              </button>
            </div>
          </div>
        ) : videoId !== null && !du.dangTai ? (
          <div className="youtube-block">
            <LazyChunkBoundary label={dich('editor.youtube.nhanTrinhPhat')} testid="dub-player-load-failed">
              <Suspense fallback={<BlockSkeleton testid="dub-player-loading" />}>
                <Player
                  videoId={videoId}
                  dubtrack={dubtrackPhat}
                  dangSinh={dangSinh}
                  tienDo={tienDoPlayer}
                  onLoiAm={setLoiAm}
                  doan={doan ?? undefined}
                  dieuKhienRef={dieuKhienRef}
                  cacBan={cacBanPlayer}
                  batDauMs={batDauMs ?? undefined}
                  tuPhat={batDauMs !== null}
                  onTrangThai={baoTrangThai}
                  anDieuKhien
                />
              </Suspense>
            </LazyChunkBoundary>
          </div>
        ) : (
          <div className="dub-xem-dang-tai" data-testid="dub-xem-dang-tai" aria-busy="true" />
        )}
      </div>
      {loiAm !== null && (
        <p className="dub-loi" role="alert" data-testid="dub-am-loi">
          {loiAm}
        </p>
      )}
      {doan !== null && !nghe && <DongPhuDe doan={doan} />}
      <h1 className="dub-xem-tieu-de" data-testid="dub-xem-tieu-de">
        {du.tieuDe === '' ? dich('khung.trang.khongTen') : du.tieuDe}
      </h1>
      {theoDoi}
      {blocLoi}
      {nutTaoPhuDe}
      <ChipGiong
        cacBan={du.cacBan}
        giongPhat={dubtrackPhat?.giong ?? null}
        coLongTieng={coLongTieng}
        banDangSinh={banDangSinh}
        onChon={chonGiong}
        onGoc={() => dieuKhienRef.current?.chonBan(null)}
        nhomGiong={nhomGiong}
        khoaThem={doan === null || dangGuiThem || dangCho !== null || hangDangSong}
        loiThem={loiThem}
        onThem={(g) => void lamTaskGiongMoi(g)}
      />
      <HanhDongVideo
        pageId={pageId}
        tieuDe={du.tieuDe}
        icon={trang?.icon}
        slug={slugCongKhai}
        dieuKhienRef={dieuKhienRef}
        onXoa={xoa}
        onDaChiaSe={onDaChiaSe}
        daLuu={daLuu}
        onDoiLuu={onDoiLuu}
        onPhatNen={phatNen}
        ghim={laAdmin && ghim !== undefined && (du.cacBan.length > 0 || ghim.daGhim)
          ? { ...ghim, onDoi: () => ghim.onDoi(videoId) }
          : undefined}
      />
      {videoKhac.length > 0 && (
        <section className="dub-video-khac" data-testid="dub-video-khac">
          <h2 className="dub-xem-muc">{dich('khung.dub.videoKhac')}</h2>
          <ul className="dub-luoi">
            {videoKhac.map((v) => (
              <TheVideo key={v.page.id} video={v} giongLocal={giongLocal} kieu="dong" onMo={onMoVideo} />
            ))}
          </ul>
        </section>
      )}
    </section>
  )
}
