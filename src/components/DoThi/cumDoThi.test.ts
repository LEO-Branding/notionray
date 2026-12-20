import { describe, expect, it } from 'vitest'
import type { CategoryMeta } from '../../collab/workspace'
import { MAU_CUM, MAU_MO_COI, MAU_TRUNG_TINH } from './bangMauDoThi'
import { dongChuGiai, mauCuaNode, tinhCumTheoNhom, tinhCumTuDong } from './cumDoThi'
import type { DuLieuDoThi, LinkDoThi, NodeDoThi } from './duLieuDoThi'

const node = (id: string, them: Partial<NodeDoThi> = {}): NodeDoThi =>
  ({ id, ten: `Trang ${id}`, nhomIndex: null, bac: 0, bacVao: 0, bacRa: 0, moCoi: false, ...them })
const lk = (source: string, target: string, loai: LinkDoThi['loai'] = 'lienKet'): LinkDoThi =>
  ({ source, target, loai, cong: 0 })

// Dựng dữ liệu từ danh sách cạnh; bac (lienKet) và moCoi (mọi cạnh) như dungDuLieuDoThi.
function dung(ids: string[], links: LinkDoThi[]): DuLieuDoThi {
  const bac = new Map(ids.map((i) => [i, 0]))
  const noi = new Set(links.flatMap((l) => [l.source, l.target]))
  for (const l of links) {
    if (l.loai !== 'lienKet') continue
    bac.set(l.source, (bac.get(l.source) ?? 0) + 1)
    bac.set(l.target, (bac.get(l.target) ?? 0) + 1)
  }
  return { nodes: ids.map((i) => node(i, { bac: bac.get(i) ?? 0, moCoi: !noi.has(i) })), links }
}
const tamGiac = (a: string, b: string, c: string) => [lk(a, b), lk(b, c), lk(c, a)]
const cap = (n: number) => {
  const ids: string[] = []
  const links: LinkDoThi[] = []
  for (let i = 0; i < n; i++) {
    const a = `p${String(i).padStart(2, '0')}a`
    const b = `p${String(i).padStart(2, '0')}b`
    ids.push(a, b)
    links.push(lk(a, b))
  }
  return dung(ids, links)
}

