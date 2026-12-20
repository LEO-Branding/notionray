import Graph from 'graphology'
import { t } from '../../i18n/dich'
import louvain from 'graphology-communities-louvain'
import type { CategoryMeta } from '../../collab/workspace'
import { MAU_CUM, MAU_MO_COI, MAU_TRUNG_TINH, SO_MAU_CUM } from './bangMauDoThi'
import { idCuaDau, type DuLieuDoThi, type NodeDoThi } from './duLieuDoThi'

export type CheDoCum = 'tuDong' | 'nhom'
export interface CumDoThi { index: number; ten: string; mau: string; soTrang: number; hubId: string }
export interface KetQuaCum {
  /** nodeId → index in `cum`; a page in no cluster is absent. */
  cumCua: ReadonlyMap<string, number>
  /** Sorted by soTrang descending; ties break on the smallest member id. */
  cum: readonly CumDoThi[]
  /** One hub per cluster: in auto mode only clusters with their own colour (index < 8),
   *  in group mode every group that has pages. */
  hubIds: ReadonlySet<string>
  /** Decides the colour of a page absent from `cumCua`, see mauCuaNode. */
  cheDoCum: CheDoCum
}
export interface DongChuGiai { khoa: string; ten: string; mau: string; soTrang: number; index: number | null }

const SEED = 0x5eed

// Louvain defaults to Math.random: the same data would give different clusters/colours on each open.
function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const mauTheoIndex = (i: number): string => (i < SO_MAU_CUM ? MAU_CUM[i] : MAU_TRUNG_TINH)

// Hub = highest degree; ties break on title alphabetically, then id, so the result is stable.
function chonHub(thanhVien: readonly NodeDoThi[]): NodeDoThi {
  return thanhVien.reduce((tot, n) => {
    if (n.bac !== tot.bac) return n.bac > tot.bac ? n : tot
    const c = n.ten.localeCompare(tot.ten, 'vi')
    if (c !== 0) return c < 0 ? n : tot
    return n.id < tot.id ? n : tot
  })
}

function dongGoi(
  cheDoCum: CheDoCum,
  nhomTv: readonly (readonly NodeDoThi[])[],
  tenCum: (index: number, hub: NodeDoThi) => string,
  mauCum: (index: number) => string,
): KetQuaCum {
  const cumCua = new Map<string, number>()
  const cum: CumDoThi[] = nhomTv.map((tv, index) => {
    const hub = chonHub(tv)
    for (const n of tv) cumCua.set(n.id, index)
    return { index, ten: tenCum(index, hub), mau: mauCum(index), soTrang: tv.length, hubId: hub.id }
  })
  const hubIds = new Set(
    cum.filter((c) => cheDoCum === 'nhom' || c.index < SO_MAU_CUM).map((c) => c.hubId),
  )
  return { cumCua, cum, hubIds, cheDoCum }
}

export function tinhCumTuDong(duLieu: DuLieuDoThi): KetQuaCum {
  const g = new Graph({ type: 'undirected', multi: false })
  const theoId = new Map(duLieu.nodes.map((n) => [n.id, n] as const))
  // lienKet edges only: parent–child edges are tree structure, not meaning.
  // The renderer may already have swapped endpoints for node objects.
  const canh = new Map<string, readonly [string, string]>()
  for (const l of duLieu.links) {
    const a = idCuaDau(l.source)
    const b = idCuaDau(l.target)
    if (l.loai !== 'lienKet' || a === b) continue
    if (!theoId.has(a) || !theoId.has(b)) continue
    const cap = a < b ? ([a, b] as const) : ([b, a] as const)
    canh.set(`${cap[0]}\n${cap[1]}`, cap)
  }
  // Louvain's result depends on insertion order, and page order follows Y.Map iteration,
  // which differs between clients: a canonical order keeps clusters and colours the
  // same on every device, the seed alone does not.
  const sapCanh = [...canh.entries()].sort((x, y) => (x[0] < y[0] ? -1 : 1)).map(([, c]) => c)
  for (const id of [...new Set(sapCanh.flat())].sort()) g.addNode(id)
  for (const [a, b] of sapCanh) g.addEdge(a, b)
  if (g.order === 0) return { cumCua: new Map(), cum: [], hubIds: new Set(), cheDoCum: 'tuDong' }
  const phan = louvain(g, { rng: mulberry32(SEED), resolution: 1 })
  const nhomTheoSo = new Map<number, NodeDoThi[]>()
  for (const [id, c] of Object.entries(phan)) {
    const tv = nhomTheoSo.get(c)
    const n = theoId.get(id)!
    if (tv) tv.push(n)
    else nhomTheoSo.set(c, [n])
  }
  const minId = (tv: readonly NodeDoThi[]) => tv.reduce((m, n) => (n.id < m ? n.id : m), tv[0].id)
  const sapXep = [...nhomTheoSo.values()].sort(
    (a, b) => b.length - a.length || (minId(a) < minId(b) ? -1 : 1),
  )
  return dongGoi('tuDong', sapXep, (_i, hub) => hub.ten, mauTheoIndex)
}

export function tinhCumTheoNhom(nodes: readonly NodeDoThi[], categories: readonly CategoryMeta[]): KetQuaCum {
  const tv: NodeDoThi[][] = categories.map(() => [])
  for (const n of nodes) if (n.nhomIndex !== null && tv[n.nhomIndex]) tv[n.nhomIndex].push(n)
  // An empty group has no cluster; keep the original group index so colours do not shift when another group is empty.
  const coTv = tv.map((m, i) => ({ m, i })).filter((x) => x.m.length > 0)
  return dongGoi(
    'nhom',
    coTv.map((x) => x.m),
    (k) => categories[coTv[k].i].name,
    (k) => MAU_CUM[coTv[k].i % SO_MAU_CUM],
  )
}

export function mauCuaNode(kq: KetQuaCum, node: Pick<NodeDoThi, 'id' | 'moCoi'>): string {
  const i = kq.cumCua.get(node.id)
  if (i !== undefined) return kq.cum[i].mau
  // The orphan colour follows `moCoi`, the same definition the legend counts and the
  // orphan toggle hides: a page joined only by parent–child edges has no automatic
  // cluster yet is not an orphan. Category mode: an uncategorised page is neutral.
  return kq.cheDoCum === 'tuDong' && node.moCoi ? MAU_MO_COI : MAU_TRUNG_TINH
}

export function dongChuGiai(kq: KetQuaCum): DongChuGiai[] {
  // Group mode: colours cycle, so every group has its own colour on the graph; merging
  // them into an "other small clusters" row would make the legend name the wrong colour.
  if (kq.cheDoCum === 'nhom')
    return kq.cum.map((c) => ({ khoa: String(c.index), ten: c.ten, mau: c.mau, soTrang: c.soTrang, index: c.index }))
  const dong = kq.cum.slice(0, SO_MAU_CUM).map((c) => ({
    khoa: String(c.index), ten: c.ten, mau: c.mau, soTrang: c.soTrang, index: c.index as number | null,
  }))
  const du = kq.cum.slice(SO_MAU_CUM)
  if (du.length > 0)
    dong.push({ khoa: 'khac', ten: t('khung.doThi.cumKhac'), mau: MAU_TRUNG_TINH, soTrang: du.reduce((s, c) => s + c.soTrang, 0), index: null })
  return dong
}
