import { describe, expect, it } from 'vitest'
import type { PageMeta } from '../collab/workspace'
import {
  buildPageTree,
  flattenTree,
  getAncestors,
  getDescendantIds,
  getRootId,
  getPageCategoryId,
  getPageCategoryIds,
  filterPagesByCategory,
  gocCongKhaiTheoCay,
  hrefCongKhaiTheoCay,
  idTrongCayCongKhai,
  livePages,
} from './pageTree'

function p(id: string, extra: Partial<PageMeta> = {}): PageMeta {
  return { id, title: id, order: 0, createdAt: '2026-08-02T00:00:00.000Z', ...extra }
}

describe('pageTree', () => {
  it('dựng cây theo parentId, sort anh em theo order rồi createdAt', () => {
    const pages = [
      p('a', { order: 1 }),
      p('b', { order: 0 }),
      p('a1', { parentId: 'a', order: 0 }),
      p('a2', { parentId: 'a', order: 1 }),
    ]
    const tree = buildPageTree(pages)
    expect(tree.map((n) => n.page.id)).toEqual(['b', 'a'])
    expect(tree[1].children.map((n) => n.page.id)).toEqual(['a1', 'a2'])
  })

  it('mồ côi (parentId trỏ trang không có mặt) hiển thị như trang gốc', () => {
    const tree = buildPageTree([p('x', { parentId: 'khong-ton-tai' })])
    expect(tree.map((n) => n.page.id)).toEqual(['x'])
  })

  it('chu trình parentId (merge CRDT đồng thời) không treo và vẫn hiện đủ trang', () => {
    // A→B và B→A: không nút nào tới được từ gốc — cả hai phải được vớt về gốc
    const tree = buildPageTree([p('a', { parentId: 'b' }), p('b', { parentId: 'a' })])
    expect(tree.map((n) => n.page.id).sort()).toEqual(['a', 'b'])
    // Kiểm tra không nhân đôi: mỗi trang xuất hiện ĐÚNG MỘT LẦN trong toàn bộ cây
    const ids = flattenTree(tree, new Set(['a', 'b'])).map((r) => r.page.id)
    expect(ids.sort()).toEqual(['a', 'b'])
    expect(ids.length).toBe(2) // không có trùng lặp
  })

  it('getDescendantIds trả toàn bộ hậu duệ, không gồm chính nó, chịu được chu trình', () => {
    const pages = [p('a'), p('a1', { parentId: 'a' }), p('a1x', { parentId: 'a1' }), p('b')]
    expect(getDescendantIds(pages, 'a').sort()).toEqual(['a1', 'a1x'])
    expect(getDescendantIds([p('a', { parentId: 'b' }), p('b', { parentId: 'a' })], 'a')).toEqual(['b'])
  })

  it('getAncestors trả chuỗi gốc→cha, cắt khi gặp chu trình', () => {
    const pages = [p('a'), p('a1', { parentId: 'a' }), p('a1x', { parentId: 'a1' })]
    expect(getAncestors(pages, 'a1x').map((m) => m.id)).toEqual(['a', 'a1'])
    expect(getAncestors([p('a', { parentId: 'a' })], 'a')).toEqual([])
  })

  it('flattenTree chỉ xuống con của nút đang expand, ghi depth và hasChildren', () => {
    const tree = buildPageTree([p('a'), p('a1', { parentId: 'a' }), p('a1x', { parentId: 'a1' })])
    const rows = flattenTree(tree, new Set(['a']))
    expect(rows.map((r) => [r.page.id, r.depth, r.hasChildren])).toEqual([
      ['a', 0, true],
      ['a1', 1, true], // 'a1' không expand nên 'a1x' không hiện
    ])
  })

  it('livePages lọc trang có deletedAt', () => {
    const pages = [p('a'), p('b', { deletedAt: '2026-08-01T00:00:00.000Z' })]
    expect(livePages(pages).map((m) => m.id)).toEqual(['a'])
  })

  it('chu trình có con thật: con của nút trong chu trình vẫn nằm đúng vị trí', () => {
    // a↔b chu trình + c là con thật của a
    const pages = [p('a', { parentId: 'b' }), p('b', { parentId: 'a' }), p('c', { parentId: 'a' })]
    const tree = buildPageTree(pages)
    // Top-level chỉ lõi chu trình (a, b), không có c
    expect(tree.map((n) => n.page.id).sort()).toEqual(['a', 'b'])
    // c nằm trong children của a (không bị đẩy top-level)
    const aNode = tree.find((n) => n.page.id === 'a')
    expect(aNode).toBeDefined()
    expect(aNode!.children.map((n) => n.page.id)).toEqual(['c'])
    // Mỗi trang xuất hiện đúng 1 lần trong toàn cây
    const ids = flattenTree(tree, new Set(['a', 'b', 'c'])).map((r) => r.page.id)
    expect(ids.sort()).toEqual(['a', 'b', 'c'])
    expect(ids.length).toBe(3)
  })
})

