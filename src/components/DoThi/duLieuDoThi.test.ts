import { describe, expect, it } from 'vitest'
import type { CategoryMeta, PageMeta } from '../../collab/workspace'
import {
  DO_CONG_CAP_NGUOC, dungDuLieuDoThi, keCanCua, locCucBo, thoatHtml,
  type DuLieuDoThi,
} from './duLieuDoThi'

const trang = (id: string, them: Partial<PageMeta> = {}): PageMeta =>
  ({ id, title: `Trang ${id}`, order: 0, createdAt: '2026-09-06T00:00:00.000Z', ...them })
const nhom: CategoryMeta[] = [{ id: 'c1', name: 'Blog', order: 0 }, { id: 'c2', name: 'Học', order: 1 }]
const TAT = { canhChaCon: false }

describe('dungDuLieuDoThi — node', () => {
  it('node = trang sống, tên từ title, nhomIndex theo vị trí trong categories', () => {
    const { nodes } = dungDuLieuDoThi(
      [trang('a', { categoryId: 'c2' }), trang('b'), trang('x', { deletedAt: '2026-09-06T00:00:00.000Z' })],
      nhom, TAT,
    )
    expect(nodes.map((n) => n.id)).toEqual(['a', 'b'])
    expect(nodes[0]).toEqual({ id: 'a', ten: 'Trang a', nhomIndex: 1, bac: 0, bacVao: 0, bacRa: 0, moCoi: true })
    expect(nodes[1].nhomIndex).toBeNull()
  })
  it('categoryId không có trong categories → nhomIndex null; title rỗng → "Không tên"', () => {
    const { nodes } = dungDuLieuDoThi([trang('a', { categoryId: 'la', title: '' })], nhom, TAT)
    expect(nodes[0].nhomIndex).toBeNull()
    expect(nodes[0].ten).toBe('Không tên')
  })
  it('trang con lấy nhóm của gốc nhánh như sidebar; categoryId trên trang con bị bỏ qua', () => {
    const { nodes } = dungDuLieuDoThi(
      [
        trang('goc', { categoryId: 'c2' }),
        trang('con', { parentId: 'goc', categoryId: 'c1' }),
        trang('chau', { parentId: 'con' }),
        trang('le', { parentId: 'khong-co' }),
      ],
      nhom, TAT,
    )
    expect(nodes.map((n) => [n.id, n.nhomIndex])).toEqual([['goc', 1], ['con', 1], ['chau', 1], ['le', null]])
  })
  it('gốc đã xoá mềm: trang con sống tự là gốc, không mượn nhóm của gốc trong thùng rác', () => {
    const { nodes } = dungDuLieuDoThi(
      [trang('goc', { categoryId: 'c1', deletedAt: '2026-09-06T00:00:00.000Z' }), trang('con', { parentId: 'goc' })],
      nhom, TAT,
    )
    expect(nodes.map((n) => [n.id, n.nhomIndex])).toEqual([['con', null]])
  })
})

describe('dungDuLieuDoThi — cạnh lienKet', () => {
  it('mỗi id trong lienKet thành một cạnh có hướng loai lienKet', () => {
    const { links } = dungDuLieuDoThi([trang('a', { lienKet: ['b'] }), trang('b')], nhom, TAT)
    expect(links).toEqual([{ source: 'a', target: 'b', loai: 'lienKet', cong: 0 }])
  })
  it('bỏ cạnh trỏ tới id không tồn tại và tới trang xoá mềm; bỏ tự trỏ; gộp trùng', () => {
    const { links } = dungDuLieuDoThi(
      [trang('a', { lienKet: ['b', 'b', 'a', 'khong-co', 'x'] }), trang('b'), trang('x', { deletedAt: '2026-09-06T00:00:00.000Z' })],
      nhom, TAT,
    )
    expect(links).toEqual([{ source: 'a', target: 'b', loai: 'lienKet', cong: 0 }])
  })
  it('trang xoá mềm không phát cạnh dù lienKet còn nguyên', () => {
    const { links } = dungDuLieuDoThi(
      [trang('x', { deletedAt: '2026-09-06T00:00:00.000Z', lienKet: ['a'] }), trang('a')], nhom, TAT,
    )
    expect(links).toEqual([])
  })
  it('bậc = số cạnh lienKet vào + ra, không đếm cạnh cha–con', () => {
    const { nodes } = dungDuLieuDoThi(
      [trang('a', { lienKet: ['b', 'c'] }), trang('b', { lienKet: ['c'], parentId: 'a' }), trang('c')],
      nhom, { canhChaCon: true },
    )
    expect(nodes.map((n) => [n.id, n.bac])).toEqual([['a', 2], ['b', 2], ['c', 2]])
  })
})

