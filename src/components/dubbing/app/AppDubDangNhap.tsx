import { useEffect, useMemo, useRef, useState } from 'react'
import type * as Y from 'yjs'
import type { PartialBlock } from '../../../blocknote/schema'
import { LoiAi } from '../../../ai/goiAiStream'
import { guiTask, guiTaskPhuDeChuoi, thongDiepLoiTask } from '../../../ai/taskApi'
import { useDongBoLinkCongKhai } from '../../../appShell/useDongBoLinkCongKhai'
import { useLinkCongKhai } from '../../../appShell/useLinkCongKhai'
import { layPhatNen, traVe } from '../../../blocknote/blocks/youtube/phatNen'
import { useCheDoDub } from '../../../appShell/useCheDoDub'
import { useBaoQuaTran } from '../../../appShell/useBaoQuaTran'
import { choGhiLenMayChu, openDoc, waitProviderSynced } from '../../../collab/docManager'
import { restorePageTree, softDeletePageTree, type PageMeta } from '../../../collab/workspace'
import { useWorkspace, useWorkspacePages } from '../../../collab/hooks'
import { useNguoiDung } from '../../../sync/nguoiDungStore'
import { useAppDispatch } from '../../../store/AppStoreProvider'
import { getDescendantIds, livePages } from '../../../utils/pageTree'
import { createId } from '../../../utils/id'
import PhatNen from '../../phatNen/PhatNen'
import { layHieuUngApp } from '../../../plugins/dangKy'
import { BootSkeleton } from '../../Skeleton'
import ToastHost from '../../ToastHost'
import { useDienThoai } from '../../useDienThoai'
import ThanhDub from '../ThanhDub'
import ThemVideo from '../ThemVideo'
import VideoCuaToi from '../VideoCuaToi'
import { useVideoDub } from '../useVideoDub'
import { t } from '../../../i18n/dich'
import DanhSachBookmark from './DanhSachBookmark'
import { boGhimDemo, ghimDemo, layGhimCuaToi } from './demoApi'
import ManXemDemo from './ManXemDemo'
import ManXemVideo, { type ManXemVideoProps } from './ManXemVideo'
import ManXemYt from './ManXemYt'
import { trangDaCoPhuDe } from './useDuLieuVideo'
import { urlManDub, type ManDub } from './manDub'
import { choTai, ghiKhoiYoutubeNeuRong, HAN_GHI_MAY_CHU_MS, taoVideoDub, type KetQuaGuiVideo } from './taoVideoDub'
import ThanhTabDub from './ThanhTabDub'
import { useLoiBookmark } from './useLoiBookmark'
import { datTenTuOembed, trangSongCuaVideo, useBookmarkHanhDong, type TaoVideo } from './useBookmarkHanhDong'

interface AppDubDangNhapProps {
  man: ManDub
  dieuHuong(m: ManDub, tuyChon?: { thay?: boolean }): void
  quayLai(): void
}

// Dynamic on purpose: `collab/conversion` pulls @blocknote/core and must stay out of the eager closure of this chunk too.
async function ghiThan(fragment: Y.XmlFragment, blocks: PartialBlock[]): Promise<void> {
  const { blocksIntoFragment } = await import('../../../collab/conversion')
  blocksIntoFragment(blocks as Parameters<typeof blocksIntoFragment>[0], fragment)
}

const bayGio = () => new Date().toISOString()

/** The video screen lists the user's other videos, so it needs the same audio-backed list as the home. */
function ManXemVideoCoDanhSach({
  pages, dangChay, ...props
}: Omit<ManXemVideoProps, 'videoKhac'> & { pages: readonly PageMeta[]; dangChay: ReadonlySet<string> }) {
  const { videos } = useVideoDub(pages, dangChay)
  const videoKhac = useMemo(() => videos.filter((v) => v.page.id !== props.pageId), [videos, props.pageId])
  return <ManXemVideo {...props} videoKhac={videoKhac} />
}

