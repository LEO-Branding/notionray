import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { idCuaDau, type LinkDoThi, type NodeDoThi } from './duLieuDoThi'
import type { KetQuaCum } from './cumDoThi'
import { NGUONG_BAM_DOI_MS } from './rendererDoThi'
import type { TrangThaiNhin } from './rendererDoThi'

// Behaviour shared by the 2D and 3D renderers. No renderer library import here: both
// chunks reuse it, see doThiChunkIsolation.test.ts.

/** Directional particles per link: 0 under reduced motion, 3 around the focus, 2 across clusters. */
export function soHatCanh(
  l: { source?: unknown; target?: unknown; loai: LinkDoThi['loai'] },
  giamChuyenDong: boolean,
  trangThai: Pick<TrangThaiNhin, 'hoverId' | 'tapTrungId'>,
  kq: Pick<KetQuaCum, 'cumCua'>,
): number {
  if (giamChuyenDong) return 0
  const tam = trangThai.hoverId ?? trangThai.tapTrungId
  const a = idCuaDau(l.source)
  const b = idCuaDau(l.target)
  if (tam !== null && (a === tam || b === tam)) return 3
  if (l.loai === 'lienKet' && kq.cumCua.get(a) !== kq.cumCua.get(b)) return 2
  return 0
}

export function useBamNode(
  onBamNode: (id: string) => void,
  onBamDoiNode: (id: string) => void,
  onBamNen: () => void,
) {
  const bamCuoi = useRef<{ id: string; t: number } | null>(null)
  const onNodeClick = useCallback(
    (n: { id: string }) => {
      const now = Date.now()
      const truoc = bamCuoi.current
      // force-graph has no dblclick event, so a double click is two clicks close in time.
      if (truoc && truoc.id === n.id && now - truoc.t <= NGUONG_BAM_DOI_MS) {
        bamCuoi.current = null
        onBamDoiNode(n.id)
        return
      }
      bamCuoi.current = { id: n.id, t: now }
      onBamNode(n.id)
    },
    [onBamNode, onBamDoiNode],
  )
  const onBackgroundClick = useCallback(() => {
    const truoc = bamCuoi.current
    // The second click of a double click can miss the node on a stale hit canvas.
    if (truoc && Date.now() - truoc.t <= NGUONG_BAM_DOI_MS) return
    onBamNen()
  }, [onBamNen])
  return { onNodeClick, onBackgroundClick }
}

const TICK_ON_DINH = 60

/**
 * Pending fly-to state machine. A fly-to asked before the node has coordinates (just
 * revealed, first open) waits here. While the visible node set is settling, every camera
 * move waits for the engine to stop: kept nodes carry stale coordinates (local mode copies
 * them) and forceCenter then shifts the whole subgraph, so an immediate fly-to looks at
 * empty space. Without a pending fly-to the settled layout is fitted.
 *
 * `duKhung` is false while the frame is too small to fit into (not measured yet). With
 * reduced motion the engine stops on the first frame, before the size arrives, and a fit
 * at width 0 clamps the camera to minZoom: the fit waits for the size instead.
 *
 * `nhin` says what the camera is looking at: while a node is focused, a layout re-run caused
 * only by a data sync (`khoaNhin` unchanged: same mode, same local root, same filters) keeps
 * the camera where it is instead of refitting the whole graph.
 */