describe('category theo gốc nhánh', () => {
  const P = (id: string, extra: Partial<PageMeta> = {}): PageMeta => ({
    id,
    title: id,
    order: 0,
    createdAt: '2026-08-05T00:00:00Z',
    ...extra,
  })

  it('getRootId: gốc trả chính nó; con leo lên gốc nhánh; mồ côi coi là gốc; chu trình xác định', () => {
    const pages = [
      P('r', { categoryId: 'c1' }),
      P('a', { parentId: 'r' }),
      P('b', { parentId: 'a' }),
      P('orphan', { parentId: 'khong-co' }),
      P('x', { parentId: 'y' }),
      P('y', { parentId: 'x' }),
    ]
    expect(getRootId(pages, 'r')).toBe('r')
    expect(getRootId(pages, 'b')).toBe('r')
    expect(getRootId(pages, 'orphan')).toBe('orphan')
    // Chu trình x↔y: mỗi thành viên lõi tự là gốc của mình, khớp với
    // buildPageTree (cả hai đều thành top-level riêng).
    expect(getRootId(pages, 'x')).toBe('x')
    expect(getRootId(pages, 'y')).toBe('y')
  })

  it('getPageCategoryId: con kế thừa nhóm của GỐC nhánh; categoryId đặt nhầm trên trang con bị BỎ QUA', () => {
    const pages = [
      P('r', { categoryId: 'c1' }),
      P('a', { parentId: 'r', categoryId: 'c2' }), // dữ liệu nhầm — gốc nhánh mới có nghĩa
      P('solo'),
    ]
    expect(getPageCategoryId(pages, 'r')).toBe('c1')
    expect(getPageCategoryId(pages, 'a')).toBe('c1')
    expect(getPageCategoryId(pages, 'solo')).toBeNull()
    expect(getPageCategoryId(pages, 'khong-co')).toBeNull()
  })

  it('getPageCategoryIds khớp getPageCategoryId cho từng trang, kể cả chu trình', () => {
    const pages = [
      P('r', { categoryId: 'c1' }),
      P('a', { parentId: 'r', categoryId: 'c2' }),
      P('x', { parentId: 'y', categoryId: 'c1' }),
      P('y', { parentId: 'x', categoryId: 'c2' }),
      P('z', { parentId: 'x' }),
      P('solo'),
    ]
    expect(getPageCategoryIds(pages)).toEqual(new Map(pages.map((m) => [m.id, getPageCategoryId(pages, m.id)])))
    expect(getPageCategoryIds(pages).get('a')).toBe('c1')
  })

  it('filterPagesByCategory(null) = "Tất cả" — trả nguyên danh sách', () => {
    const pages = [P('r', { categoryId: 'c1' }), P('solo')]
    expect(filterPagesByCategory(pages, null)).toEqual(pages)
  })

  it('filterPagesByCategory giữ TRỌN nhánh của gốc thuộc nhóm; loại nhánh khác và trang chưa gán', () => {
    const pages = [
      P('r1', { categoryId: 'c1' }),
      P('r1a', { parentId: 'r1' }),
      P('r1a1', { parentId: 'r1a' }),
      P('r2', { categoryId: 'c2' }),
      P('solo'),
    ]
    expect(filterPagesByCategory(pages, 'c1').map((m) => m.id)).toEqual(['r1', 'r1a', 'r1a1'])
    // Tập kết quả đóng theo nhánh — buildPageTree trên nó không sinh mồ côi
    const ids = new Set(filterPagesByCategory(pages, 'c1').map((m) => m.id))
    for (const m of filterPagesByCategory(pages, 'c1')) {
      if (m.parentId !== undefined) expect(ids.has(m.parentId)).toBe(true)
    }
  })

  it('chu trình + categoryId: mỗi thành viên lõi tự là gốc, giữ nhóm của chính nó', () => {
    // x↔y chu trình, x có categoryId='c1' (x từng là gốc trước CRDT merge), y
    // chưa từng được gán nhóm.
    const pages = [P('x', { parentId: 'y', categoryId: 'c1' }), P('y', { parentId: 'x' })]
    expect(getRootId(pages, 'x')).toBe('x')
    expect(getRootId(pages, 'y')).toBe('y')
    // x giữ nhóm của nó; y không có nhóm riêng nên là "chưa phân loại" — KHÔNG
    // mượn nhóm của x, vì trên cây y là một mục top-level độc lập.
    expect(getPageCategoryId(pages, 'x')).toBe('c1')
    expect(getPageCategoryId(pages, 'y')).toBeNull()
  })

  // Hồi quy: rootIdFromIndex từng gấp CẢ lõi chu trình về một đại diện (id nhỏ
  // nhất), trong khi buildPageTree đẩy TỪNG thành viên lõi thành top-level
  // riêng. Hai tầng bất đồng: trang có id lớn hơn bị đọc thành thuộc nhóm của
  // trang kia nên biến mất khỏi tab nhóm của chính nó, dù tab "Tất cả" vẫn
  // hiện nó bình thường — im lặng, người dùng không tự chẩn đoán được.
  it('chu trình mà hai bên có nhóm KHÁC nhau: mỗi trang giữ nhóm của chính nó', () => {
    const pages = [
      P('x', { parentId: 'y', categoryId: 'c1' }),
      P('y', { parentId: 'x', categoryId: 'c2' }),
    ]
    // Cây đẩy cả hai thành top-level độc lập...
    expect(
      buildPageTree(pages)
        .map((n) => n.page.id)
        .sort(),
    ).toEqual(['x', 'y'])
    // ...nên tầng lọc phải đồng thuận với cây.
    expect(getPageCategoryId(pages, 'x')).toBe('c1')
    expect(getPageCategoryId(pages, 'y')).toBe('c2')
    expect(filterPagesByCategory(pages, 'c2').map((m) => m.id)).toEqual(['y'])
  })

  it('con thật của một nút trong chu trình kế thừa nhóm của ĐÚNG nút đó', () => {
    // z là con thật của x, nên cây lồng z dưới x — nhóm cũng phải theo x, không
    // phải theo y và cũng không phải "chưa phân loại".
    const pages = [
      P('x', { parentId: 'y', categoryId: 'c1' }),
      P('y', { parentId: 'x', categoryId: 'c2' }),
      P('z', { parentId: 'x' }),
    ]
    expect(getPageCategoryId(pages, 'z')).toBe('c1')
    expect(getRootId(pages, 'z')).toBe('x')
  })

  it('chu trình + categoryId: chỉ trang có nhóm vào tab, dựng cây trên tập lọc không mất trang', () => {
    const pages = [
      P('x', { parentId: 'y', categoryId: 'c1' }),
      P('y', { parentId: 'x' }),
      P('z', { categoryId: 'c2' }),
    ]
    const filtered = filterPagesByCategory(pages, 'c1')
    const ids = new Set(filtered.map((m) => m.id))
    // y không có nhóm riêng nên KHÔNG mượn nhóm của x — nó hành xử y hệt một
    // trang gốc chưa phân loại, tức chỉ xuất hiện ở tab "Tất cả".
    expect(ids.has('x')).toBe(true)
    expect(ids.has('y')).toBe(false)
    expect(ids.has('z')).toBe(false)
    // Tập KHÔNG còn đóng theo nhánh (x trỏ cha 'y' vừa bị lọc ra), nhưng
    // buildPageTree coi cha vắng mặt là gốc nên x vẫn hiện — không mất trang.
    expect(buildPageTree(filtered).map((n) => n.page.id)).toEqual(['x'])
    // Và tab "Tất cả" vẫn giữ nguyên cả ba.
    expect(filterPagesByCategory(pages, null)).toHaveLength(3)
  })

  // `filterPagesByCategory` nằm trên đường KÉO (Sidebar
  // tính lại theo mỗi pointermove). Dựng một Map mới trên TOÀN danh sách
  // cho từng trang là sai ⇒ O(n²). Đếm số lần danh sách bị duyệt (`pages.map`) là cách
  // khoá hồi quy XÁC ĐỊNH, không phụ thuộc đồng hồ như đo thời gian.
  it('lọc theo nhóm chỉ dựng chỉ mục MỘT lần cho cả lượt (không O(n²))', () => {
    const pages = Array.from({ length: 50 }, (_, i) =>
      P(`p${i}`, i === 0 ? { categoryId: 'c1' } : { parentId: `p${i - 1}` }),
    )
    let traversalCount = 0
    const dem = new Proxy(pages, {
      get(target, prop, receiver) {
        if (prop === 'map') traversalCount += 1
        return Reflect.get(target, prop, receiver) as unknown
      },
    })

    expect(filterPagesByCategory(dem, 'c1')).toHaveLength(50)
    expect(traversalCount).toBeLessThanOrEqual(2)
  })
})

