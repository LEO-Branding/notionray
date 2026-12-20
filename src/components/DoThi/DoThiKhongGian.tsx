import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { t, tSo } from '../../i18n/dich'
import { taiLaiSauKhiXa } from '../../collab/xaTruocKhiTaiLai'
import ChuGiaiCum from './ChuGiaiCum'
import DoThiCanvas from './DoThiCanvas'
import { dongChuGiai, tinhCumTheoNhom, tinhCumTuDong, type CheDoCum, type KetQuaCum } from './cumDoThi'
import { dungDuLieuDoThi, idCuaDau, keCanCua, locCucBo, type DuLieuDoThi, type NodeDoThi } from './duLieuDoThi'
import { giuViTri } from './giuViTri'
import { laManHinhNho } from './manHinhNho'
import NutZoomDoThi from './NutZoomDoThi'
import RanhGioi3D, { BaoLoi3D } from './RanhGioi3D'
import RanhGioiDoThi from './RanhGioiDoThi'
import { NGUONG_BAM_DOI_MS, type DieuKhienCamera, type DuLieuDoThiHienThi, type RendererDoThiProps } from './rendererDoThi'
import ThanhCongCuDoThi from './ThanhCongCuDoThi'
import TheXemTruoc from './TheXemTruoc'
import TimTrangDoThi from './TimTrangDoThi'
import type { DoThiKhongGianProps, TuyChonDoThi } from './tuyChonDoThi'
import { useKichThuoc } from './useKichThuoc'
import type { TrangThaiNhin } from './rendererDoThi'
import './doThi.css'

// three.js and bloom stay out of this chunk's first paint: 3D loads only when picked.
const taiCanvas3D = (khiHong: () => void) =>
  lazy(() => import('./DoThiCanvas3D').catch((e: unknown) => {
    khiHong()
    throw e
  }))

// Root of the lazy graph chunk; its eager-side cost is gated in bundleEntrySize.test.ts.