export function useChoBay(
  nodes: readonly NodeDoThi[],
  thuBay: (id: string) => boolean,
  vuaKhungMoDau: () => void,
  idTamHien: string | null = null,
  duKhung = true,
  nhin: { tapTrungId: string | null; khoaNhin: string } = { tapTrungId: null, khoaNhin: '' },
) {
  const choBay = useRef<string | null>(null)
  const choDung = useRef(true)
  const tick = useRef(0)
  const choKhung = useRef(false)
  const duKhungRef = useRef(duKhung)
  duKhungRef.current = duKhung
  // A search-revealed orphan is left out: dropping it again must not refit the whole graph.
  const khoaNode = useMemo(
    () => nodes.filter((n) => n.id !== idTamHien).map((n) => n.id).join('\n'),
    [nodes, idTamHien],
  )
  const tapTrungRef = useRef(nhin.tapTrungId)
  tapTrungRef.current = nhin.tapTrungId
  const khoaNhinTruoc = useRef(nhin.khoaNhin)
  const nodesRef = useRef(nodes)
  nodesRef.current = nodes
  // A fit made at tick 60 can be stale once the engine stops at tick 200.
  const khungTuTick = useRef(false)
  const giuCamera = useRef(false)
  const daChot = useRef(false)
  // Layout effect: runs before the parent's passive effect that may ask for a fly-to.
  useLayoutEffect(() => {
    choDung.current = true
    tick.current = 0
    khungTuTick.current = false
    const tam = tapTrungRef.current
    // Before the first settle there is no fitted camera to keep.
    giuCamera.current = daChot.current && tam !== null
      && khoaNhinTruoc.current === nhin.khoaNhin
      && nodesRef.current.some((n) => n.id === tam)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a node-set change re-arms
  }, [khoaNode])
  useLayoutEffect(() => { khoaNhinTruoc.current = nhin.khoaNhin })
  // A revealed orphan has no links and is pushed outward while the engine re-heats, so a
  // fly-to at its seed position would land on empty space. Un-revealing re-arms nothing.
  useLayoutEffect(() => {
    if (idTamHien === null) return
    choDung.current = true
    tick.current = 0
  }, [idTamHien])
  const fit = useRef(vuaKhungMoDau)
  fit.current = vuaKhungMoDau

  const bayChoDoi = useCallback(() => {
    if (choBay.current !== null && thuBay(choBay.current)) choBay.current = null
  }, [thuBay])
  const bayToi = useCallback(
    (id: string) => {
      khungTuTick.current = false
      choBay.current = !choDung.current && thuBay(id) ? null : id
    },
    [thuBay],
  )
  const chotLayout = useCallback((tuTick: boolean) => {
    choDung.current = false
    daChot.current = true
    const giuLai = giuCamera.current
    giuCamera.current = false
    const id = choBay.current
    choBay.current = null
    if (id !== null && thuBay(id)) return
    if (giuLai) return
    if (!duKhungRef.current) {
      choKhung.current = true
      return
    }
    fit.current()
    khungTuTick.current = tuTick
  }, [thuBay])
  useEffect(() => {
    if (!duKhung || !choKhung.current) return
    choKhung.current = false
    fit.current()
  }, [duKhung])
  const onEngineTick = useCallback(() => {
    if (!choDung.current) {
      bayChoDoi()
      return
    }
    // cooldownTicks is 200 (about 3.3 s at 60 Hz); the layout is close enough after 60
    // ticks, and waiting for the engine to stop makes the camera feel stuck.
    tick.current += 1
    if (tick.current >= TICK_ON_DINH) chotLayout(true)
  }, [bayChoDoi, chotLayout])
  const onEngineStop = useCallback(() => {
    if (choDung.current) {
      chotLayout(false)
      return
    }
    // Drift after the tick-60 fit: refit once at the end unless the camera was sent somewhere.
    if (khungTuTick.current && choBay.current === null && duKhungRef.current) fit.current()
    khungTuTick.current = false
    bayChoDoi()
  }, [bayChoDoi, chotLayout])
  // Only a queued fly-to: one already handed to thuBay is a running tween, left alone.
  const huyBay = useCallback(() => {
    choBay.current = null
  }, [])
  // The user's own pan/zoom/orbit/drag: the end-of-layout refit must not undo it.
  const nguoiDungDiChuyen = useCallback(() => { khungTuTick.current = false }, [])
  return { bayToi, huyBay, onEngineTick, onEngineStop, nguoiDungDiChuyen }
}
