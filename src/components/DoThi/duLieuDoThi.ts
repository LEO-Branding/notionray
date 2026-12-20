import type { CategoryMeta, PageMeta } from '../../collab/workspace'
import { t } from '../../i18n/dich'
import { getPageCategoryIds } from '../../utils/pageTree'

// Dữ liệu đồ thị. Hàm THUẦN, 0 React — mọi thứ lấy
// từ workspace doc đã có ở App, không mở doc trang nào.

export interface NodeDoThi {
  id: string
  ten: string
  /** Vị trí trong `categories` (đã sắp theo order) của nhóm GỐC nhánh, như tab sidebar —
   *  null khi không nhóm hoặc nhóm không còn. Chỉ là chỉ số để tô màu, không phải id. */
  nhomIndex: number | null
  /** Số cạnh `lienKet` vào + ra — cỡ node. Cạnh cha–con KHÔNG tính. */
  bac: number
  /** Count of `lienKet` edges into / out of the node: lienKet only, like `bac`. */
  bacVao: number
  bacRa: number
  /** No edge of ANY kind in the returned `links`, so a workspace with only a parent–child
   *  tree has no orphans once parent–child edges are on. */
  moCoi: boolean
}
export type LoaiCanh = 'lienKet' | 'chaCon'
export interface LinkDoThi {
  source: string
  target: string
  loai: LoaiCanh
  /** Độ cong đưa thẳng xuống `linkCurvature` của thư viện. 0 = đường thẳng.
   *  Khác 0 chỉ khi tồn tại cạnh NGƯỢC CHIỀU giữa cùng hai node — xem
   *  DO_CONG_CAP_NGUOC. */
  cong: number
}
export interface DuLieuDoThi {
  nodes: NodeDoThi[]
  links: LinkDoThi[]
}
export interface TuyChonDuLieuDoThi {
  canhChaCon: boolean
}

/** Curvature of an edge that has a reverse twin: enough to separate the two lines at
 *  typical node spacing without bowing far from the straight path. */
export const DO_CONG_CAP_NGUOC = 0.25

/** Luôn trả mảng và object MỚI: react-force-graph-2d mutate `link.source` /
 *  `link.target` từ id thành object node khi chạy lực — trả lại cùng object là
 *  lần render sau nhận dữ liệu đã bị sửa. */
export function dungDuLieuDoThi(
  pages: readonly PageMeta[],
  categories: readonly CategoryMeta[],
  tuyChon: TuyChonDuLieuDoThi,
): DuLieuDoThi {
  const song = pages.filter((p) => p.deletedAt === undefined)
  const idSong = new Set(song.map((p) => p.id))
  const nhomIndexCua = new Map(categories.map((c, i) => [c.id, i] as const))
  // Same rule and same live-page list as the sidebar tabs: a child takes its branch
  // root's group, so the graph colours a page with the tab it is listed under.
  const nhomCua = getPageCategoryIds(song)
  const bac = new Map<string, number>(song.map((p) => [p.id, 0]))
  const bacVao = new Map<string, number>(song.map((p) => [p.id, 0]))
  const bacRa = new Map<string, number>(song.map((p) => [p.id, 0]))
  const links: LinkDoThi[] = []
  for (const p of song) {
    // Gộp trùng theo ĐÍCH trong cùng trang nguồn; bỏ tự trỏ, bỏ đích không
    // tồn tại / đã xoá mềm (chỉ mục giữ id trang xoá mềm để khôi phục).
    const daThay = new Set<string>()
    for (const dich of p.lienKet ?? []) {
      if (dich === p.id || !idSong.has(dich) || daThay.has(dich)) continue
      daThay.add(dich)
      links.push({ source: p.id, target: dich, loai: 'lienKet', cong: 0 })
      bac.set(p.id, (bac.get(p.id) ?? 0) + 1)
      bac.set(dich, (bac.get(dich) ?? 0) + 1)
      bacRa.set(p.id, (bacRa.get(p.id) ?? 0) + 1)
      bacVao.set(dich, (bacVao.get(dich) ?? 0) + 1)
    }
  }
  if (tuyChon.canhChaCon) {
    for (const p of song) {
      if (p.parentId !== undefined && idSong.has(p.parentId))
        links.push({ source: p.parentId, target: p.id, loai: 'chaCon', cong: 0 })
    }
  }
  // A reverse pair (A→B and B→A) drawn straight lies on the same pixels and reads as
  // one link. Curving BOTH by the same positive value separates them: the library
  // bends relative to source→target, so opposite edges bow to opposite sides. Every
  // edge kind counts (lienKet and chaCon), the overlap is geometric, not semantic.
  // LIMIT: two SAME-direction edges of different kinds (a→b both lienKet and chaCon)
  // still overlap; dash and colour tell them apart, and chaCon edges only show when
  // switched on.
  const khoaCanh = (tu: string, den: string) => JSON.stringify([tu, den])
  const coCanh = new Set(links.map((l) => khoaCanh(l.source, l.target)))
  for (const l of links) if (coCanh.has(khoaCanh(l.target, l.source))) l.cong = DO_CONG_CAP_NGUOC
  const coCanhNoi = new Set<string>()
  for (const l of links) {
    coCanhNoi.add(l.source)
    coCanhNoi.add(l.target)
  }
  const nodes: NodeDoThi[] = song.map((p) => {
    const nhomId = nhomCua.get(p.id) ?? null
    return {
      id: p.id,
      ten: p.title === '' ? t('khung.doThi.khongTen') : p.title,
      nhomIndex: nhomId === null ? null : (nhomIndexCua.get(nhomId) ?? null),
      bac: bac.get(p.id) ?? 0,
      bacVao: bacVao.get(p.id) ?? 0,
      bacRa: bacRa.get(p.id) ?? 0,
      moCoi: !coCanhNoi.has(p.id),
    }
  })
  return { nodes, links }
}