describe('tinhCumTuDong', () => {
  it('cùng dữ liệu → cùng kết quả', () => {
    // Dense ambiguous graph: unseeded Louvain visits nodes in random order and splits it differently across runs.
    const n = 80
    const ids = Array.from({ length: n }, (_, i) => `n${String(i).padStart(2, '0')}`)
    const links: LinkDoThi[] = []
    for (let i = 0; i < n; i++) {
      for (const k of [1, 2, 7, 13]) {
        if (i !== (i + k) % n) links.push(lk(ids[i], ids[(i + k) % n]))
      }
    }
    const d = dung(ids, links)
    const dau = tinhCumTuDong(d)
    for (let lan = 0; lan < 20; lan++) expect(tinhCumTuDong(d)).toEqual(dau)
  })

  it('thứ tự trang/cạnh khác nhau (mỗi máy duyệt Y.Map một kiểu) → cùng cụm, cùng màu', () => {
    const n = 80
    const ids = Array.from({ length: n }, (_, i) => `n${String(i).padStart(2, '0')}`)
    const links: LinkDoThi[] = []
    for (let i = 0; i < n; i++) {
      for (const k of [1, 2, 7, 13]) links.push(lk(ids[i], ids[(i + k) % n]))
    }
    const d = dung(ids, links)
    const tomTat = (kq: ReturnType<typeof tinhCumTuDong>) => ({
      cumCua: [...kq.cumCua].sort((a, b) => (a[0] < b[0] ? -1 : 1)),
      cum: kq.cum,
    })
    const goc = tomTat(tinhCumTuDong(d))
    let s = 7
    const ngauNhien = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648)
    const tron = <T,>(xs: readonly T[]) => {
      const r = [...xs]
      for (let i = r.length - 1; i > 0; i--) {
        const j = Math.floor(ngauNhien() * (i + 1))
        ;[r[i], r[j]] = [r[j], r[i]]
      }
      return r
    }
    for (let lan = 0; lan < 5; lan++) {
      // Shuffled order, and a reciprocal link may arrive with its endpoints swapped.
      const linksTron = tron(d.links).map((l, i) => (i % 3 === 0 ? { ...l, source: l.target, target: l.source } : l))
      expect(tomTat(tinhCumTuDong({ nodes: tron(d.nodes), links: linksTron }))).toEqual(goc)
    }
  })

  it('hai tam giác rời → hai cụm', () => {
    const kq = tinhCumTuDong(dung(['a', 'b', 'c', 'd', 'e', 'f'], [...tamGiac('a', 'b', 'c'), ...tamGiac('d', 'e', 'f')]))
    expect(kq.cum.length).toBe(2)
    expect(kq.cumCua.get('a')).not.toBe(kq.cumCua.get('d'))
    expect(kq.cumCua.get('a')).toBe(kq.cumCua.get('b'))
  })

  it('tên cụm = trang bậc cao nhất, hoà thì theo chữ cái', () => {
    const d = dung(['a', 'b', 'c', 'h'], [lk('h', 'a'), lk('h', 'b'), lk('h', 'c')])
    d.nodes.find((n) => n.id === 'h')!.ten = 'Trung tâm'
    const kq = tinhCumTuDong(d)
    expect(kq.cum[0].ten).toBe('Trung tâm')
    expect(kq.cum[0].hubId).toBe('h')

    const hoa = tinhCumTuDong(dung(['x', 'y'], [lk('x', 'y')]))
    expect(hoa.cum[0].ten).toBe('Trang x')
  })

  it('màu theo cỡ cụm', () => {
    const kq = tinhCumTuDong(dung(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'], [
      ...tamGiac('a', 'b', 'c'), lk('c', 'd'), lk('d', 'a'), lk('e', 'f'),
    ]))
    expect(kq.cum[0].soTrang).toBeGreaterThan(kq.cum[1].soTrang)
    expect(kq.cum[0].mau).toBe('#e6c34a')
    expect(kq.cum[1].mau).toBe('#e8964a')
  })

  it('cụm thứ 9 trở đi màu trung tính', () => {
    const kq = tinhCumTuDong(cap(9))
    expect(kq.cum.length).toBe(9)
    expect(kq.cum[8].mau).toBe(MAU_TRUNG_TINH)
    expect(kq.hubIds.size).toBe(8)
  })

  it('mồ côi không có cụm', () => {
    const d = dung(['a', 'b', 'o'], [lk('a', 'b')])
    const kq = tinhCumTuDong(d)
    expect(kq.cumCua.has('o')).toBe(false)
    expect(mauCuaNode(kq, d.nodes[2])).toBe(MAU_MO_COI)
    expect(mauCuaNode(kq, d.nodes[0])).toBe('#e6c34a')
  })

  it('chỉ có cạnh cha–con (không mồ côi, không cụm) → trung tính, không mang màu mồ côi', () => {
    // moCoi counts parent–child edges once they are shown; clusters never do.
    const d = dung(['a', 'b', 'c'], [lk('a', 'b'), lk('a', 'c', 'chaCon')])
    const kq = tinhCumTuDong(d)
    expect(d.nodes[2].moCoi).toBe(false)
    expect(kq.cumCua.has('c')).toBe(false)
    expect(mauCuaNode(kq, d.nodes[2])).toBe(MAU_TRUNG_TINH)
  })

  it('cạnh cha–con không đổi cụm', () => {
    const ids = ['a', 'b', 'c', 'd', 'e', 'f']
    const goc = [...tamGiac('a', 'b', 'c'), ...tamGiac('d', 'e', 'f')]
    const them = [...goc, lk('a', 'd', 'chaCon'), lk('b', 'e', 'chaCon')]
    expect(tinhCumTuDong(dung(ids, them)).cumCua).toEqual(tinhCumTuDong(dung(ids, goc)).cumCua)
  })
})

