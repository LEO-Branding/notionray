// Hằng số hình học của đồ thị. Tách khỏi DoThiCanvas.tsx vì đó là file
// component (named export ngoài component làm hỏng fast refresh) và vì tầng vẽ
// chỉ nên còn phần nối props sang thư viện.
// KHÔNG import react-force-graph ở đây — xem doThiChunkIsolation.test.ts.

/** Bán kính vẽ node của thư viện = nodeRelSize * sqrt(nodeVal). Truyền TƯỜNG
 *  MINH xuống `nodeRelSize` thay vì dựa vào mặc định 4: lệch nhãn tính từ hằng
 *  số này, nên một bản nâng cấp đổi mặc định sẽ đẩy nhãn ra khỏi node im lặng. */
export const NODE_REL_SIZE = 4
/** Khe giữa mép node và đỉnh chữ, đơn vị toạ độ ĐỒ THỊ (co giãn theo zoom). */
export const KHOANG_CACH_NHAN = 2
/** Cỡ chữ nhãn tính bằng px MÀN HÌNH: chỗ vẽ chia cho globalScale nên chữ giữ
 *  nguyên 12px ở mọi mức zoom. `PADDING_FIT` dựa vào chính con số này. */
export const CO_CHU_NHAN = 12
/** Dưới mức zoom này thì không vẽ nhãn (chữ chồng nhau, đọc không ra) — tooltip
 *  hover lo phần đó. Trần zoom BẮT BUỘC lớn hơn ngưỡng này, nếu không kho nhỏ
 *  phóng hết cỡ vẫn không hiện tên trang nào. */
export const NGUONG_VE_NHAN = 1.4
/** Zoom ceiling. Without it `zoomToFit` zooms a two-page store to scale ~16 and pushes
 *  labels past the bottom edge. 4× is a design choice: large enough to read labels,
 *  small enough that the label overhang beyond the bbox fits inside PADDING_FIT. */
export const TRAN_ZOOM = 4
/** Zoom above which nodes stop growing on screen. Radii are world units, so a small
 *  local graph fitted at TRAN_ZOOM would turn nodes into 80–180 px discs that merge into
 *  one glow. Freezing the on-screen size (rather than clipping each radius) keeps the
 *  hub/leaf ratio at every zoom. */
export const ZOOM_NGUNG_PHONG_NODE = 1.5
/** Absolute ceiling on a node's ON-SCREEN radius, in px, for very high-degree hubs. */
export const TRAN_BAN_KINH_PX = 36

/** World radius used for the disc, the hit area and the label offset alike, so the
 *  three never drift apart. Up to ZOOM_NGUNG_PHONG_NODE it is the plain rule. */
export function banKinhNode(bac: number, globalScale: number): number {
  const r = NODE_REL_SIZE * Math.sqrt(1 + bac) * Math.min(1, ZOOM_NGUNG_PHONG_NODE / globalScale)
  return Math.min(r, TRAN_BAN_KINH_PX / globalScale)
}

/** Floor for the `zoomToFit` padding so the graph never touches the frame edge. */
export const PADDING_FIT_TOI_THIEU = 24

/** `zoomToFit` padding in screen px.
 *
 *  Node radii are NOT added: force-graph's `getGraphBbox` already spans
 *  `node.x ± r` with `r = sqrt(nodeVal) * nodeRelSize`. Adding them again counts them
 *  twice and shrinks the graph most on the densest stores (over 100 px per side with a
 *  degree-30 node; a tall narrow frame can even end up with a negative width).
 *
 *  Only labels overhang the bbox: the `KHOANG_CACH_NHAN` gap (graph units, so scaled by
 *  zoom) plus the text height (fixed px), taken at the zoom ceiling because a fit never
 *  exceeds it. With a ceiling of 4 that is 20 px, under the floor; the formula stays so
 *  that raising the ceiling cannot silently clip labels. */
export const PADDING_FIT = Math.max(
  PADDING_FIT_TOI_THIEU,
  KHOANG_CACH_NHAN * TRAN_ZOOM + CO_CHU_NHAN,
)

/** A frame at most twice PADDING_FIT wide or tall leaves no room to fit into: zoomToFit
 *  computes a zoom of 0 or less there, and the library clamps it to minZoom. */
export function duChoVuaKhung(width: number, height: number): boolean {
  return width > 2 * PADDING_FIT && height > 2 * PADDING_FIT
}

/** Particle DIAMETER in px on SCREEN. The library draws radius `width / 2 / sqrt(scale)`
 *  in world units, so the accessor returns `BE_RONG_HAT_PX / sqrt(zoom)` to keep it constant. */
export const BE_RONG_HAT_PX = 2.2
/** Particle speed in screen px per frame. The library advances a particle by a fraction of
 *  the link length per frame, so the accessor divides by link length and zoom. */
export const V_HAT_PX_MOI_KHUNG = 0.5
const TOC_DO_HAT_MIN = 0.001
const TOC_DO_HAT_MAX = 0.05

/** Zoom 0, NaN or a missing camera must not turn into Infinity inside a draw callback. */
const zoomHopLe = (zoom: number): number => (Number.isFinite(zoom) && zoom > 0 ? zoom : 1)

export function beRongHat(zoom: number): number {
  return BE_RONG_HAT_PX / Math.sqrt(zoomHopLe(zoom))
}

/** `doDai` is the link length in world units; 0 or not finite (endpoints not yet resolved) counts as 1. */
export function tocDoHat(doDai: number, zoom: number): number {
  const d = Number.isFinite(doDai) ? Math.max(doDai, 1) : 1
  const t = V_HAT_PX_MOI_KHUNG / (d * zoomHopLe(zoom))
  return Math.min(TOC_DO_HAT_MAX, Math.max(TOC_DO_HAT_MIN, t))
}
