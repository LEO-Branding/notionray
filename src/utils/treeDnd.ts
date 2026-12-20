import { arrayMove } from '@dnd-kit/sortable'
import { pointerWithin, rectIntersection, type CollisionDetection } from '@dnd-kit/core'
import type { PageMeta } from '../collab/workspace'
import type { FlatPageRow } from './pageTree'
import { getDescendantIds, sortSiblings } from './pageTree'

export interface DropTarget {
  parentId: string | null
  orderedSiblingIds: string[]
}

/**
 * Chiếu một thao tác thả trong danh sách phẳng của cây thành (cha mới, thứ tự
 * anh em mới). Kéo dọc chọn vị trí; kéo ngang (offsetX) chọn độ sâu. Trả null
 * khi thả không hợp lệ — gồm thả vào hậu duệ của chính nó (một trang không
 * được làm con cháu của chính nó).
 */
export function projectDrop(
  rows: readonly FlatPageRow[],
  activeId: string,
  overId: string,
  offsetX: number,
  indentWidth: number,
  allPages: readonly PageMeta[],
): DropTarget | null {
  const activeIndex = rows.findIndex((r) => r.page.id === activeId)
  const overIndex = rows.findIndex((r) => r.page.id === overId)
  if (activeIndex === -1 || overIndex === -1) return null

  // Tính trên `rows` — mảng ĐANG HIỂN THỊ (đã qua flattenTree) — chứ không
  // phải danh sách `pages` gốc: overId/parentId suy ra bên dưới đều là id lấy
  // từ `rows`, và forbidden phải khớp đúng tập hậu duệ nhìn thấy được trên
  // UI tại thời điểm kéo (trang con đang thu gọn không thể là target hợp lệ
  // vì người dùng không thấy nó để thả vào).
  const pages = rows.map((r) => r.page)
  const forbidden = new Set(getDescendantIds(pages, activeId))
  if (overId !== activeId && forbidden.has(overId)) return null

  // Danh sách sau khi nhấc active ra và chèn lại tại vị trí over — dùng THẲNG
  // arrayMove của @dnd-kit/sortable (đã có trong dependency) để ngữ nghĩa chèn
  // trùng khớp tuyệt đối với thứ mà sortable báo về qua over.id
  const reordered = arrayMove([...rows], activeIndex, overIndex)
  const newIndex = overIndex

  const prev = reordered[newIndex - 1]
  const next = reordered[newIndex + 1]
  const rawDepth = rows[activeIndex].depth + Math.round(offsetX / indentWidth)
  const maxDepth = prev !== undefined ? prev.depth + 1 : 0
  const minDepth = next !== undefined ? next.depth : 0
  const depth = Math.min(Math.max(rawDepth, minDepth), maxDepth)

  // Cha mới = hàng gần nhất phía trên có depth - 1; không cho nhận hậu duệ làm cha
  let parentId: string | null = null
  for (let i = newIndex - 1; i >= 0; i -= 1) {
    if (reordered[i].depth === depth - 1) {
      parentId = reordered[i].page.id
      break
    }
    if (reordered[i].depth < depth - 1) break
  }
  if (parentId !== null && forbidden.has(parentId)) return null

  // Thứ tự anh em mới phân hai trường hợp:
  //  - Cha KHÔNG đổi (sắp xếp lại trong chính nhóm anh em hiện có): lấy vị trí
  //    vật lý từ `reordered` (arrayMove) — khớp đúng chỗ người dùng vừa kéo tới.
  //  - Cha CÓ đổi (gia nhập nhóm anh em mới, vd thụt vào làm con hoặc kéo ra
  //    làm gốc): nhóm mới trước đó chưa hề chứa active nên KHÔNG dùng vị trí
  //    trong `reordered` (nó phản ánh chỗ chèn trong TOÀN mảng, không phải
  //    trong riêng nhóm anh em mới). Thay vào đó: các anh em hiện có GIỮ
  //    NGUYÊN thứ tự gốc, active chèn NGAY TRƯỚC `over` trong nhóm đó — trừ
  //    khi `over` là hàng CUỐI của nhóm (hoặc không thuộc nhóm), lúc đó
  //    active xếp SAU CÙNG. Một quy tắc duy nhất cho mọi vị trí (đầu/giữa/
  //    cuối), không phân biệt hướng kéo lên/xuống.
  const activeOriginalParent = rows[activeIndex].page.parentId ?? null
  let orderedSiblingIds: string[]
  if (parentId === activeOriginalParent) {
    const visibleOrdered = reordered
      .filter((r, i) => {
        const rDepth = i === newIndex ? depth : r.depth
        const rParent = i === newIndex ? parentId : (r.page.parentId ?? null)
        return rDepth === depth && rParent === parentId
      })
      .map((r) => r.page.id)
    // Hoà lại anh em ĐANG BỊ ẨN (cây lọc theo tab nhóm chỉ đưa vào `rows` các
    // trang thuộc tab hiện tại): ghi order chỉ trên tập nhìn thấy được thì anh
    // em ẩn giữ order cũ và TRÙNG với order vừa ghi — thứ tự của chúng ở tab
    // "Tất cả" đảo lộn dù người dùng không đụng tới. Cách hoà: lấy thứ tự anh
    // em ĐẦY ĐỦ từ `allPages`, giữ nguyên CHỖ của từng trang ẩn, rồi rót các
    // trang đang hiện vào đúng những ô chúng vốn chiếm theo thứ tự mới sau khi
    // kéo. Không lọc ⇒ mọi ô đều là ô của trang đang hiện ⇒ kết quả trùng khít
    // `visibleOrdered`, tức hành vi cũ không đổi.
    const visibleIds = new Set(visibleOrdered)
    const fullSiblings = sortSiblings(
      allPages.filter((p) => (p.parentId ?? null) === parentId),
    ).map((p) => p.id)
    let cursor = 0
    const merged: string[] = []
    for (const id of fullSiblings) {
      if (visibleIds.has(id)) {
        merged.push(visibleOrdered[cursor])
        cursor += 1
      } else {
        merged.push(id)
      }
    }
    // Trang đang hiện mà `allPages` không có (dữ liệu lệch giữa hai nguồn) —
    // không được rơi mất khỏi danh sách ghi order.
    orderedSiblingIds = [...merged, ...visibleOrdered.slice(cursor)]
  } else {
    // Nhóm anh em mới lấy từ `allPages` ĐẦY ĐỦ chứ không phải `rows`: cha đích
    // có thể đang THU GỌN, con của nó vắng mặt trong `rows` — bỏ sót chúng thì
    // trang thả vào nhận order trùng con ẩn và rơi vào giữa nhóm. (`rows` vẫn
    // đúng cho `forbidden` ở trên — xem ghi chú đầu hàm.)
    const siblings = sortSiblings(
      allPages.filter((p) => p.id !== activeId && (p.parentId ?? null) === parentId),
    ).map((p) => p.id)
    const overIndexInSiblings = siblings.indexOf(overId)
    const insertAt =
      overIndexInSiblings === -1 || overIndexInSiblings === siblings.length - 1
        ? siblings.length
        : overIndexInSiblings
    orderedSiblingIds = [...siblings.slice(0, insertAt), activeId, ...siblings.slice(insertAt)]
  }

  return { parentId, orderedSiblingIds }
}