describe('dongChuGiai', () => {
  it('dongChuGiai gộp phần dư', () => {
    const kq = tinhCumTuDong(cap(10))
    const dong = dongChuGiai(kq)
    expect(dong.length).toBe(9)
    expect(dong[8]).toMatchObject({ ten: 'Cụm nhỏ khác', index: null, soTrang: 4 })
    expect(dongChuGiai(tinhCumTuDong(cap(3))).length).toBe(3)
  })
})

describe('tinhCumTheoNhom', () => {
  const nhom: CategoryMeta[] = [{ id: 'c1', name: 'Blog', order: 0 }, { id: 'c2', name: 'Học', order: 1 }]
  it('chế độ nhóm', () => {
    const nodes = [
      node('a', { nhomIndex: 0, bac: 1 }), node('b', { nhomIndex: 0, bac: 3 }),
      node('c', { nhomIndex: 1 }), node('z'),
    ]
    const kq = tinhCumTheoNhom(nodes, nhom)
    expect(kq.cum[0].mau).toBe('#e6c34a')
    expect(kq.cum[1].mau).toBe('#e8964a')
    expect(kq.cum[0]).toMatchObject({ ten: 'Blog', soTrang: 2, hubId: 'b' })
    expect(kq.hubIds).toEqual(new Set(['b', 'c']))
    expect(mauCuaNode(kq, nodes[3])).toBe(MAU_TRUNG_TINH)
    expect(kq.cumCua.has('z')).toBe(false)
  })

  it('chú giải nhóm: 9+ nhóm → mỗi nhóm một dòng, màu quay vòng, không dòng gộp', () => {
    const cats: CategoryMeta[] = Array.from({ length: 10 }, (_, i) => ({ id: `c${i}`, name: `N${i}`, order: i }))
    const nodes = cats.map((_, i) => node(`n${i}`, { nhomIndex: i }))
    const kq = tinhCumTheoNhom(nodes, cats)
    const dong = dongChuGiai(kq)
    expect(dong.length).toBe(10)
    expect(dong.some((d) => d.index === null)).toBe(false)
    expect(dong[8].mau).toBe(MAU_CUM[8 % 8])
    expect(kq.hubIds.size).toBe(10)
  })

  it('nhóm rỗng ở giữa: cumCua trỏ đúng cum, màu node khớp dòng chú giải', () => {
    const cats: CategoryMeta[] = [
      { id: 'c0', name: 'A', order: 0 }, { id: 'c1', name: 'Rỗng', order: 1 }, { id: 'c2', name: 'C', order: 2 },
    ]
    const nodes = [node('a', { nhomIndex: 0 }), node('c', { nhomIndex: 2 })]
    const kq = tinhCumTheoNhom(nodes, cats)
    const dong = dongChuGiai(kq)
    expect(dong.map((d) => d.ten)).toEqual(['A', 'C'])
    for (const n of nodes) {
      const i = kq.cumCua.get(n.id)!
      expect(kq.cum[i]).toBeDefined()
      expect(mauCuaNode(kq, n)).toBe(dong[i].mau)
      expect(dong[i].index).toBe(i)
    }
    expect(dong[1].mau).toBe(MAU_CUM[2])
  })
})

describe('tinhCumTuDong — cạnh đã bị force-graph mutate', () => {
  it('đầu mút là object node → cùng kết quả như đầu mút là id', () => {
    const d = dung(['a', 'b', 'c', 'd', 'e', 'f'], [...tamGiac('a', 'b', 'c'), ...tamGiac('d', 'e', 'f')])
    const theoId = new Map(d.nodes.map((n) => [n.id, n]))
    const mutate = {
      nodes: d.nodes,
      links: d.links.map((l) => ({ ...l, source: theoId.get(l.source), target: theoId.get(l.target) })),
    } as unknown as DuLieuDoThi
    expect(tinhCumTuDong(mutate)).toEqual(tinhCumTuDong(d))
  })
})