/** Signed-in shell of `/dubbing`: workspace, video list, creation. Lazy chunk; the guest never loads it. */
export default function AppDubDangNhap({ man, dieuHuong, quayLai }: AppDubDangNhapProps) {
  const dispatch = useAppDispatch()
  const nguoiDung = useNguoiDung()
  const dienThoai = useDienThoai()
  const workspace = useWorkspace()
  const allPages = useWorkspacePages(workspace?.doc ?? null)
  const pages = useMemo(() => livePages(allPages), [allPages])
  const {
    nhomGiong, giongLocal, giongChon, setGiongChon, url, setUrl, linkHong, loiThemVideo, setHetLuotNgayDub, guiVideo,
    luuVideo,
  } = useCheDoDub(nguoiDung)

  // An empty page list means "not loaded yet" until IndexedDB has answered.
  const [daNap, setDaNap] = useState(false)
  useEffect(() => {
    setDaNap(false)
    if (workspace === null) return
    let huy = false
    void workspace.whenLoaded.then(() => {
      if (!huy) setDaNap(true)
    })
    return () => {
      huy = true
    }
  }, [workspace])

  const [idDangChay, setIdDangChay] = useState<ReadonlySet<string>>(new Set())
  // Hand-off outcome per page, kept so the video screen can explain a stalled start.
  const [ketQuaGui, setKetQuaGui] = useState<ReadonlyMap<string, KetQuaGuiVideo>>(new Map())
  // Pages whose creation or retry is awaiting load / sync / ack. The ref is the synchronous re-entry guard
  // (two taps can land before a render); the state feeds the screen.
  const [idDangGui, setIdDangGui] = useState<ReadonlySet<string>>(new Set())
  const dangGuiRef = useRef(new Set<string>())
  const batDau = (pageId: string): boolean => {
    if (dangGuiRef.current.has(pageId)) return false
    dangGuiRef.current.add(pageId)
    setIdDangGui(new Set(dangGuiRef.current))
    return true
  }
  const ketThuc = (pageId: string) => {
    dangGuiRef.current.delete(pageId)
    setIdDangGui(new Set(dangGuiRef.current))
  }
  const [batDauVe, setBatDauVe] = useState<{ pageId: string; ms: number } | null>(null)
  const [loiTao, setLoiTao] = useState<string | null>(null)

  const baoLoi = (message: string) =>
    dispatch({ type: 'toastAdd', toast: { id: createId(), message, durationMs: 7000, tone: 'error' } })
  useBaoQuaTran(baoLoi)

  const { publicSlugs, setPublicSlugs, khongBietLink, xoaTrangThaiLink } = useLinkCongKhai(pages)
  const { thuHoiLinkCuaNhanh } = useDongBoLinkCongKhai({
    publicSlugs, setPublicSlugs, khongBietLink, xoaTrangThaiLink, dispatch, baoLoi,
  })

  // The add screen is a phone screen; on a desktop the header pill already adds videos.
  const manHieuLuc: ManDub = man.man === 'them' && !dienThoai ? { man: 'nha' } : man
  useEffect(() => {
    if (man.man === 'them' && !dienThoai) dieuHuong({ man: 'nha' }, { thay: true })
  }, [man.man, dienThoai, dieuHuong])

  function doiUrl(v: string) {
    setLoiTao(null)
    setUrl(v)
  }

  const tao: TaoVideo = (link, videoId, giong, tuyChon) => {
    if (workspace === null) return null
    // One page per video: a live page opens instead of a second one. `xong` is already settled, so callers
    // treat it as a creation that finished and clear their input.
    const coSan = trangSongCuaVideo(workspace.doc, videoId)
    if (coSan !== undefined) {
      if (tuyChon?.thay) dieuHuong({ man: 'video', pageId: coSan.id }, { thay: true })
      else moVideo(coSan.id)
      return { pageId: coSan.id, xong: Promise.resolve() }
    }
    // Warm the module the body write needs so it is not still loading when the screen first reads the page.
    void import('../../../collab/conversion')
    const tieuDe = tuyChon?.tieuDe?.trim() || undefined
    const r = taoVideoDub(
      {
        workspace, pages, nguoiDung, moDoc: openDoc, choGhiLenMayChu, ghiThan,
        guiPhuDe: guiTaskPhuDeChuoi, taoId: createId, bayGio,
      },
      { url: link, videoId, giong, ...(tieuDe ? { tieuDe } : {}) },
    )
    if (!r.ok) {
      setLoiTao(r.thongBao)
      return null
    }
    setLoiTao(null)
    setIdDangChay((s) => new Set(s).add(r.pageId))
    batDau(r.pageId)
    dieuHuong({ man: 'video', pageId: r.pageId }, { thay: tuyChon?.thay })
    if (!tieuDe) void datTenTuOembed(workspace.doc, r.pageId, videoId).catch((e) => console.warn('[dubbing] page title failed', e))
    const xong = r.xong.then((kq) => {
      ketThuc(r.pageId)
      setKetQuaGui((m) => new Map(m).set(r.pageId, kq))
      // No dub follows a failed, unsynced or subtitles-only hand-off; a stale "đang chạy" chip would be a lie.
      if (kq.ket !== 'dang_chay') {
        setIdDangChay((s) => {
          const tiep = new Set(s)
          tiep.delete(r.pageId)
          return tiep
        })
      }
      if (kq.ket === 'loi' && kq.ma === 'het_luot_ngay') setHetLuotNgayDub(true)
    })
    return { pageId: r.pageId, xong }
  }
  const moNeuCo = (videoId: string) => {
    if (workspace === null) return false
    const coSan = trangSongCuaVideo(workspace.doc, videoId)
    if (coSan === undefined) return false
    moVideo(coSan.id)
    return true
  }
  const gui = () => guiVideo((link, videoId, giong) => tao(link, videoId, giong) !== null, moNeuCo)

  // Soft delete only touches workspace meta; the page doc is never opened for writing from here.
  function xoaVideo(pageId: string) {
    if (workspace === null) return
    const meta = pages.find((p) => p.id === pageId)
    if (meta === undefined) return
    thuHoiLinkCuaNhanh([pageId, ...getDescendantIds(pages, pageId)], 'khoi-phuc-duoc')
    const ids = softDeletePageTree(workspace.doc, pageId, bayGio())
    dispatch({ type: 'pageDeleted', pageId, title: meta.title, deletedCount: ids.length, toastId: createId() })
    // Replace: Back must not land on a video that is now in the trash.
    dieuHuong({ man: 'nha' }, { thay: true })
  }

  async function guiLai(pageId: string, loai: 'phu_de' | 'long_tieng') {
    // The server does not dedupe: a second POST while the first is pending doubles quota and tables.
    if (!batDau(pageId)) return
    try {
      await guiLaiMotLan(pageId, loai)
    } finally {
      ketThuc(pageId)
    }
  }

  async function guiLaiMotLan(pageId: string, loai: 'phu_de' | 'long_tieng') {
    const videoId = pages.find((p) => p.id === pageId)?.videoId
    // null: nothing was sent and nothing failed, so there is no outcome to record.
    let ket: KetQuaGuiVideo | null
    if (videoId === undefined || giongChon === null) {
      ket = { ket: 'loi', ma: null, thongBao: t('khung.dub.khongGuiLai') }
    } else {
      try {
        if (loai === 'phu_de') {
          // Same gate as the first send: the POST 404s on a page or workspace the server has not seen.
          const trang = openDoc(`page:${pageId}`)
          try {
            const url = `https://www.youtube.com/watch?v=${videoId}`
            const hanChot = Date.now() + HAN_GHI_MAY_CHU_MS
            const daTai = workspace !== null && (await choTai(trang.whenLoaded, HAN_GHI_MAY_CHU_MS))
            // A first attempt that timed out at the load left a page with meta and no body. An empty local
            // fragment proves nothing until the provider synced: another device may have written it.
            const daDongBo = daTai && (await waitProviderSynced(trang, Math.max(0, hanChot - Date.now())))
            // Synced and already holding subtitles: the first start landed after all. A second POST would
            // double the quota and the tables, and the screen's own read shows the page once it re-reads.
            if (daDongBo && (await trangDaCoPhuDe(trang.doc))) {
              ket = null
            } else {
              if (daDongBo) await ghiKhoiYoutubeNeuRong(ghiThan, trang, { url, videoId })
              if (!daDongBo || !(await choGhiLenMayChu([workspace, trang], Math.max(0, hanChot - Date.now())))) {
                ket = { ket: 'chua_dong_bo' }
              } else {
                const t = await guiTaskPhuDeChuoi(pageId, url, videoId, giongChon)
                ket = { ket: t.longTiengSau ? 'dang_chay' : 'may_chu_cu', taskId: t.id }
              }
            }
          } finally {
            trang.release()
          }
        } else {
          ket = { ket: 'dang_chay', taskId: await guiTask({ loai, pageId, duLieu: { videoId, giong: giongChon } }), loai }
        }
      } catch (e) {
        if (e instanceof LoiAi) {
          ket = { ket: 'loi', ma: e.ma, thongBao: e.ma !== null ? thongDiepLoiTask(e.ma) : e.thongBao }
        } else {
          console.error('[dubbing]', e)
          ket = { ket: 'loi', ma: null, thongBao: t('khung.dub.khongGuiLai') }
        }
      }
    }
    setKetQuaGui((m) => {
      const tiep = new Map(m)
      if (ket === null) tiep.delete(pageId)
      else tiep.set(pageId, ket)
      return tiep
    })
    setIdDangChay((s) => {
      const tiep = new Set(s)
      if (ket?.ket === 'dang_chay') tiep.add(pageId)
      else tiep.delete(pageId)
      return tiep
    })
    if (ket?.ket === 'loi' && ket.ma === 'het_luot_ngay') setHetLuotNgayDub(true)
  }

  // pageId -> demo id of the admin's own pins. Non-admins never reach the admin-only /ghim routes.
  const laAdmin = nguoiDung?.role === 'admin'
  const [ghim, setGhim] = useState<ReadonlyMap<string, string>>(new Map())
  const [idDangGhim, setIdDangGhim] = useState<ReadonlySet<string>>(new Set())
  const [loiGhim, setLoiGhim] = useState<string | null>(null)
  const dangGhimRef = useRef(new Set<string>())
  useEffect(() => {
    if (!laAdmin) return
    let huy = false
    void layGhimCuaToi().then((m) => {
      if (!huy) setGhim(m)
    })
    return () => {
      huy = true
    }
  }, [laAdmin])

  async function doiGhim(pageId: string, videoIdTrang: string | null) {
    // Two taps can land before a render; the ref is what stops a second POST.
    if (dangGhimRef.current.has(pageId)) return
    dangGhimRef.current.add(pageId)
    setIdDangGhim(new Set(dangGhimRef.current))
    setLoiGhim(null)
    const demoId = ghim.get(pageId)
    try {
      if (demoId !== undefined) {
        await boGhimDemo(demoId)
        setGhim((m) => {
          const tiep = new Map(m)
          tiep.delete(pageId)
          return tiep
        })
      } else {
        // The page's YouTube block is what the server checks the dubs against; meta `videoId` exists only on
        // pages made by "Thêm video" after that field was added.
        const videoId = videoIdTrang ?? pages.find((p) => p.id === pageId)?.videoId
        if (videoId === undefined) throw new Error('khong co videoId')
        const id = await ghimDemo(pageId, videoId)
        setGhim((m) => new Map(m).set(pageId, id))
      }
    } catch (e) {
      console.error('[dubbing]', e)
      setLoiGhim(
        demoId !== undefined
          ? t('khung.dub.khongBoGhim')
          : e instanceof LoiAi && e.ma === 'khong_co_long_tieng'
            ? t('khung.dub.chuaCoBanGhim')
            : t('khung.dub.khongGhim'),
      )
    } finally {
      dangGhimRef.current.delete(pageId)
      setIdDangGhim(new Set(dangGhimRef.current))
    }
  }
  const demoIds = useMemo(() => new Set(ghim.keys()), [ghim])

  const veNha = () => {
    if (manHieuLuc.man !== 'nha') dieuHuong({ man: 'nha' })
  }
  const trangDangMo = manHieuLuc.man === 'video' ? manHieuLuc.pageId : null
  // A pin error belongs to the screen it was raised on.
  useEffect(() => {
    setLoiGhim(null)
  }, [manHieuLuc.man, trangDangMo])
  // A resume position belongs to the open that took it. It survives only until the screen changes by any
  // route other than `moVideo`, so a Back/Forward onto that page never seeks or autoplays with it.
  const moBoiChamRef = useRef(false)
  useEffect(() => {
    if (moBoiChamRef.current) moBoiChamRef.current = false
    else setBatDauVe(null)
  }, [manHieuLuc.man, trangDangMo])

  // The tap is the gesture: taking the video back from the bar here lets the new player resume by itself.
  const moVideo = (pageId: string) => {
    if (pageId === trangDangMo) {
      // Already on screen (the bar's "Về trang video"): no second history entry and no remount, the
      // screen swaps its bar card for the player at this position.
      if (layPhatNen()?.duLieu.pageId === pageId) setBatDauVe({ pageId, ms: traVe() })
      return
    }
    const ms = layPhatNen()?.duLieu.pageId === pageId ? traVe() : null
    setBatDauVe(ms === null ? null : { pageId, ms })
    moBoiChamRef.current = true
    dieuHuong({ man: 'video', pageId })
  }

  const bm = useBookmarkHanhDong({
    workspace, pages, daNap, man: manHieuLuc, dieuHuong, moVideo, tao, giongChon, loiThemVideo,
  })
  const trangCuaBookmark = new Map<string, string>()
  for (const b of bm.bookmarks) {
    const p = pages.find((x) => x.videoId === b.videoId)
    if (p !== undefined) trangCuaBookmark.set(b.videoId, p.id)
  }
  const idTrangLoi = useLoiBookmark([...trangCuaBookmark.values()], manHieuLuc.man === 'bookmark' && daNap)
  const luu = () => luuVideo((_link, videoId) => bm.luu(videoId))
  const moBookmark = () => {
    if (manHieuLuc.man !== 'bookmark') dieuHuong({ man: 'bookmark' })
  }

  const tieuDe =
    manHieuLuc.man === 'them' ? t('khung.dub.themVideo')
      : manHieuLuc.man === 'nha' ? t('khung.dub.videoCuaToi')
        : manHieuLuc.man === 'bookmark' ? t('khung.dub.bookmark')
          : t('editor.youtube.longTieng')
  const trangDangXem = trangDangMo === null ? null : (pages.find((p) => p.id === trangDangMo) ?? null)
  const videoDangXem = trangDangXem?.videoId

  return (
    <div className="app-shell app-dub" data-tab={dienThoai ? 'bat' : undefined}>
      <ThanhDub
        kieu="dang-nhap"
        man={manHieuLuc}
        tieuDe={tieuDe}
        dienThoai={dienThoai}
        returnTo={manHieuLuc.man === 'video' ? urlManDub(manHieuLuc) : '/dubbing'}
        onVeNha={veNha}
        onQuayLai={quayLai}
        url={url}
        onDoiUrl={doiUrl}
        onGui={gui}
        onLuu={luu}
        onBookmark={moBookmark}
        linkHong={linkHong}
        khoa={giongChon === null}
        loi={loiThemVideo}
        nhomGiong={nhomGiong}
        giongChon={giongChon}
        onChonGiong={setGiongChon}
      />
      <main className="app-dub-main">
        {loiTao !== null && (
          <p className="dub-loi" role="alert">
            {loiTao}
          </p>
        )}
        {loiGhim !== null && (
          <p className="dub-loi" role="alert">
            {loiGhim}
          </p>
        )}
        {manHieuLuc.man === 'demo' ? (
          <ManXemDemo key={manHieuLuc.id} id={manHieuLuc.id} onVeDanhSach={veNha} />
        ) : manHieuLuc.man === 'video' ? (
          <ManXemVideoCoDanhSach
            key={manHieuLuc.pageId}
            pageId={manHieuLuc.pageId}
            pages={pages}
            dangChay={idDangChay}
            trang={trangDangXem}
            daNapTrang={daNap}
            giongLocal={giongLocal}
            nhomGiong={nhomGiong}
            laAdmin={nguoiDung?.role === 'admin'}
            batDauVe={batDauVe?.pageId === manHieuLuc.pageId ? batDauVe.ms : null}
            loiGui={ketQuaGui.get(manHieuLuc.pageId) ?? null}
            dangGui={idDangGui.has(manHieuLuc.pageId)}
            onMoVideo={moVideo}
            onVeDanhSach={veNha}
            slugCongKhai={publicSlugs.get(manHieuLuc.pageId) ?? null}
            onXoa={xoaVideo}
            onDaChiaSe={(slug) => setPublicSlugs((m) => new Map(m).set(manHieuLuc.pageId, slug))}
            onHetLuot={() => setHetLuotNgayDub(true)}
            ghim={
              laAdmin
                ? { daGhim: ghim.has(manHieuLuc.pageId), dangGui: idDangGhim.has(manHieuLuc.pageId), onDoi: (videoId) => void doiGhim(manHieuLuc.pageId, videoId) }
                : undefined
            }
            onThuLai={(loai) => void guiLai(manHieuLuc.pageId, loai).catch((e) => console.error('[dubbing]', e))}
            // A page with no video has nothing to bookmark.
            {...(videoDangXem !== undefined && trangDangXem !== null
              ? { daLuu: bm.daLuu(videoDangXem), onDoiLuu: () => bm.doiLuu(videoDangXem, { tieuDe: trangDangXem.title }) }
              : {})}
          />
        ) : manHieuLuc.man === 'yt' ? (
          daNap && !bm.coTrangYt ? (
            <ManXemYt
              key={manHieuLuc.videoId}
              videoId={manHieuLuc.videoId}
              tieuDe={bm.tieuDeYt?.tieuDe ?? null}
              kenh={bm.tieuDeYt?.kenh || undefined}
              daLuu={bm.daLuu(manHieuLuc.videoId)}
              dangGui={bm.dangGui.has(manHieuLuc.videoId)}
              khoaLongTieng={workspace === null || giongChon === null || loiThemVideo !== null}
              loi={loiThemVideo}
              onDoiLuu={() => bm.doiLuu(manHieuLuc.videoId, bm.tieuDeYt)}
              onLongTieng={() => bm.longTieng(manHieuLuc.videoId, bm.tieuDeYt?.tieuDe, true)}
            />
          ) : (
            <BootSkeleton />
          )
        ) : manHieuLuc.man === 'bookmark' ? (
          daNap ? (
            <>
              {/* The rows' button is locked while this holds, so the reason is shown up front, not after a tap. */}
              {(bm.loiDanhSach ?? loiThemVideo) !== null && (
                <p className="dub-loi" role="alert">
                  {bm.loiDanhSach ?? loiThemVideo}
                </p>
              )}
              <DanhSachBookmark
                bookmarks={bm.bookmarks}
                daLong={(id) => pages.some((p) => p.videoId === id)}
                loi={(id) => idTrangLoi.has(trangCuaBookmark.get(id) ?? '')}
                dangGui={bm.dangGui}
                khoa={giongChon === null || loiThemVideo !== null}
                onMo={(id) => dieuHuong({ man: 'yt', videoId: id })}
                onLongTieng={(b) => bm.longTieng(b.videoId, b.tieuDe, false)}
                onXoa={bm.xoa}
              />
            </>
          ) : (
            <BootSkeleton />
          )
        ) : manHieuLuc.man === 'them' ? (
          <ThemVideo
            nhomGiong={nhomGiong}
            giongChon={giongChon}
            onChonGiong={setGiongChon}
            onGui={gui}
            onLuu={luu}
            loi={loiThemVideo}
            url={url}
            onDoiUrl={doiUrl}
            linkHong={linkHong}
          />
        ) : daNap ? (
          <VideoCuaToi pages={pages} dangChay={idDangChay} giongLocal={giongLocal} onMo={moVideo} demoIds={demoIds} />
        ) : (
          <BootSkeleton />
        )}
      </main>
      {dienThoai && (
        <ThanhTabDub man={manHieuLuc} onVideo={veNha} onBookmark={moBookmark} onThem={() => dieuHuong({ man: 'them' })} />
      )}
      <ToastHost
        onUndoDelete={(id) => {
          if (workspace !== null) restorePageTree(workspace.doc, id)
        }}
      />
      <PhatNen
        tieuDeTrang={(id) => pages.find((p) => p.id === id)?.title ?? null}
        onVeTrang={moVideo}
      />
      {/* Fixed mount: a plugin's return-from-login handler must not depend on any UI state (see SsoExchange). */}
      {layHieuUngApp().map((HieuUng, i) => (
        <HieuUng key={i} />
      ))}
    </div>
  )
}