describe('idTrongCayCongKhai', () => {
  const pages = [
    p('goc'),
    p('con', { parentId: 'goc' }),
    p('chau', { parentId: 'con' }),
    p('ngoai'),
  ]

  it('gồm chính trang công khai và mọi hậu duệ', () => {
    expect([...idTrongCayCongKhai(pages, ['goc'])].sort()).toEqual(['chau', 'con', 'goc'])
  })
  it('không kéo theo nhánh khác', () => {
    expect(idTrongCayCongKhai(pages, ['goc']).has('ngoai')).toBe(false)
  })
  it('id không tồn tại bị bỏ qua', () => {
    expect(idTrongCayCongKhai(pages, ['bay-hoi']).size).toBe(0)
  })
  it('nhiều gốc công khai gộp lại', () => {
    expect(idTrongCayCongKhai(pages, ['con', 'ngoai']).size).toBe(3)
  })
  it('danh sách rỗng → tập rỗng', () => {
    expect(idTrongCayCongKhai(pages, []).size).toBe(0)
  })
})

describe('hrefCongKhaiTheoCay', () => {
  const pages = [
    p('goc'),
    p('con', { parentId: 'goc' }),
    p('chau', { parentId: 'con' }),
    p('ngoai'),
  ]

  it('trang có link riêng đi thẳng /p/<slug>, hậu duệ đi qua /p/<slug>/<pageId>', () => {
    const href = hrefCongKhaiTheoCay(pages, new Map([['goc', 'so-tay']]))
    expect(href.get('goc')).toBe('/p/so-tay')
    expect(href.get('con')).toBe('/p/so-tay/con')
    expect(href.get('chau')).toBe('/p/so-tay/chau')
    expect(href.has('ngoai')).toBe(false)
  })

  // Bất biến khoá cứng: App suy `publicTreeIds` từ chính tập khoá của map này,
  // nên hai đường phải phủ đúng cùng một tập trang. Lệch là dấu 🌐 và cảnh báo
  // lúc kéo nói hai chuyện khác nhau.
  it('phủ đúng cùng tập trang với idTrongCayCongKhai', () => {
    const slugs = new Map([
      ['goc', 'so-tay'],
      ['ngoai', 'rieng'],
    ])
    expect([...hrefCongKhaiTheoCay(pages, slugs).keys()].sort()).toEqual(
      [...idTrongCayCongKhai(pages, slugs.keys())].sort(),
    )
  })

  // Trang vừa nằm trong nhánh của trang khác vừa có link riêng: đường của CHÍNH
  // NÓ mới là đường người dùng vừa tạo và sẽ chép đi.
  it('trang có link riêng: đường của CHÍNH NÓ thắng, bất kể thứ tự nạp', () => {
    const truoc = hrefCongKhaiTheoCay(
      pages,
      new Map([
        ['goc', 'so-tay'],
        ['con', 'chuong-1'],
      ]),
    )
    const sau = hrefCongKhaiTheoCay(
      pages,
      new Map([
        ['con', 'chuong-1'],
        ['goc', 'so-tay'],
      ]),
    )
    expect(truoc.get('con')).toBe('/p/chuong-1')
    expect(sau.get('con')).toBe('/p/chuong-1')
    // `chau` thì KHÔNG độc lập thứ tự — nó nằm trong cả hai cây và gốc gặp
    // trước giữ chỗ. Khoá lại hành vi đã chọn: cả hai đường đều đọc được, cái
    // cần bảo đảm là kết quả ổn định chứ không phải đường nào "đúng".
    expect(truoc.get('chau')).toBe('/p/so-tay/chau')
    expect(sau.get('chau')).toBe('/p/chuong-1/chau')
  })

  // Bất biến an toàn, CÓ CHIỀU: thiếu slug thì mất đường dẫn, KHÔNG được mất
  // trang khỏi tập suy quyền. App dựng `publicTreeIds` từ `gocCongKhaiTheoCay`
  // chính vì vậy — nối nó vào tập khoá của href là để một slug hỏng lặng lẽ
  // tắt mất cảnh báo "kéo vào cây đang công khai".
  it('slug hỏng chỉ làm mất đường dẫn, không làm trang biến khỏi tập suy quyền', () => {
    // Ép kiểu vì TypeScript không cho phép, nhưng `listPublicLinks()` chỉ ép
    // kiểu JSON của server chứ không xác nhận runtime — backend cũ trả link
    // thiếu `slug` là ca đã từng xảy ra với field khác trong repo này.
    const slugs = new Map([['goc', undefined as unknown as string]])
    expect(hrefCongKhaiTheoCay(pages, slugs).size).toBe(0)
    expect(idTrongCayCongKhai(pages, slugs.keys()).size).toBe(3)
  })

  it('slug và pageId được encode — không tự vỡ URL vì ký tự lạ', () => {
    const href = hrefCongKhaiTheoCay([p('a b'), p('c/d', { parentId: 'a b' })], new Map([['a b', 'x y']]))
    expect(href.get('a b')).toBe('/p/x%20y')
    expect(href.get('c/d')).toBe('/p/x%20y/c%2Fd')
  })

  it('id không tồn tại bị bỏ qua', () => {
    expect(hrefCongKhaiTheoCay(pages, new Map([['bay-hoi', 's']])).size).toBe(0)
  })
})