describe('dungDuLieuDoThi — cạnh cha–con', () => {
  const pages = [trang('a'), trang('b', { parentId: 'a' }), trang('c', { parentId: 'khong-co' }),
    trang('d', { parentId: 'x' }), trang('x', { deletedAt: '2026-09-06T00:00:00.000Z' })]
  it('mặc định TẮT: không có cạnh chaCon', () => {
    expect(dungDuLieuDoThi(pages, nhom, TAT).links).toEqual([])
  })
  it('BẬT: cạnh cha→con nét đứt, bỏ cha không tồn tại hoặc đã xoá mềm', () => {
    expect(dungDuLieuDoThi(pages, nhom, { canhChaCon: true }).links).toEqual([{ source: 'a', target: 'b', loai: 'chaCon', cong: 0 }])
  })
  it('cùng cặp vừa lienKet vừa cha–con → giữ CẢ HAI (khác loại, vẽ khác nhau)', () => {
    const { links } = dungDuLieuDoThi([trang('a', { lienKet: ['b'] }), trang('b', { parentId: 'a' })], nhom, { canhChaCon: true })
    expect(links).toEqual([
      { source: 'a', target: 'b', loai: 'lienKet', cong: 0 },
      { source: 'a', target: 'b', loai: 'chaCon', cong: 0 },
    ])
  })
})

describe('dungDuLieuDoThi — cặp hai chiều', () => {
  // WHY: hai cạnh cùng toạ độ vẽ chồng khít, nhìn ra đúng MỘT đường có mũi tên
  // hai đầu — không phân biệt được với một liên kết một chiều.
  it('A→B và B→A cùng lúc → giữ hai cạnh, cả hai được bẻ cong', () => {
    const { links } = dungDuLieuDoThi([trang('a', { lienKet: ['b'] }), trang('b', { lienKet: ['a'] })], nhom, TAT)
    expect(links).toEqual([
      { source: 'a', target: 'b', loai: 'lienKet', cong: DO_CONG_CAP_NGUOC },
      { source: 'b', target: 'a', loai: 'lienKet', cong: DO_CONG_CAP_NGUOC },
    ])
  })
  it('cạnh một chiều → cong 0 (thẳng)', () => {
    const { links } = dungDuLieuDoThi([trang('a', { lienKet: ['b'] }), trang('b')], nhom, TAT)
    expect(links[0].cong).toBe(0)
  })
  it('cặp ngược chiều khác LOẠI (lienKet a→b, cha–con b→a) cũng bẻ cong cả hai', () => {
    const { links } = dungDuLieuDoThi(
      [trang('a', { lienKet: ['b'], parentId: 'b' }), trang('b')],
      nhom, { canhChaCon: true },
    )
    expect(links.map((l) => l.cong)).toEqual([DO_CONG_CAP_NGUOC, DO_CONG_CAP_NGUOC])
  })
})

describe('dungDuLieuDoThi — luôn trả object MỚI', () => {
  // WHY: react-force-graph-2d mutate link.source/target thành object node sau
  // khi chạy lực; dùng lại cùng object là lần mở sau nhận dữ liệu đã bị sửa.
  it('hai lần gọi cùng input → mảng và object link khác tham chiếu, bằng giá trị', () => {
    const pages = [trang('a', { lienKet: ['b'] }), trang('b')]
    const l1 = dungDuLieuDoThi(pages, nhom, TAT)
    const l2 = dungDuLieuDoThi(pages, nhom, TAT)
    expect(l1).toEqual(l2)
    expect(l1.links).not.toBe(l2.links)
    expect(l1.links[0]).not.toBe(l2.links[0])
    expect(l1.nodes[0]).not.toBe(l2.nodes[0])
  })
})

describe('thoatHtml — tooltip của thư viện chèn chuỗi bằng innerHTML', () => {
  // WHY: react-force-graph-2d truyền chuỗi `nodeLabel` xuống float-tooltip, nơi
  // gọi `tooltipEl.html(content)` (KHÔNG phải `.text()`) — tiêu đề trang là dữ
  // liệu ngoài (API agent `POST /pages`, nhập JSON, máy khác đồng bộ) nên chuỗi
  // thô ở đó là lỗ chèn HTML trên chính origin đang giữ khoá sync.
  it('thoát & < > " để tiêu đề chứa dấu nhỏ hơn hiện nguyên văn', () => {
    expect(thoatHtml('Giá < 10tr & còn "rẻ"')).toBe('Giá &lt; 10tr &amp; còn &quot;rẻ&quot;')
    expect(thoatHtml('a > b')).toBe('a &gt; b')
  })
  it('thẻ chèn vào tiêu đề không còn là thẻ', () => {
    const ra = thoatHtml('<img src=x onerror="alert(1)">')
    expect(ra).not.toContain('<img')
    expect(ra).toBe('&lt;img src=x onerror=&quot;alert(1)&quot;&gt;')
  })
  it('thoát & TRƯỚC các ký tự khác — không nhân đôi dấu &', () => {
    expect(thoatHtml('&lt;')).toBe('&amp;lt;')
  })
})