// force-graph replaces `source`/`target` ids with node objects once the simulation runs.
export const idCuaDau = (x: unknown): string =>
  typeof x === 'object' && x !== null ? (x as { id: string }).id : String(x)

/** Undirected adjacency sets. Accepts links the library already mutated (endpoints are node objects). */
export function keCanCua(links: readonly LinkDoThi[]): Map<string, Set<string>> {
  const ke = new Map<string, Set<string>>()
  const them = (tu: string, den: string) => {
    let s = ke.get(tu)
    if (!s) ke.set(tu, (s = new Set()))
    s.add(den)
  }
  for (const l of links) {
    const a = idCuaDau(l.source)
    const b = idCuaDau(l.target)
    them(a, b)
    them(b, a)
  }
  return ke
}

/** Subgraph around `gocId`: two-way BFS up to `doSau` steps over the existing edges.
 *  Returns NEW nodes/links because the library mutates them. */
export function locCucBo(duLieu: DuLieuDoThi, gocId: string, doSau: 1 | 2): DuLieuDoThi {
  if (!duLieu.nodes.some((n) => n.id === gocId)) return { nodes: [], links: [] }
  const ke = keCanCua(duLieu.links)
  const giu = new Set([gocId])
  let bienHienTai = [gocId]
  for (let d = 0; d < doSau; d++) {
    const tiep: string[] = []
    for (const id of bienHienTai)
      for (const lang of ke.get(id) ?? [])
        if (!giu.has(lang)) {
          giu.add(lang)
          tiep.push(lang)
        }
    bienHienTai = tiep
  }
  return {
    nodes: duLieu.nodes.filter((n) => giu.has(n.id)).map((n) => ({ ...n })),
    links: duLieu.links
      .filter((l) => giu.has(idCuaDau(l.source)) && giu.has(idCuaDau(l.target)))
      .map((l) => ({ ...l, source: idCuaDau(l.source), target: idCuaDau(l.target) })),
  }
}

/** Thoát HTML cho chuỗi đi vào tooltip của react-force-graph-2d: thư viện
 *  chuyển `nodeLabel` xuống float-tooltip, nơi gọi `tooltipEl.html(content)`
 *  — là innerHTML, KHÔNG phải textContent. Tiêu đề trang là dữ liệu ngoài
 *  (API agent `POST /pages`, nhập JSON, máy khác đồng bộ) nên chuỗi thô ở đó
 *  vừa làm tiêu đề chứa `<` hiện cụt, vừa là lỗ chèn HTML trên chính origin
 *  đang giữ khoá sync. Thoát `&` TRƯỚC để không nhân đôi các thực thể sau. */
export function thoatHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}