// App KHÔNG đổi hai hàm trên, mà lọc `formIds` ra khỏi tập truyền
// vào TRƯỚC khi gọi, rồi tự cộng lại href cho CHÍNH trang form (form không
// phủ cây con — một form không "công khai hoá" luôn các trang bên dưới nó).
// Ca này khoá đúng công thức App dùng (appShell/useLinkCongKhai.ts, effect nạp `formIds`); phần
// nối dây `laForm`/nút "Phản hồi" theo `pageId` đang mở được kiểm ở
// Main.test.tsx, còn đường App → Sidebar (badge 🌐 không hiện ở `con`) chỉ có
// kiểm tay vì App.test.tsx chưa có khuôn mock `listPublicLinks`.
describe('App: form không phủ cây con khi suy gốc/href công khai', () => {
  const pages = [p('goc'), p('con', { parentId: 'goc' })]
  const publicSlugs = new Map([['goc', 'f']])
  const formIds = new Set(['goc'])

  it('gốc là form → gocCongKhaiTheoCay/hrefCongKhaiTheoCay bỏ qua nó và con; App cộng lại href riêng cho chính gốc', () => {
    const idTrang = [...publicSlugs.keys()].filter((id) => !formIds.has(id))
    expect(gocCongKhaiTheoCay(pages, idTrang).size).toBe(0)

    const slugTrang = new Map([...publicSlugs].filter(([id]) => !formIds.has(id)))
    const publicHrefs = hrefCongKhaiTheoCay(pages, slugTrang)
    expect(publicHrefs.size).toBe(0)
    for (const id of formIds) {
      const slug = publicSlugs.get(id)
      if (slug !== undefined) publicHrefs.set(id, `/p/${slug}`)
    }
    expect(publicHrefs.get('goc')).toBe('/p/f')
    expect(publicHrefs.has('con')).toBe(false)
  })
})

