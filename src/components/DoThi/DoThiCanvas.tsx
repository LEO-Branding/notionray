import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef } from 'react'
import ForceGraph2D, { type ForceGraphMethods, type LinkObject, type NodeObject } from 'react-force-graph-2d'
import { MAU_HAT, MAU_NHAN, MAU_TRUNG_TINH, rgba, spritePhatSang } from './bangMauDoThi'
import { mauCuaNode } from './cumDoThi'
import { idCuaDau, keCanCua, thoatHtml, type LinkDoThi, type NodeDoThi } from './duLieuDoThi'
import { soHatCanh, useBamNode, useChoBay } from './hanhViRenderer'
import { banKinhNode, beRongHat, CO_CHU_NHAN, duChoVuaKhung, KHOANG_CACH_NHAN, NODE_REL_SIZE, PADDING_FIT, tocDoHat, TRAN_ZOOM } from './hinhHocDoThi'
import {
  THOI_GIAN_BAY_MS,
  THOI_GIAN_MO_DAU_MS,
  type DieuKhienCamera,
  type RendererDoThiProps,
} from './rendererDoThi'
import { alphaLapLanh, alphaMuot, alphaNhanTheoZoom, chonNhan, heSoTho, tapSang, noiChuoiMo, type TrangThaiSang, type UngVienNhan } from './veDoThi'

// The only importer of react-force-graph-2d; loaded through React.lazy in DoThiDialog
// so the library stays out of the entry bundle. Gates: doThiChunkIsolation.test.ts +
// bundleEntrySize.test.ts.

type Node = NodeObject<NodeDoThi>
type Link = LinkObject<NodeDoThi, LinkDoThi>

// Total simulation ticks. NOT lowered for reduced motion: `cooldownTicks` is the tick
// count before the layout engine FREEZES, not an animation parameter; cutting it stops
// d3-force before convergence (overlapping nodes, crossing edges) and keeps that
// layout forever. To drop the motion but keep the layout, move all ticks to
// `warmupTicks` (the library runs them synchronously before the first frame).
const TICK_TONG = 200
const NET_DUT_CHA_CON = [3, 3]
const BAN_KINH_PHAT_SANG = 3.2
const BAN_KINH_QUANG = 5.5
const ZOOM_BAY_TOI = Math.min(TRAN_ZOOM, 2.5)
const THOI_GIAN_PHONG_MS = 200

// Draw callbacks run inside the library's rAF loop: one non-finite coordinate makes
// createLinearGradient throw there and the canvas stops repainting for good.
const coToaDo = (n: Node): n is Node & { x: number; y: number } => Number.isFinite(n.x) && Number.isFinite(n.y)

// Stable per-node phase so twinkle/breathing do not jump between renders.
function phaCuaId(id: string): number {
  let h = 0
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0
  return ((h >>> 0) % 6283) / 1000
}

// Module-level so their identity never changes: force-graph wires these props with
// onChange -> redraw, which is the only repaint path under autoPauseRedraw.
const CHE_DO_THAY = () => 'replace'
const nhanTooltip = (n: Node) => thoatHtml(n.ten)
const giaTriNode = (n: Node) => 1 + n.bac
const doCongCanh = (l: Link) => l.cong
const mauHat = () => MAU_HAT

