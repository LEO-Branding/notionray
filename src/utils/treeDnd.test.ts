import { describe, expect, it } from 'vitest'
import { rectIntersection, type Active, type ClientRect, type DroppableContainer } from '@dnd-kit/core'
import type { PageMeta } from '../collab/workspace'
import type { FlatPageRow } from './pageTree'
import {
  projectDrop,
  categoryDropTarget,
  sidebarCollisionDetection,
  CATEGORY_DROP_ALL_ID,
} from './treeDnd'

const INDENT = 16
function row(id: string, depth: number, extra: Partial<PageMeta> = {}): FlatPageRow {
  return {
    page: { id, title: id, order: 0, createdAt: 'x', ...extra },
    depth,
    hasChildren: false,
  }
}
// Cây: a (con: a1, a2) rồi b — tất cả đang mở
const ROWS: FlatPageRow[] = [
  row('a', 0),
  row('a1', 1, { parentId: 'a' }),
  row('a2', 1, { parentId: 'a' }),
  row('b', 0),
]
// Khi mọi nhánh đều mở, danh sách pages đầy đủ trùng với rows đang hiển thị
const pagesOf = (rows: readonly FlatPageRow[]): PageMeta[] => rows.map((r) => r.page)

describe('projectDrop', () => {
  it('kéo dọc cùng độ sâu: đổi thứ tự anh em, giữ cha', () => {
    // kéo a2 lên vị trí của a1, không lệch ngang
    expect(projectDrop(ROWS, 'a2', 'a1', 0, INDENT, pagesOf(ROWS))).toEqual({
      parentId: 'a',
      orderedSiblingIds: ['a2', 'a1'],
    })
  })

  it('kéo b lệch phải trên a2: b thành con của a, xếp cuối các con', () => {
    expect(projectDrop(ROWS, 'b', 'a2', INDENT, INDENT, pagesOf(ROWS))).toEqual({
      parentId: 'a',
      orderedSiblingIds: ['a1', 'a2', 'b'],
    })
  })

  it('kéo a1 lệch trái xuống cuối: a1 thành trang gốc sau b', () => {
    expect(projectDrop(ROWS, 'a1', 'b', -INDENT, INDENT, pagesOf(ROWS))).toEqual({
      parentId: null,
      orderedSiblingIds: ['a', 'b', 'a1'],
    })
  })

  it('chặn thả vào hậu duệ của chính nó: trả null', () => {
    expect(projectDrop(ROWS, 'a', 'a1', INDENT, INDENT, pagesOf(ROWS))).toBeNull()
  })

  it('id lạ trả null', () => {
    expect(projectDrop(ROWS, 'x', 'a', 0, INDENT, pagesOf(ROWS))).toBeNull()
  })

  // Thả vào cha đang THU GỌN — con ẩn không có trong
  // rows, nhóm anh em phải lấy từ danh sách pages ĐẦY ĐỦ; nếu không, con ẩn bị
  // bỏ sót khỏi orderedSiblingIds và trang thả vào nhận order trùng con ẩn
  // (rơi vào giữa nhóm thay vì đúng vị trí người dùng thả).
  it('thả vào cha đang thu gọn: con ẩn giữ nguyên vị trí, trang thả xếp cuối', () => {
    const pages: PageMeta[] = [
      { id: 'a', title: 'a', order: 0, createdAt: 'x' },
      { id: 'c1', title: 'c1', order: 0, createdAt: 'x', parentId: 'a' },
      { id: 'c2', title: 'c2', order: 1, createdAt: 'x', parentId: 'a' },
      { id: 'b', title: 'b', order: 1, createdAt: 'x' },
      { id: 'x', title: 'x', order: 2, createdAt: 'x' },
    ]
    // 'a' thu gọn: c1, c2 KHÔNG hiển thị trong rows
    const rows: FlatPageRow[] = [
      { page: pages[0], depth: 0, hasChildren: true },
      { page: pages[3], depth: 0, hasChildren: false },
      { page: pages[4], depth: 0, hasChildren: false },
    ]
    // kéo x lên đè b, lệch phải một mức: x thành con của a
    expect(projectDrop(rows, 'x', 'b', INDENT, INDENT, pages)).toEqual({
      parentId: 'a',
      orderedSiblingIds: ['c1', 'c2', 'x'],
    })
  })

  // Nhánh "đổi cha" phải tôn trọng vị trí over trong
  // nhóm anh em mới — không phải lúc nào cũng xếp cuối. Khi over KHÔNG phải
  // hàng cuối của nhóm, active chèn NGAY TRƯỚC over.
  it('kéo b lệch phải đè a1 (con ĐẦU của a): b chèn trước a1, không rơi xuống cuối', () => {
    expect(projectDrop(ROWS, 'b', 'a1', INDENT, INDENT, pagesOf(ROWS))).toEqual({
      parentId: 'a',
      orderedSiblingIds: ['b', 'a1', 'a2'],
    })
  })

  // Cây có thể ĐANG LỌC theo tab nhóm, `rows` khi đó chỉ
  // chứa anh em nhìn thấy được. Ghi order chỉ trên tập đó làm anh em ẩn trùng
  // order với anh em hiện (và đảo lộn vị trí của chúng ở tab "Tất cả").
  it('sắp xếp lại trong tab đã lọc: anh em ẨN giữ nguyên chỗ, order không trùng', () => {
    const pages: PageMeta[] = [
      { id: 'A', title: 'A', order: 0, createdAt: 'x', categoryId: 'X' },
      { id: 'B', title: 'B', order: 1, createdAt: 'x' }, // chưa phân loại → ẩn ở tab X
      { id: 'C', title: 'C', order: 2, createdAt: 'x', categoryId: 'X' },
    ]
    // Tab X chỉ hiện A và C
    const rows: FlatPageRow[] = [
      { page: pages[0], depth: 0, hasChildren: false },
      { page: pages[2], depth: 0, hasChildren: false },
    ]
    // Kéo C lên trên A: C phải đứng trước A, B giữ nguyên ô giữa của nó
    expect(projectDrop(rows, 'C', 'A', 0, INDENT, pages)).toEqual({
      parentId: null,
      orderedSiblingIds: ['C', 'B', 'A'],
    })
  })

  it('sắp xếp lại trong tab đã lọc với anh em ẩn ở ĐẦU: ô của trang ẩn không bị chiếm', () => {
    const pages: PageMeta[] = [
      { id: 'H', title: 'H', order: 0, createdAt: 'x' }, // ẩn, đứng đầu
      { id: 'A', title: 'A', order: 1, createdAt: 'x', categoryId: 'X' },
      { id: 'C', title: 'C', order: 2, createdAt: 'x', categoryId: 'X' },
    ]
    const rows: FlatPageRow[] = [
      { page: pages[1], depth: 0, hasChildren: false },
      { page: pages[2], depth: 0, hasChildren: false },
    ]
    expect(projectDrop(rows, 'C', 'A', 0, INDENT, pages)).toEqual({
      parentId: null,
      orderedSiblingIds: ['H', 'C', 'A'],
    })
  })

  it('kéo b lệch phải đè con giữa (a có 3 con a1,a2,a3): b chèn đúng vị trí giữa, trước a2', () => {
    const rowsWith3Children: FlatPageRow[] = [
      row('a', 0),
      row('a1', 1, { parentId: 'a' }),
      row('a2', 1, { parentId: 'a' }),
      row('a3', 1, { parentId: 'a' }),
      row('b', 0),
    ]
    expect(projectDrop(rowsWith3Children, 'b', 'a2', INDENT, INDENT, pagesOf(rowsWith3Children))).toEqual({
      parentId: 'a',
      orderedSiblingIds: ['a1', 'b', 'a2', 'a3'],
    })
  })
})