// Link đích danh CẮT NHÁNH cây công
// khai, cùng luật với `trongCayCongKhai` ở server: trang riêng (và cây dưới nó)
// không đọc được qua link công khai của tổ tiên, nên sidebar không được vẽ 🌐
// lên đó, và ngược lại một gốc công khai nằm dưới cây riêng vẫn công khai.
describe('gocCongKhaiTheoCay / hrefCongKhaiTheoCay với tập bị cắt (biCat)', () => {
  const pages = [
    p('goc'),
    p('rieng', { parentId: 'goc' }),
    p('duoiRieng', { parentId: 'rieng' }),
    p('thuong', { parentId: 'goc' }),
  ]

  it('getDescendantIds không đi vào nhánh bị cắt', () => {
    expect(getDescendantIds(pages, 'goc', new Set(['rieng'])).sort()).toEqual(['thuong'])
    expect(getDescendantIds(pages, 'goc').sort()).toEqual(['duoiRieng', 'rieng', 'thuong'])
  })
  it('gốc công khai + con riêng: con riêng và cháu dưới nó KHÔNG thuộc cây công khai', () => {
    const goc = gocCongKhaiTheoCay(pages, ['goc'], new Set(['rieng']))
    expect([...goc.keys()].sort()).toEqual(['goc', 'thuong'])
    const href = hrefCongKhaiTheoCay(pages, new Map([['goc', 'g']]), new Set(['rieng']))
    expect(href.get('thuong')).toBe('/p/g/thuong')
    expect(href.has('rieng')).toBe(false)
    expect(href.has('duoiRieng')).toBe(false)
  })
  it('gốc bị cắt KHÔNG tự cắt mình: dùng chính tập id riêng làm gốc thì vẫn phủ cây dưới nó', () => {
    const goc = gocCongKhaiTheoCay(pages, ['rieng'], new Set(['rieng']))
    expect([...goc.keys()].sort()).toEqual(['duoiRieng', 'rieng'])
  })
  it('gốc công khai nằm DƯỚI cây riêng: cây riêng cắt ở gốc công khai, gốc công khai vẫn phủ con nó', () => {
    const pages2 = [p('r'), p('ck', { parentId: 'r' }), p('duoiCk', { parentId: 'ck' }), p('khac', { parentId: 'r' })]
    const rieng = gocCongKhaiTheoCay(pages2, ['r'], new Set(['ck']))
    expect([...rieng.keys()].sort()).toEqual(['khac', 'r'])
    const congKhai = gocCongKhaiTheoCay(pages2, ['ck'], new Set(['r']))
    expect([...congKhai.keys()].sort()).toEqual(['ck', 'duoiCk'])
  })
})