describe('dungDuLieuDoThi — bậc vào/ra và mồ côi', () => {
  it('bacVao/bacRa đếm riêng chiều lienKet', () => {
    const { nodes } = dungDuLieuDoThi(
      [trang('a', { lienKet: ['b', 'c'] }), trang('b'), trang('c', { lienKet: ['a'] })],
      nhom, TAT,
    )
    const a = nodes.find((n) => n.id === 'a')!
    const b = nodes.find((n) => n.id === 'b')!
    expect(a).toMatchObject({ bacRa: 2, bacVao: 1 })
    expect(b).toMatchObject({ bacRa: 0, bacVao: 1 })
  })
  it('moCoi tính trên mọi loại cạnh đang có', () => {
    const pages = [trang('a'), trang('b', { parentId: 'a' })]
    expect(dungDuLieuDoThi(pages, nhom, { canhChaCon: false }).nodes.map((n) => n.moCoi)).toEqual([true, true])
    expect(dungDuLieuDoThi(pages, nhom, { canhChaCon: true }).nodes.map((n) => n.moCoi)).toEqual([false, false])
  })
})

describe('keCanCua', () => {
  it('vô hướng và nhận cả node object', () => {
    const ke = keCanCua([{ source: { id: 'a' }, target: 'b', loai: 'lienKet', cong: 0 } as never])
    expect(ke.get('a')).toEqual(new Set(['b']))
    expect(ke.get('b')).toEqual(new Set(['a']))
  })
})

describe('locCucBo', () => {
  const nd = (id: string) => ({ id, ten: id, nhomIndex: null, bac: 0, bacVao: 0, bacRa: 0, moCoi: false })
  const lk = (source: string, target: string) => ({ source, target, loai: 'lienKet' as const, cong: 0 })
  const duLieu: DuLieuDoThi = {
    nodes: ['x', 'a', 'b', 'c', 'd'].map(nd),
    links: [lk('x', 'a'), lk('a', 'b'), lk('b', 'c')],
  }
  it('độ sâu 1 và 2, cả hai chiều', () => {
    const d1 = locCucBo(duLieu, 'a', 1)
    expect(d1.nodes.map((n) => n.id).sort()).toEqual(['a', 'b', 'x'])
    expect(d1.links).toHaveLength(2)
    expect(locCucBo(duLieu, 'a', 2).nodes.map((n) => n.id).sort()).toEqual(['a', 'b', 'c', 'x'])
  })
  it('gốc không tồn tại → rỗng', () => {
    expect(locCucBo(duLieu, 'zzz', 1)).toEqual({ nodes: [], links: [] })
  })
  it('trả object mới', () => {
    const r = locCucBo(duLieu, 'a', 1)
    expect(r.links[0]).not.toBe(duLieu.links[0])
    expect(r.nodes.find((n) => n.id === 'a')).not.toBe(duLieu.nodes[1])
  })
  it('canhChaCon: con chỉ nối bằng cạnh cha–con nằm ở độ sâu 1', () => {
    const goc = dungDuLieuDoThi([trang('a'), trang('b', { parentId: 'a' })], nhom, { canhChaCon: true })
    const r = locCucBo(goc, 'a', 1)
    expect(r.nodes.map((n) => n.id).sort()).toEqual(['a', 'b'])
    expect(r.links).toEqual([{ source: 'a', target: 'b', loai: 'chaCon', cong: 0 }])
  })
  it('đầu mút đã bị thư viện đổi thành object node → trả chuỗi id và link mới', () => {
    const a = nd('a')
    const b = nd('b')
    const bi = { source: a, target: b, loai: 'lienKet' as const, cong: 0 }
    const r = locCucBo({ nodes: [a, b], links: [bi as unknown as DuLieuDoThi['links'][number]] }, 'a', 1)
    expect(r.links).toEqual([{ source: 'a', target: 'b', loai: 'lienKet', cong: 0 }])
    expect(r.links[0]).not.toBe(bi)
  })
})