describe('categoryDropTarget — thả trang lên tab nhóm', () => {
  const page = (id: string, extra: Partial<PageMeta> = {}): PageMeta => ({
    id,
    title: id,
    order: 0,
    createdAt: '2026-08-05T00:00:00Z',
    ...extra,
  })
  const pages = [page('root'), page('child', { parentId: 'root' })]

  it('overId không mang tiền tố category: → null (đường projectDrop lo)', () => {
    expect(categoryDropTarget(pages, 'root', 'child')).toBeNull()
  })

  it('trang GỐC thả lên tab nhóm → gán nhóm đó', () => {
    expect(categoryDropTarget(pages, 'root', 'category:c1')).toEqual({ categoryId: 'c1' })
  })

  it('trang GỐC thả lên "Tất cả" → gỡ nhóm (null)', () => {
    expect(categoryDropTarget(pages, 'root', CATEGORY_DROP_ALL_ID)).toEqual({ categoryId: null })
  })

  it('trang CON thả lên tab → null (no-op — nhận nó là âm thầm nâng lên gốc)', () => {
    expect(categoryDropTarget(pages, 'child', 'category:c1')).toBeNull()
  })

  it('activeId không tồn tại → null', () => {
    expect(categoryDropTarget(pages, 'khong-co', 'category:c1')).toBeNull()
  })
})