const TAG_TU_XU_LY_ENTER = new Set(['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'A'])
const chuDangTai3D = () => t('khung.doThi.dangTai3D')

// Suspense fallback inside the role="img" frame, whose children are presentational: the
// visible line is hidden from assistive tech and the space announces it from outside.
function ChoTai3D({ bao }: { bao: (dangTai: boolean) => void }) {
  useEffect(() => {
    bao(true)
    return () => bao(false)
  }, [bao])
  return <p className="do-thi-trong" aria-hidden="true">{chuDangTai3D()}</p>
}

interface CoLap { cheDoCum: CheDoCum; hubId: string; thanhVien: ReadonlySet<string> }

function taoCoLap(kq: KetQuaCum, i: number): CoLap | null {
  const cum = kq.cum[i]
  if (cum === undefined) return null
  const thanhVien = new Set<string>()
  for (const [id, c] of kq.cumCua) if (c === i) thanhVien.add(id)
  return { cheDoCum: kq.cheDoCum, hubId: cum.hubId, thanhVien }
}

function timCumCoLap(coLap: CoLap | null, kq: KetQuaCum): { index: number; hubId: string } | null {
  if (coLap === null || coLap.cheDoCum !== kq.cheDoCum) return null
  const theoHub = kq.cum.findIndex((c) => c.hubId === coLap.hubId)
  if (theoHub !== -1) return { index: theoHub, hubId: coLap.hubId }
  const dem = new Map<number, number>()
  for (const id of coLap.thanhVien) {
    const c = kq.cumCua.get(id)
    if (c !== undefined) dem.set(c, (dem.get(c) ?? 0) + 1)
  }
  let tot: number | null = null
  for (const [c, n] of dem) if (tot === null || n > dem.get(tot)! || (n === dem.get(tot) && c < tot)) tot = c
  return tot === null ? null : { index: tot, hubId: kq.cum[tot].hubId }
}

export default function DoThiKhongGian(props: DoThiKhongGianProps) {
  return (
    <RanhGioiDoThi>
      <ThanDoThi {...props} />
    </RanhGioiDoThi>
  )
}

function ThanDoThi({
  pages, categories, activePageId, tuyChon, setTuyChon, onChonTrang, datXuLyEsc, giamChuyenDong, fontChu, taiLaiTrang = () => { void taiLaiSauKhiXa() },
  dangOnline = () => navigator.onLine,
}: DoThiKhongGianProps) {
  const [refVung, kt] = useKichThuoc()
  // A switch swaps the renderer, so the camera handle is replaced: the fly-to that keeps the
  // focused node in view runs when the new renderer attaches. The 3D chunk may still be
  // loading, and focus may change meanwhile (search), so the target is read at attach time.
  const choDoiRenderer = useRef(false)
  const camera = useMemo(() => {
    let cur: DieuKhienCamera | null = null
    return {
      get current() { return cur },
      set current(c: DieuKhienCamera | null) {
        cur = c
        if (c === null || !choDoiRenderer.current) return
        choDoiRenderer.current = false
        if (tapTrungMoi.current !== null) c.bayToi(tapTrungMoi.current)
      },
    }
  }, [])
  const tuyChonMoi = useRef(tuyChon)
  tuyChonMoi.current = tuyChon
  const [hoverId, setHoverId] = useState<string | null>(null)
  // Both renderers raycast the last pointer position every frame, so an orbiting or tweening
  // camera reports hovers while the pointer rests on a glass panel (and after a touch lifts).
  // Toggling enablePointerInteraction instead would reset the library's hover object and
  // turn a tap into a background click.
  const conTroTrong = useRef(false)
  // force-graph fires onNodeHover only when the hovered object changes, so a pointer that
  // leaves and re-enters over the same node reports nothing: the last report is kept to restore.
  const hoverRenderer = useRef<string | null>(null)
  // The restore must not name a node a sync has since removed (it would flash a dead id).
  const idHienCo = useRef<ReadonlySet<string>>(new Set())
  const onHover = useCallback((id: string | null) => {
    hoverRenderer.current = id
    setHoverId(conTroTrong.current ? id : null)
  }, [])
  const khoiPhucHover = useCallback(() => {
    conTroTrong.current = true
    const id = hoverRenderer.current
    setHoverId((h) => h ?? (id !== null && idHienCo.current.has(id) ? id : null))
  }, [])
  const [tapTrungId, setTapTrungId] = useState<string | null>(null)
  const tapTrungMoi = useRef(tapTrungId)
  tapTrungMoi.current = tapTrungId
  // Search reveals a hidden orphan only while it stays focused.
  const [hienTam, setHienTam] = useState<string | null>(null)
  const [timMo, setTimMo] = useState(false)
  const [dangTai3D, setDangTai3D] = useState(false)
  const dongTim = useRef<(() => void) | null>(null)
  // Camera moves wait for the commit that carries the node into the renderer's data.
  const choBay = useRef<string | null>(null)
  // A click's fly-to waits out the double-click window: force-graph refreshes its hit
  // canvas at most every 800 ms, so moving the camera at once makes the second click
  // resolve against stale hit data and fall through to the background.
  const henBay = useRef<ReturnType<typeof setTimeout> | null>(null)
  const huyHenBay = useCallback(() => {
    if (henBay.current !== null) clearTimeout(henBay.current)
    henBay.current = null
  }, [])
  useEffect(() => huyHenBay, [huyHenBay])

  // Last derive's nodes by id: a sync hands in a new `pages` array, and fresh nodes would
  // lose the simulation's x/y and re-scramble the layout. Copy-then-replace is idempotent,
  // so StrictMode's double memo run is harmless.
  const nodeTruoc = useRef<Map<string, NodeDoThi>>(new Map())
  const duLieuDay = useMemo(() => {
    const d = dungDuLieuDoThi(pages, categories, { canhChaCon: tuyChon.canhChaCon })
    giuViTri(d.nodes, nodeTruoc.current)
    nodeTruoc.current = new Map(d.nodes.map((n) => [n.id, n]))
    return d
  }, [pages, categories, tuyChon.canhChaCon])
  // Clusters come from the whole store so a filter never reshuffles colours.
  const kq: KetQuaCum = useMemo(
    () => (tuyChon.cheDoCum === 'nhom' ? tinhCumTheoNhom(duLieuDay.nodes, categories) : tinhCumTuDong(duLieuDay)),
    [duLieuDay, categories, tuyChon.cheDoCum],
  )
  // Depends on data and options only: hover/focus must not change its identity or the
  // renderer would restart its force simulation.
  // The isolate is keyed by cluster mode + hub page, not by index or kq identity: a data
  // sync recomputes kq (and may renumber clusters) but the same hub still names the cluster,
  // while a mode switch must drop it because the clusters mean something else. When the hub
  // itself changes (a sync gives another page the highest degree) the remembered members
  // find the cluster again and the key follows it; a cluster that is gone clears the state,
  // so a hub page that comes back later does not resurrect an isolate the user lost.
  const [coLap, setCoLap] = useState<CoLap | null>(null)
  const cumCoLapTim = useMemo(() => timCumCoLap(coLap, kq), [coLap, kq])
  const cumCoLap = cumCoLapTim?.index ?? null
  useEffect(() => {
    if (coLap === null) return
    if (cumCoLapTim === null) setCoLap(null)
    else if (cumCoLapTim.hubId !== coLap.hubId) setCoLap(taoCoLap(kq, cumCoLapTim.index))
  }, [coLap, cumCoLapTim, kq])
  const datCumCoLap = useCallback(
    (i: number | null) => setCoLap(i === null ? null : taoCoLap(kq, i)),
    [kq],
  )
  const coTheCucBo = activePageId !== null && duLieuDay.nodes.some((n) => n.id === activePageId)
  const cucBoBat = tuyChon.cucBo && coTheCucBo
  // locCucBo clones nodes and full-graph nodes are not simulated in local mode, so a sync
  // would reset the neighbourhood to stale full-graph coordinates: carry the previous
  // local nodes' positions first (full-graph ones stay the fallback for unseen ids).
  const cucBoTruoc = useRef<Map<string, NodeDoThi>>(new Map())
  const cucBo: DuLieuDoThi | null = useMemo(() => {
    if (!cucBoBat) {
      // Leaving local mode: the full graph is simulated again, its positions are fresher.
      cucBoTruoc.current = new Map()
      return null
    }
    const c = locCucBo(duLieuDay, activePageId!, tuyChon.doSauCucBo)
    giuViTri(c.nodes, cucBoTruoc.current)
    cucBoTruoc.current = new Map(c.nodes.map((n) => [n.id, n]))
    return c
  }, [cucBoBat, duLieuDay, activePageId, tuyChon.doSauCucBo])
  // Outside the memo so that navigating while not in local mode leaves `duLieu` alone.
  const khoaNhin = `${cucBoBat ? `cb:${activePageId}:${tuyChon.doSauCucBo}` : 'all'}|${tuyChon.hienMoCoi}`
  const duLieu: DuLieuDoThiHienThi = useMemo(() => {
    // The local neighbourhood is shown whole: its root may itself be an orphan.
    const nodes = cucBo !== null
      ? cucBo.nodes
      : duLieuDay.nodes.filter((n) => tuyChon.hienMoCoi || !n.moCoi || n.id === hienTam)
    const ids = new Set(nodes.map((n) => n.id))
    // force-graph rewrites link endpoints into node objects in place, so it gets fresh
    // id-keyed copies: handing it duLieuDay's own links would corrupt them for the next
    // derive and for tinhCumTuDong. Nodes stay shared so positions survive a filter change.
    const links = (cucBo ?? duLieuDay).links
      .map((l) => ({ ...l, source: idCuaDau(l.source), target: idCuaDau(l.target) }))
      .filter((l) => ids.has(l.source) && ids.has(l.target))
    // Only a node that vanishes when the reveal ends counts: if orphans are shown or local
    // mode contains it, dropping the reveal changes nothing and must not re-arm the camera.
    const idTamHien = cucBo === null && !tuyChon.hienMoCoi ? hienTam : null
    return { nodes, links, kq, idTamHien, khoaNhin }
  }, [duLieuDay, cucBo, kq, tuyChon.hienMoCoi, khoaNhin, hienTam])

  idHienCo.current = useMemo(() => new Set(duLieu.nodes.map((n) => n.id)), [duLieu.nodes])
  // Derived in render so the commit that removes the node never shows it as hovered;
  // the effect only tidies the stored state.
  const hoverHienThi = hoverId !== null && idHienCo.current.has(hoverId) ? hoverId : null
  useEffect(() => {
    if (hoverId !== null && hoverHienThi === null) setHoverId(null)
  }, [hoverId, hoverHienThi])

  const nodeTapTrung = useMemo(
    () => (tapTrungId === null ? null : (duLieu.nodes.find((n) => n.id === tapTrungId) ?? null)),
    [duLieu, tapTrungId],
  )
  // Focus must name a visible node, otherwise the card describes something off the canvas.
  useEffect(() => {
    if (tapTrungId !== null && nodeTapTrung === null) setTapTrungId(null)
  }, [tapTrungId, nodeTapTrung])
  useEffect(() => {
    if (hienTam !== null && tapTrungId !== hienTam) setHienTam(null)
  }, [hienTam, tapTrungId])

  // Entering local mode (or opening another page while in it) focuses the root.
  const raiLocal = cucBoBat ? activePageId : null
  const khoaNodeHienThi = useMemo(() => duLieu.nodes.map((n) => n.id).sort().join('\n'), [duLieu.nodes])
  const khoaNodeTruoc = useRef<string | null>(null)
  useEffect(() => {
    if (raiLocal === null) return
    // No fly-to: when the node set changes the renderer fits the whole neighbourhood once
    // it settles (a fly-to at its fixed zoom cropped it on phones). An unchanged set never
    // restarts the layout, so nothing would move the camera: refit explicitly. The first
    // render is left to the renderer's own first fit.
    if (khoaNodeTruoc.current !== null && khoaNodeTruoc.current === khoaNodeHienThi) camera.current?.vuaKhung()
    setTapTrungId(raiLocal)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a root change is an entry
  }, [raiLocal])
  // Declared after the effect above so it still reads the previous commit's key.
  useEffect(() => { khoaNodeTruoc.current = khoaNodeHienThi }, [khoaNodeHienThi])
  useEffect(() => {
    if (choBay.current === null) return
    camera.current?.bayToi(choBay.current)
    choBay.current = null
  })

  const onChonTuTim = useCallback((id: string) => {
    const n = duLieuDay.nodes.find((x) => x.id === id)
    if (n === undefined) return
    huyHenBay()
    // A page outside the local neighbourhood cannot be shown there, so leave local mode.
    if (cucBo !== null && !cucBo.nodes.some((x) => x.id === id)) setTuyChon({ cucBo: false })
    // Independent of the branch above: a hidden orphan stays hidden unless revealed here.
    if (n.moCoi && !tuyChon.hienMoCoi) setHienTam(id)
    setTapTrungId(id)
    choBay.current = id
  }, [duLieuDay, cucBo, tuyChon.hienMoCoi, setTuyChon, huyHenBay])

  const dongCG = useMemo(() => dongChuGiai(kq), [kq])
  const soMoCoi = useMemo(() => duLieuDay.nodes.filter((n) => n.moCoi).length, [duLieuDay])
  const [moSanChuGiai] = useState(() => !laManHinhNho())

  // Every option change goes through here so a renderer switch, from the toolbar or the
  // failure fallback, always re-frames the focused node.
  const datTuyChon = useCallback((patch: Partial<TuyChonDoThi>) => {
    if ('chieuHienThi' in patch && patch.chieuHienThi !== tuyChonMoi.current.chieuHienThi) choDoiRenderer.current = true
    setTuyChon(patch)
  }, [setTuyChon])
  // A failed dynamic import stays failed for the document's lifetime (Chromium caches the
  // rejection per URL, so re-importing the same built chunk cannot succeed), and lazy()
  // caches it too. The only real retry is a page reload, which also picks up a new build
  // after a deploy changed the chunk hash.
  const chunk3DHong = useRef(false)
  const [lanBaoOffline, setLanBaoOffline] = useState(0)
  const DoThiCanvas3D = useMemo(() => taiCanvas3D(() => { chunk3DHong.current = true }), [])
  const veHai2D = useCallback(() => datTuyChon({ chieuHienThi: '2d' }), [datTuyChon])
  const chonChieu = useCallback((patch: Partial<TuyChonDoThi>) => {
    if (patch.chieuHienThi === '3d' && chunk3DHong.current) {
      // Offline is the usual cause of the failure, and a reload would replace this
      // local-first app with the browser's error page: stay in 2D and say so again.
      if (dangOnline()) taiLaiTrang()
      else setLanBaoOffline((n) => n + 1)
      return
    }
    datTuyChon(patch)
  }, [datTuyChon, taiLaiTrang, dangOnline])

  const trangThai: TrangThaiNhin = useMemo(() => ({ hoverId: hoverHienThi, tapTrungId, cumCoLap }), [hoverHienThi, tapTrungId, cumCoLap])

  const onBamNode = useCallback((id: string) => {
    setTapTrungId(id)
    huyHenBay()
    henBay.current = setTimeout(() => {
      henBay.current = null
      camera.current?.bayToi(id)
    }, NGUONG_BAM_DOI_MS)
  }, [huyHenBay, camera])
  const onBamDoiNode = useCallback((id: string) => {
    huyHenBay()
    onChonTrang(id)
  }, [huyHenBay, onChonTrang])
  // Un-focusing also drops every queued fly-to: the click timer, this space's own queue
  // and the renderer's (waiting for layout, or for a lazy 3D renderer to attach).
  const onBamNen = useCallback(() => {
    huyHenBay()
    choBay.current = null
    camera.current?.huyBay()
    setTapTrungId(null)
  }, [huyHenBay, camera])

  // The shell passes a fresh datXuLyEsc every render; refs let the handler register once
  // yet read current state.
  const datEscRef = useRef(datXuLyEsc)
  datEscRef.current = datXuLyEsc
  const escRef = useRef<() => boolean>(() => false)
  escRef.current = () => {
    if (timMo) { dongTim.current?.(); return true }
    if (tapTrungId !== null) { onBamNen(); return true }
    if (cumCoLap !== null) { setCoLap(null); return true }
    return false
  }
  useEffect(() => {
    datEscRef.current(() => escRef.current())
    return () => datEscRef.current(null)
  }, [])

  // Buttons and inputs keep their own Enter so it never opens the page twice.
  useEffect(() => {
    if (tapTrungId === null) return
    const f = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || (e.target instanceof Element && TAG_TU_XU_LY_ENTER.has(e.target.tagName))) return
      onChonTrang(tapTrungId)
    }
    window.addEventListener('keydown', f)
    return () => window.removeEventListener('keydown', f)
  }, [tapTrungId, onChonTrang])

  const boLoc = () => {
    setTuyChon({ hienMoCoi: true, cucBo: false })
    setCoLap(null)
  }
  const khongCoGi = duLieu.nodes.length === 0

  const propsRenderer: RendererDoThiProps = {
    duLieu, trangThai, fontChu, giamChuyenDong, width: kt.width, height: kt.height,
    onHover, onBamNode, onBamDoiNode, onBamNen,
  }
  // Exhaustive: a new view mode fails to compile here instead of silently rendering 2D.
  const veRenderer = () => {
    const chieu = tuyChon.chieuHienThi
    switch (chieu) {
      case '2d':
        return <DoThiCanvas ref={camera} {...propsRenderer} />
      case '3d':
        return (
          <RanhGioi3D veHai2D={veHai2D}>
            <Suspense fallback={<ChoTai3D bao={setDangTai3D} />}>
              <DoThiCanvas3D ref={camera} {...propsRenderer} />
            </Suspense>
          </RanhGioi3D>
        )
      default: {
        const chuaXuLy: never = chieu
        return chuaXuLy
      }
    }
  }

  const the = useMemo(() => {
    if (nodeTapTrung === null) return null
    const iCum = kq.cumCua.get(nodeTapTrung.id)
    const khac = new Set<number>()
    for (const id of keCanCua(duLieu.links).get(nodeTapTrung.id) ?? []) {
      const i = kq.cumCua.get(id)
      if (i !== undefined && i !== iCum) khac.add(i)
    }
    return { cum: iCum === undefined ? null : kq.cum[iCum], iCum, soCumKhac: khac.size }
  }, [nodeTapTrung, kq, duLieu.links])

  return (
    <div className="do-thi-khong-gian" data-testid="do-thi-khong-gian">
      {lanBaoOffline > 0 && <BaoLoi3D key={lanBaoOffline} veHai2D={veHai2D} />}
      {/* role=img on the canvas frame only: on the wrapper it would hide the panel buttons. */}
      <div
        ref={refVung}
        className="do-thi-khung-ve"
        role="img"
        aria-label={t('khung.doThi.khungVe', {
          trang: tSo('khung.doThi.soTrang', duLieu.nodes.length),
          cum: tSo('khung.doThi.soCum', kq.cum.length),
        })}
        // A pointer already inside when the dialog opens enters on its first move.
        onPointerEnter={khoiPhucHover}
        onPointerMove={khoiPhucHover}
        onPointerLeave={() => {
          conTroTrong.current = false
          setHoverId(null)
        }}
      >
        {veRenderer()}
      </div>
      {/* Mounted before it has content: a live region that appears with its text is not announced. */}
      <p className="sr-only" aria-live="polite">{nodeTapTrung?.ten}</p>
      <p className="sr-only" role="status">{dangTai3D ? chuDangTai3D() : ''}</p>
      {nodeTapTrung !== null && the !== null && (
        <TheXemTruoc
          node={nodeTapTrung}
          cum={the.cum}
          soCumKhac={the.soCumKhac}
          onMo={() => onChonTrang(nodeTapTrung.id)}
          onCoLapCum={the.iCum === undefined ? undefined : () => datCumCoLap(the.iCum!)}
        />
      )}
      {khongCoGi && (
        <div className="do-thi-trong-loc" data-testid="do-thi-khong-khop">
          <p>{t('khung.doThi.khongKhop')}</p>
          <button type="button" className="do-thi-the-mo" onClick={boLoc}>{t('khung.doThi.boLoc')}</button>
        </div>
      )}
      {cucBo !== null && duLieu.nodes.length === 1 && (
        <p className="do-thi-kinh do-thi-goi-y">{t('khung.doThi.chuaLienKet')}</p>
      )}
      <TimTrangDoThi
        nodes={duLieuDay.nodes}
        onChon={onChonTuTim}
        datMo={setTimMo}
        datDong={(f) => { dongTim.current = f }}
      />
      <ThanhCongCuDoThi tuyChon={tuyChon} setTuyChon={chonChieu} coTheCucBo={coTheCucBo} />
      <ChuGiaiCum
        dong={dongCG}
        tieuDe={kq.cheDoCum === 'nhom' ? t('khung.doThi.thanh.nhom') : t('khung.doThi.tieuDeTuDong')}
        cumCoLap={cumCoLap}
        onCoLap={datCumCoLap}
        soMoCoi={soMoCoi}
        hienMoCoi={tuyChon.hienMoCoi}
        onHienMoCoi={(v) => setTuyChon({ hienMoCoi: v })}
        moSan={moSanChuGiai}
      />
      <NutZoomDoThi onPhong={(k) => camera.current?.phong(k)} onVuaKhung={() => camera.current?.vuaKhung()} />
    </div>
  )
}