const DoThiCanvas = forwardRef<DieuKhienCamera, RendererDoThiProps>(function DoThiCanvas(props, dk) {
  const { duLieu, trangThai, fontChu, giamChuyenDong, width, height, onHover, onBamNode, onBamDoiNode, onBamNen } = props
  const fg = useRef<ForceGraphMethods<Node, Link> | undefined>(undefined)
  const keCan = useMemo(() => keCanCua(duLieu.links), [duLieu.links])
  // tapSang is O(n): once per state change, never per node per frame.
  const sang = useMemo(() => tapSang(trangThai, keCan, duLieu.kq), [trangThai, keCan, duLieu.kq])

  // Draw callbacks read the latest state through a ref so their identity stays stable
  // and the library does not re-apply accessors on every hover.
  const cur = useRef({ duLieu, trangThai, fontChu, giamChuyenDong, sang, keCan, width, height })
  // Dim fade: the previous lit set and the instant it was replaced, so every draw callback
  // eases from the same origin. Keyed on the state fields, not on `sang` identity: that
  // is rebuilt whenever the graph data is, and a restart mid-fade would begin at the target.
  const mo = useRef<{ truoc: TrangThaiSang | null; t0: number }>({ truoc: null, t0: 0 })
  const ttCu = cur.current.trangThai
  if (ttCu.hoverId !== trangThai.hoverId || ttCu.tapTrungId !== trangThai.tapTrungId || ttCu.cumCoLap !== trangThai.cumCoLap) {
    const now = performance.now()
    mo.current = { truoc: noiChuoiMo(mo.current, { sang: cur.current.sang, tt: ttCu }, now), t0: now }
  }
  cur.current = { duLieu, trangThai, fontChu, giamChuyenDong, sang, keCan, width, height }
  // Rebuilt per render, not per call: the draw path allocates nothing.
  const hien = useRef<TrangThaiSang>({ sang, tt: trangThai })
  hien.current = { sang, tt: trangThai }
  const alphaCua = useCallback((id: string, now: number): number => {
    return alphaMuot(id, hien.current, mo.current.truoc, now, mo.current.t0, cur.current.giamChuyenDong)
  }, [])

  const thuBay = useCallback((id: string): boolean => {
    const n = cur.current.duLieu.nodes.find((x) => x.id === id) as Node | undefined
    if (!n || !coToaDo(n)) return false
    const d = cur.current.giamChuyenDong ? 0 : THOI_GIAN_BAY_MS
    fg.current?.centerAt(n.x, n.y, d)
    fg.current?.zoom(ZOOM_BAY_TOI, d)
    return true
  }, [])
  const { bayToi, huyBay, onEngineTick, onEngineStop, nguoiDungDiChuyen } = useChoBay(duLieu.nodes, thuBay, () => {
    fg.current?.zoomToFit(cur.current.giamChuyenDong ? 0 : THOI_GIAN_MO_DAU_MS, PADDING_FIT)
  }, duLieu.idTamHien ?? null, duChoVuaKhung(width, height), { tapTrungId: trangThai.tapTrungId, khoaNhin: duLieu.khoaNhin ?? '' })

  useImperativeHandle(dk, () => ({
    bayToi,
    huyBay,
    phong(heSo) {
      nguoiDungDiChuyen()
      const g = fg.current
      if (!g) return
      g.zoom(g.zoom() * heSo, cur.current.giamChuyenDong ? 0 : THOI_GIAN_PHONG_MS)
    },
    vuaKhung() {
      fg.current?.zoomToFit(cur.current.giamChuyenDong ? 0 : THOI_GIAN_BAY_MS, PADDING_FIT)
    },
  }), [bayToi, huyBay, nguoiDungDiChuyen])

  const veNode = useCallback((node: Node, ctx: CanvasRenderingContext2D, globalScale: number) => {
    if (!coToaDo(node)) return
    const { duLieu: d, giamChuyenDong: giam } = cur.current
    const t = performance.now()
    const pha = phaCuaId(node.id)
    const mau = mauCuaNode(d.kq, node)
    const hub = d.kq.hubIds.has(node.id)
    const alpha = alphaCua(node.id, t)
    const r = banKinhNode(node.bac, globalScale) * (hub ? heSoTho(t, pha, giam) : 1)

    if (hub) {
      const rq = r * BAN_KINH_QUANG
      ctx.globalAlpha = alpha
      ctx.drawImage(spritePhatSang(mau, rq * globalScale), node.x - rq, node.y - rq, rq * 2, rq * 2)
    }
    const rp = r * BAN_KINH_PHAT_SANG
    ctx.globalAlpha = alpha
    ctx.drawImage(spritePhatSang(mau, rp * globalScale), node.x - rp, node.y - rp, rp * 2, rp * 2)

    ctx.globalAlpha = 1
    ctx.beginPath()
    ctx.arc(node.x, node.y, r, 0, 2 * Math.PI)
    ctx.fillStyle = rgba(mau, (hub ? 1 : 0.85) * alpha * alphaLapLanh(t, pha, giam))
    ctx.fill()
  }, [alphaCua])

  const veVungBam = useCallback((node: Node, mau: string, ctx: CanvasRenderingContext2D, globalScale: number) => {
    if (!coToaDo(node)) return
    ctx.fillStyle = mau
    ctx.beginPath()
    ctx.arc(node.x, node.y, banKinhNode(node.bac, globalScale) + 2 / globalScale, 0, 2 * Math.PI)
    ctx.fill()
  }, [])

  const veCanh = useCallback((link: Link, ctx: CanvasRenderingContext2D, globalScale: number) => {
    const a = link.source as Node
    const b = link.target as Node
    if (typeof a !== 'object' || typeof b !== 'object' || !coToaDo(a) || !coToaDo(b)) return
    const d = cur.current.duLieu
    const now = performance.now()
    const mo = Math.min(alphaCua(a.id, now), alphaCua(b.id, now))
    const ca = mauCuaNode(d.kq, a)
    const cb = mauCuaNode(d.kq, b)
    const khacCum = d.kq.cumCua.get(a.id) !== d.kq.cumCua.get(b.id)

    let kieu: string | CanvasGradient
    let beRong: number
    let dut: number[] = []
    if (link.loai === 'chaCon') {
      kieu = rgba(MAU_TRUNG_TINH, 0.25 * mo)
      beRong = 0.8
      dut = NET_DUT_CHA_CON
    } else if (khacCum) {
      const g = ctx.createLinearGradient(a.x, a.y, b.x, b.y)
      g.addColorStop(0, rgba(ca, 0.3 * mo))
      g.addColorStop(1, rgba(cb, 0.3 * mo))
      kieu = g
      beRong = 1.4
    } else {
      kieu = rgba(ca, 0.2 * mo)
      beRong = 0.8
    }
    ctx.strokeStyle = kieu
    // Widths and dashes are screen px: the context is in world units, so divide by zoom.
    ctx.lineWidth = beRong / globalScale
    ctx.setLineDash(dut.map((x) => x / globalScale))
    ctx.beginPath()
    ctx.moveTo(a.x, a.y)
    // Set by force-graph when linkCurvature != 0; the same points drive the particles.
    const cp = (link as { __controlPoints?: number[] | null }).__controlPoints
    if (cp && cp.length >= 2) ctx.quadraticCurveTo(cp[0], cp[1], b.x, b.y)
    else ctx.lineTo(b.x, b.y)
    ctx.stroke()
    ctx.setLineDash([])
  }, [alphaCua])

  // Label widths keyed `font|ten`; reset when the font size or family changes (zoom), so
  // a steady frame measures nothing. Capped so renamed pages cannot grow it without bound.
  const doNhan = useRef({ coChu: 0, font: '', rong: new Map<string, number>() })

  // Widths measured with the fallback face are wrong once the web font arrives; with
  // reduced motion nothing repaints on its own, so ask for a frame.
  useEffect(() => {
    const fonts = typeof document === 'undefined' ? undefined : document.fonts
    if (!fonts) return
    const lamMoi = () => {
      doNhan.current.rong = new Map()
      const g = fg.current
      if (g && cur.current.giamChuyenDong) g.zoom(g.zoom())
    }
    fonts.addEventListener('loadingdone', lamMoi)
    return () => fonts.removeEventListener('loadingdone', lamMoi)
  }, [])

  const veNhan = useCallback((ctx: CanvasRenderingContext2D, globalScale: number) => {
    const { duLieu: d, trangThai: tt, fontChu: font, keCan: ke, width: w, height: h } = cur.current
    const now = performance.now()
    const tam = tt.hoverId ?? tt.tapTrungId
    const lienQuan = tam === null ? null : new Set([tam, ...(ke.get(tam) ?? [])])
    const heZoom = alphaNhanTheoZoom(globalScale)
    const coChu = CO_CHU_NHAN / globalScale
    const dem = doNhan.current
    if (dem.coChu !== coChu || dem.font !== font || dem.rong.size > 5000) {
      dem.coChu = coChu
      dem.font = font
      dem.rong = new Map()
    }
    // Margin in world units so a label whose node is just off-screen but whose text
    // reaches in still counts; anything farther cannot be visible.
    let x0 = -Infinity, x1 = Infinity, y0 = -Infinity, y1 = Infinity
    try {
      const tl = fg.current?.screen2GraphCoords(0, 0)
      const br = fg.current?.screen2GraphCoords(w, h)
      if (tl && br && Number.isFinite(tl.x + tl.y + br.x + br.y)) {
        const le = coChu * 50
        x0 = Math.min(tl.x, br.x) - le
        x1 = Math.max(tl.x, br.x) + le
        y0 = Math.min(tl.y, br.y) - le
        y1 = Math.max(tl.y, br.y) + le
      }
    } catch {
      // Camera not ready: draw every candidate.
    }
    // Canvas 2D cannot resolve `var()`: the family must be a real string or ctx.font
    // silently falls back to the browser default and labels balloon with zoom.
    let fontDat = ''
    const datFont = (f: string) => {
      if (f === fontDat) return
      fontDat = f
      ctx.font = f
    }
    const kieuChu = (hub: boolean) => `${hub ? '600 ' : ''}${coChu}px ${font}`
    const ungVien: UngVienNhan[] = []
    const heSoAlpha = new Map<string, number>()
    const cuaId = new Map<string, { ten: string; hub: boolean; x: number; y: number }>()
    for (const n of d.nodes as Node[]) {
      if (!coToaDo(n) || n.x < x0 || n.x > x1 || n.y < y0 || n.y > y1) continue
      const hub = d.kq.hubIds.has(n.id)
      const quanTam = lienQuan?.has(n.id) === true
      if (!hub && !quanTam && heZoom === 0) continue
      const f = kieuChu(hub)
      const khoa = `${f}|${n.ten}`
      let rong = dem.rong.get(khoa)
      if (rong === undefined) {
        datFont(f)
        rong = ctx.measureText(n.ten).width
        dem.rong.set(khoa, rong)
      }
      const y = n.y + banKinhNode(n.bac, globalScale) + KHOANG_CACH_NHAN
      const uuTien = (n.id === tam ? 3e6 : quanTam ? 2e6 : hub ? 1e6 : 0) + n.bac
      ungVien.push({ id: n.id, x: n.x - rong / 2, y, rong, cao: coChu, uuTien })
      heSoAlpha.set(n.id, hub || quanTam ? 1 : heZoom)
      cuaId.set(n.id, { ten: n.ten, hub, x: n.x, y })
    }
    const giu = chonNhan(ungVien)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'top'
    ctx.fillStyle = MAU_NHAN
    // Kept labels never overlap, so drawing order is free: group by font to write it twice at most.
    for (const hubLuot of [false, true]) {
      for (const u of ungVien) {
        const c = cuaId.get(u.id)!
        if (c.hub !== hubLuot || !giu.has(u.id)) continue
        datFont(kieuChu(hubLuot))
        ctx.globalAlpha = alphaCua(u.id, now) * (heSoAlpha.get(u.id) ?? 1)
        ctx.fillText(c.ten, c.x, c.y)
      }
    }
    ctx.globalAlpha = 1
  }, [alphaCua])

  // Stable accessor: force-graph rebuilds every link's photon list, restarting all
  // particles, whenever it changes identity. graphData changes rebuild them anyway.
  // Same stability argument: the camera is read through the ref at call time, never a dep.
  const beRongHatPx = useCallback((): number => beRongHat(fg.current?.zoom() ?? 1), [])
  const tocDoHatPx = useCallback((l: Link): number => {
    // The library replaces the ids with node objects once the layout starts.
    const a = l.source as Node | string
    const b = l.target as Node | string
    const doDai = typeof a === 'object' && typeof b === 'object' ? Math.hypot((b.x ?? 0) - (a.x ?? 0), (b.y ?? 0) - (a.y ?? 0)) : 1
    return tocDoHat(doDai, fg.current?.zoom() ?? 1)
  }, [])
  const soHat = useCallback(
    (l: Link): number => {
      const { duLieu: d, trangThai: tt } = cur.current
      return soHatCanh(l, giamChuyenDong, tt, d.kq)
    },
    [giamChuyenDong],
  )
  // The library sizes photon lists only on that rebuild, so a hover/focus move resizes
  // just the links touching the old or new centre; the rest keep their particles in flight.
  const tam = trangThai.hoverId ?? trangThai.tapTrungId
  const tamTruoc = useRef(tam)
  useEffect(() => {
    const truoc = tamTruoc.current
    tamTruoc.current = tam
    if (truoc === tam) return
    for (const l of duLieu.links as (Link & { __photons?: object[] })[]) {
      const a = idCuaDau(l.source)
      const b = idCuaDau(l.target)
      if (a !== truoc && b !== truoc && a !== tam && b !== tam) continue
      const n = soHat(l)
      if ((l.__photons?.length ?? 0) === n) continue
      if (n === 0) delete l.__photons
      else l.__photons = Array.from({ length: n }, () => ({}))
    }
  }, [tam, duLieu.links, soHat])

  // With reduced motion force-graph repaints only on needsRedraw; there is no public
  // refresh() and setZoom sets it, so re-applying the current zoom is the explicit request.
  useEffect(() => {
    const g = fg.current
    const k = giamChuyenDong ? g?.zoom() : undefined
    if (g && k !== undefined) g.zoom(k)
  }, [trangThai, sang, giamChuyenDong])

  const { onNodeClick, onBackgroundClick } = useBamNode(onBamNode, onBamDoiNode, onBamNen)

  // force-graph's onZoom cannot tell the user from a programmatic move, so user input is
  // caught on the way in. display:contents keeps the wrapper out of the layout.
  const vung = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = vung.current
    if (!el) return
    el.addEventListener('pointerdown', nguoiDungDiChuyen, { capture: true })
    el.addEventListener('wheel', nguoiDungDiChuyen, { capture: true, passive: true })
    return () => {
      el.removeEventListener('pointerdown', nguoiDungDiChuyen, { capture: true })
      el.removeEventListener('wheel', nguoiDungDiChuyen, { capture: true })
    }
  }, [nguoiDungDiChuyen])

  return (
    <div ref={vung} style={{ display: 'contents' }}>
    <ForceGraph2D<NodeDoThi, LinkDoThi>
      ref={fg}
      graphData={duLieu}
      width={width}
      height={height}
      // The radial backdrop is CSS on the wrapper; the canvas itself stays transparent.
      backgroundColor="rgba(0,0,0,0)"
      // Goes into float-tooltip's innerHTML, see thoatHtml. Do not drop the escape
      // without changing the tooltip content type too.
      nodeLabel={nhanTooltip}
      nodeVal={giaTriNode}
      nodeRelSize={NODE_REL_SIZE}
      nodeCanvasObjectMode={CHE_DO_THAY}
      nodeCanvasObject={veNode}
      nodePointerAreaPaint={veVungBam}
      linkCanvasObjectMode={CHE_DO_THAY}
      linkCanvasObject={veCanh}
      // 0 = straight; non-zero only for reverse pairs (duLieuDoThi), otherwise two
      // edges with the same coordinates draw as one line.
      linkCurvature={doCongCanh}
      linkDirectionalParticles={soHat}
      linkDirectionalParticleSpeed={tocDoHatPx}
      linkDirectionalParticleWidth={beRongHatPx}
      linkDirectionalParticleColor={mauHat}
      onRenderFramePost={veNhan}
      autoPauseRedraw={giamChuyenDong}
      enableNodeDrag
      onNodeDragEnd={(n) => {
        n.fx = undefined
        n.fy = undefined
      }}
      warmupTicks={giamChuyenDong ? TICK_TONG : 0}
      cooldownTicks={giamChuyenDong ? 0 : TICK_TONG}
      maxZoom={TRAN_ZOOM}
      onEngineTick={onEngineTick}
      onEngineStop={onEngineStop}
      onNodeClick={onNodeClick}
      onNodeHover={(n) => onHover(n?.id ?? null)}
      onBackgroundClick={onBackgroundClick}
    />
    </div>
  )
})

export default DoThiCanvas