/** Tiền tố id droppable của tab nhóm — CategoryTabs đăng ký, Sidebar nhận diện
 * trong handleDragEnd. projectDrop không hiểu các id này (truyền vào trả null). */
export const CATEGORY_DROP_PREFIX = 'category:'
/** Tab "Tất cả" — thả trang gốc lên đây = GỠ nhóm. */
export const CATEGORY_DROP_ALL_ID = 'category:all'

/**
 * Chiếu thao tác thả lên tab nhóm. Trả null khi: overId không phải tab, hoặc
 * trang kéo KHÔNG phải trang gốc — nhận drop của trang con buộc phải âm thầm
 * nâng nó lên gốc, đổi cấu trúc cây ngoài ý người dùng.
 */
export function categoryDropTarget(
  pages: readonly PageMeta[],
  activeId: string,
  overId: string,
): { categoryId: string | null } | null {
  if (!overId.startsWith(CATEGORY_DROP_PREFIX)) return null
  const active = pages.find((p) => p.id === activeId)
  if (active === undefined || active.parentId !== undefined) return null
  return {
    categoryId: overId === CATEGORY_DROP_ALL_ID ? null : overId.slice(CATEGORY_DROP_PREFIX.length),
  }
}

const isCategoryTab = (id: string | number): boolean => String(id).startsWith(CATEGORY_DROP_PREFIX)

/**
 * Collision detection của DndContext trong Sidebar. Hai loại droppable sống
 * chung một context nhưng cần hai luật khác nhau:
 *
 *  - TAB NHÓM theo CON TRỎ (`pointerWithin`). Mặc định của dnd-kit là
 *    `rectIntersection`: nó đo phần giao giữa RECT CỦA HÀNG ĐANG KÉO và từng
 *    droppable rồi lấy diện tích lớn nhất. Hàng kéo rộng bằng cả sidebar nên
 *    nó giao với MỌI tab cùng lúc, và tab thắng là tab TO NHẤT (tab nhóm có
 *    thêm nút … nên rộng hơn "Tất cả") chứ không phải tab dưới con trỏ. Hậu
 *    quả đã tái hiện trên browser: thả giữa tab "Tất cả" để gỡ nhóm lại bị
 *    gán ngược về nhóm cũ, và với ≥2 nhóm thì chiều gán cũng trúng tab kề bên.
 *  - CÂY TRANG giữ nguyên `rectIntersection` như trước — hàng cây cao bằng
 *    nhau và xếp dọc nên chọn theo diện tích giao là đúng, đổi sang con trỏ sẽ
 *    làm hỏng cảm giác kéo-sắp-xếp hiện có.
 *
 * Tab luôn được hỏi TRƯỚC và chỉ trả về khi con trỏ thật sự nằm trong nó; nếu
 * không, tab bị loại hẳn khỏi vòng còn lại để diện tích giao của chúng không
 * chen vào kết quả của cây trang.
 */
export const sidebarCollisionDetection: CollisionDetection = (args) => {
  const tabs = args.droppableContainers.filter((c) => isCategoryTab(c.id))
  if (tabs.length > 0) {
    const tabHits = pointerWithin({ ...args, droppableContainers: tabs })
    if (tabHits.length > 0) return tabHits
  }
  return rectIntersection({
    ...args,
    droppableContainers: args.droppableContainers.filter((c) => !isCategoryTab(c.id)),
  })
}