// Thả trang gốc lên tab "Tất cả"
// lại rơi vào tab nhóm khác. rectIntersection mặc định đo phần giao của RECT
// HÀNG ĐANG KÉO — rộng bằng cả sidebar nên nó giao với MỌI tab cùng lúc — rồi
// chọn tab có diện tích giao lớn nhất, hoàn toàn không đếm xỉa tới con trỏ.
describe('sidebarCollisionDetection — tab nhóm chọn theo CON TRỎ', () => {
  const rect = (left: number, top: number, width: number, height: number): ClientRect => ({
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
  })
  // Dải tab: "Tất cả" hẹp (0–80), "Công việc" rộng hơn vì có thêm nút … (80–220).
  const TAB_ALL = rect(0, 0, 80, 28)
  const TAB_C1 = rect(80, 0, 140, 28)
  const HANG_P2 = rect(0, 280, 260, 32)
  // Hàng đang kéo rộng bằng CẢ SIDEBAR (260) — đây là gốc rễ của bug: dù con
  // trỏ ở đâu trên dải tab, rect này cũng phủ mọi tab cùng lúc.
  const KEO_TREN_DAI_TAB = rect(0, 0, 260, 32)
  // Hàng kéo còn dây dưa lên dải tab trong khi con trỏ đã xuống vùng cây.
  const KEO_VAT_QUA_TAB = rect(0, 0, 260, 320)

  // Khuôn tối thiểu mà pointerWithin/rectIntersection thật sự đọc tới (id +
  // droppableRects) — phần còn lại của DroppableContainer/Active không được
  // đụng tới nên ép kiểu ở đây là an toàn và giữ test thuần.
  function args(pointerCoordinates: { x: number; y: number } | null, collisionRect: ClientRect) {
    const ids = [CATEGORY_DROP_ALL_ID, 'category:c1', 'p2']
    return {
      active: { id: 'p1' } as unknown as Active,
      collisionRect,
      droppableRects: new Map([
        [CATEGORY_DROP_ALL_ID, TAB_ALL],
        ['category:c1', TAB_C1],
        ['p2', HANG_P2],
      ]),
      droppableContainers: ids.map((id) => ({ id }) as unknown as DroppableContainer),
      pointerCoordinates,
    }
  }

  it('con trỏ nằm trong tab "Tất cả" → chọn đúng tab đó, dù tab nhóm giao rect hàng kéo nhiều hơn', () => {
    const a = args({ x: 40, y: 14 }, KEO_TREN_DAI_TAB)
    // Chứng minh nguyên nhân: thuật toán mặc định chọn tab TO HƠN, không phải
    // tab dưới con trỏ — đây chính là cú thả bị gán nhầm lại nhóm cũ.
    expect(rectIntersection(a)[0]?.id).toBe('category:c1')

    expect(sidebarCollisionDetection(a)[0]?.id).toBe(CATEGORY_DROP_ALL_ID)
  })

  it('con trỏ nằm trong tab nhóm → chọn tab nhóm đó', () => {
    expect(sidebarCollisionDetection(args({ x: 150, y: 14 }, KEO_TREN_DAI_TAB))[0]?.id).toBe('category:c1')
  })

  it('con trỏ ngoài mọi tab → không tab nào lọt vào kết quả, cây trang xử lý như cũ', () => {
    const a = args({ x: 40, y: 300 }, KEO_VAT_QUA_TAB)
    // Mặc định vẫn xếp hai tab vào kết quả vì rect hàng kéo phủ lên chúng…
    expect(rectIntersection(a).some((c) => String(c.id).startsWith('category:'))).toBe(true)
    // …còn ở đây tab bị loại hẳn, cây trang quyết định như trước khi có tab.
    expect(sidebarCollisionDetection(a).map((c) => String(c.id))).toEqual(['p2'])
  })

  it('không có toạ độ con trỏ (kéo bằng bàn phím) → vẫn không rơi vào tab theo diện tích', () => {
    expect(sidebarCollisionDetection(args(null, KEO_VAT_QUA_TAB)).map((c) => String(c.id))).toEqual(['p2'])
  })
})
