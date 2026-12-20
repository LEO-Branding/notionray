import type { KetQuaCum } from './cumDoThi'
import type { LinkDoThi, NodeDoThi } from './duLieuDoThi'

// Types only: the 2D and 3D renderers implement this same contract, so view state
// (hover, focus, isolate) lives above them and survives a swap.
// No renderer library import here, see doThiChunkIsolation.test.ts.

/** View state owned above the renderers, so it survives a 2D/3D swap. */
export interface TrangThaiNhin {
  hoverId: string | null
  tapTrungId: string | null
  cumCoLap: number | null
}

/** Mutation ownership. Nodes are shared across derives on purpose: the force library
 *  writes x/y/vx/vy/fx/fy onto them (3D also z/vz/fz), and keeping those objects is what
 *  lets positions survive a filter or mode change, so a renderer must not clone or
 *  replace them. Across a 2D↔3D switch only 3D→2D keeps the layout: 2D reads x/y and
 *  ignores z, while a node 3D receives without z is re-seeded on all three axes
 *  (d3-force-3d treats any missing coordinate as unplaced).
 *  Links are fresh copies with string ids on every derive; the renderer may mutate them
 *  (force libraries swap endpoint ids for node objects in place). Callers must never
 *  rely on link endpoints staying strings: read them through `idCuaDau`. */
export interface DuLieuDoThiHienThi { nodes: NodeDoThi[]; links: LinkDoThi[]; kq: KetQuaCum; idTamHien?: string | null
  /** Changes when the view itself changes (mode, local root, filters), not on a data sync;
   *  a sync alone must not refit the camera while a node is focused. */
  khoaNhin?: string }

export interface RendererDoThiProps {
  duLieu: DuLieuDoThiHienThi
  trangThai: TrangThaiNhin
  /** Resolved --sans family string; Canvas 2D cannot resolve `var()`. */
  fontChu: string
  giamChuyenDong: boolean
  width: number
  height: number
  onHover: (id: string | null) => void
  /** Click event order, which a renderer must reproduce because force libraries have no
   *  dblclick: first click → onBamNode (the caller focuses at once but defers its camera
   *  move by NGUONG_BAM_DOI_MS); a second click on the same node within
   *  NGUONG_BAM_DOI_MS → onBamDoiNode instead of a second onBamNode (the caller cancels
   *  the pending move and opens the page). A background click within NGUONG_BAM_DOI_MS
   *  of a node click is dropped, not reported as onBamNen: the second click of a double
   *  click can miss the node on a stale hit canvas and must not clear focus. Esc and a
   *  reported background click also cancel the pending move, so the camera never flies
   *  to a node that was just un-focused. */
  onBamNode: (id: string) => void
  onBamDoiNode: (id: string) => void
  onBamNen: () => void
}

export interface DieuKhienCamera {
  bayToi(id: string): void
  /** Drops a fly-to still queued (waiting for layout); one already running is untouched. */
  huyBay(): void
  phong(heSo: number): void
  vuaKhung(): void
}

export const NGUONG_BAM_DOI_MS = 350
export const THOI_GIAN_BAY_MS = 800
export const THOI_GIAN_MO_DAU_MS = 600
