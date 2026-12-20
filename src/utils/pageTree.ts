import type { PageMeta } from '../collab/workspace'
import { duongDanCongKhai } from '../public/publicSlug'

export interface PageTreeNode {
  page: PageMeta
  children: PageTreeNode[]
}

export interface FlatPageRow {
  page: PageMeta
  depth: number
  hasChildren: boolean
}

export function livePages(pages: readonly PageMeta[]): PageMeta[] {
  return pages.filter((p) => p.deletedAt === undefined)
}

/** Thứ tự anh em chuẩn của toàn app — trùng luật sort của listPages. Trả bản
 * SAO đã sort, không mutate mảng truyền vào (giờ là API dùng chung). */
export function sortSiblings(list: readonly PageMeta[]): PageMeta[] {
  return [...list].sort((a, b) => a.order - b.order || a.createdAt.localeCompare(b.createdAt))
}

/**
 * Dựng cây từ flat list. Hai ca dữ liệu "xấu" PHẢI sống được vì CRDT merge
 * đồng thời có thể tạo ra chúng bất cứ lúc nào:
 *  - mồ côi: parentId trỏ trang không có mặt trong danh sách → coi như gốc;
 *  - chu trình: A→B đồng thời B→A ở hai client → cả cụm không tới được từ
 *    gốc nào; vớt toàn bộ nút chưa thăm về gốc để không mất trang.
 */
export function buildPageTree(pages: readonly PageMeta[]): PageTreeNode[] {
  const ids = new Set(pages.map((p) => p.id))
  const byParent = new Map<string | null, PageMeta[]>()
  for (const page of pages) {
    const key = page.parentId !== undefined && ids.has(page.parentId) ? page.parentId : null
    const bucket = byParent.get(key)
    if (bucket === undefined) byParent.set(key, [page])
    else bucket.push(page)
  }
  const visited = new Set<string>()
  const build = (page: PageMeta): PageTreeNode => {
    visited.add(page.id)
    const children = sortSiblings([...(byParent.get(page.id) ?? [])])
      .filter((c) => !visited.has(c.id)) // chặn chu trình: nút đã thăm không làm con lần nữa
      .map(build)
    return { page, children }
  }
  const roots = sortSiblings([...(byParent.get(null) ?? [])]).map(build)

  // Nút trong chu trình tách rời không tới được từ bất kỳ gốc nào — vớt về gốc
  // Thuật toán: tìm lõi chu trình (các nút tạo vòng khép kín), mark visited cho
  // toàn lõi TRƯỚC build. Vậy khi build đệ quy, lõi không bị "nuốt" làm con của
  // nhau, nhưng con thật (ngoài chu trình) vẫn được lồng bình thường.
  const strandedPages = pages.filter((p) => !visited.has(p.id))
  const coreIds = new Set<string>()
  const byId = new Map(pages.map((p) => [p.id, p]))

  for (const startPage of strandedPages) {
    if (coreIds.has(startPage.id)) continue

    const chain: string[] = [startPage.id]
    let current = startPage.parentId !== undefined ? byId.get(startPage.parentId) : undefined

    while (current) {
      // Nếu gặp nút đã trong chain hiện tại → chu trình
      if (chain.includes(current.id)) {
        const cycleStart = chain.indexOf(current.id)
        for (let i = cycleStart; i < chain.length; i++) {
          coreIds.add(chain[i])
        }
        coreIds.add(current.id)
        break
      }

      chain.push(current.id)

      // Dừng nếu parent đã visited từ root hoặc đã là lõi
      if (visited.has(current.id) || coreIds.has(current.id)) {
        break
      }

      current = current.parentId !== undefined ? byId.get(current.parentId) : undefined
    }
  }

  // Đánh dấu toàn bộ lõi visited trước khi build
  for (const id of coreIds) {
    visited.add(id)
  }

  // Build từ lõi chu trình (mỗi thành viên lõi thành top-level)
  const stranded: PageTreeNode[] = []
  for (const page of sortSiblings(strandedPages)) {
    if (coreIds.has(page.id)) {
      stranded.push(build(page))
    }
  }
  return [...roots, ...stranded]
}

/** Không cắt nhánh nào — mặc định cho caller cũ. */
const KHONG_CAT: ReadonlySet<string> = new Set()

/**
 * Hậu duệ của `id`, không gồm chính nó. `biCat`: KHÔNG đi vào các trang này
 * (và cây dưới chúng): trang có link đích danh cắt nhánh
 * cây công khai, cùng luật với `trongCayCongKhai` ở server. Chính `id` không
 * tự cắt mình (gốc của một link luôn phủ cây dưới nó).
 */
export function getDescendantIds(
  pages: readonly PageMeta[],
  id: string,
  biCat: ReadonlySet<string> = KHONG_CAT,
): string[] {
  const childrenOf = new Map<string, string[]>()
  for (const page of pages) {
    if (page.parentId === undefined) continue
    const bucket = childrenOf.get(page.parentId)
    if (bucket === undefined) childrenOf.set(page.parentId, [page.id])
    else bucket.push(page.id)
  }
  const out: string[] = []
  const seen = new Set<string>([id])
  const queue = [...(childrenOf.get(id) ?? [])]
  while (queue.length > 0) {
    const next = queue.shift() as string
    if (seen.has(next)) continue // chu trình
    seen.add(next)
    if (biCat.has(next)) continue // trang riêng cắt nhánh
    out.push(next)
    queue.push(...(childrenOf.get(next) ?? []))
  }
  return out
}

/**
 * pageId → id trang GỐC công khai đang phủ nó (chính nó nếu được chia sẻ trực
 * tiếp). Nền chung của `idTrongCayCongKhai` (chỉ cần tập id) và
 * `hrefCongKhaiTheoCay` (cần biết gốc mới dựng được `/p/<slug>/<pageId>`) —
 * hai cách đọc của cùng một phép suy quyền, không tách thành hai vòng duyệt.
 *
 * Export vì App còn cần chính bản đồ này để gọi ĐÚNG TÊN gốc trong dialog cảnh
 * báo lúc kéo: tự đi tìm gốc lần nữa là mở đường cho hai chỗ chọn hai gốc khác
 * nhau khi có hai link công khai lồng nhau.
 */
export function gocCongKhaiTheoCay(
  pages: readonly PageMeta[],
  idCongKhai: Iterable<string>,
  biCat: ReadonlySet<string> = KHONG_CAT,
): Map<string, string> {
  const coThat = new Set(pages.map((p) => p.id))
  const out = new Map<string, string>()
  for (const id of idCongKhai) {
    if (!coThat.has(id)) continue
    // Link TRỰC TIẾP luôn thắng (set vô điều kiện): trang vừa có link riêng vừa
    // nằm trong nhánh của trang khác phải dẫn về link của chính nó.
    out.set(id, id)
    // Hậu duệ: gốc gặp TRƯỚC giữ chỗ. Một trang có thể nằm trong nhiều cây công
    // khai lồng nhau; mọi đường đều đọc được như nhau nên chọn đường nào cũng
    // đúng, miễn là ổn định. `biCat` cắt nhánh riêng — xem getDescendantIds.
    for (const con of getDescendantIds(pages, id, biCat)) if (!out.has(con)) out.set(con, id)
  }
  return out
}

/**
 * Mọi trang đọc được công khai theo cây: các trang được chia sẻ trực tiếp cộng
 * toàn bộ hậu duệ của chúng.
 *
 * Nhận `Iterable<string>` (không phải Map) để giữ hàm thuần và test được mà
 * không phải dựng cấu trúc của App. `getDescendantIds` đã chống chu trình sẵn.
 */
export function idTrongCayCongKhai(
  pages: readonly PageMeta[],
  idCongKhai: Iterable<string>,
): Set<string> {
  return new Set(gocCongKhaiTheoCay(pages, idCongKhai).keys())
}

/**
 * pageId → đường dẫn công khai đọc được của trang đó, cho MỌI trang trong cây
 * công khai (không chỉ trang có link riêng). Hình dạng URL do
 * `duongDanCongKhai` giữ, chung với hàm parse ở `public/publicSlug.ts`.
 *
 * Kết quả có thể là TẬP CON của `idTrongCayCongKhai` (một trang thiếu slug thì
 * mất đường dẫn). Chiều phụ thuộc phải giữ đúng như vậy: mất một link là mất
 * đường tắt, còn suy quyền đi vòng qua đây thì một slug hỏng lại lặng lẽ nới
 * quyền — App vì thế dựng `publicTreeIds` từ `gocCongKhaiTheoCay`, không từ
 * tập khoá của hàm này.
 */
export function hrefCongKhaiTheoCay(
  pages: readonly PageMeta[],
  slugTheoTrang: ReadonlyMap<string, string>,
  biCat: ReadonlySet<string> = KHONG_CAT,
): Map<string, string> {
  const out = new Map<string, string>()
  for (const [id, goc] of gocCongKhaiTheoCay(pages, slugTheoTrang.keys(), biCat)) {
    const slug = slugTheoTrang.get(goc)
    if (slug === undefined) continue
    out.set(id, id === goc ? duongDanCongKhai(slug) : duongDanCongKhai(slug, id))
  }
  return out
}

export function getAncestors(pages: readonly PageMeta[], id: string): PageMeta[] {
  const byId = new Map(pages.map((p) => [p.id, p]))
  const chain: PageMeta[] = []
  const seen = new Set<string>([id])
  let current = byId.get(id)
  while (current !== undefined && current.parentId !== undefined) {
    const parent = byId.get(current.parentId)
    if (parent === undefined || seen.has(parent.id)) break // mồ côi hoặc chu trình
    seen.add(parent.id)
    chain.unshift(parent)
    current = parent
  }
  return chain
}

export function flattenTree(
  nodes: readonly PageTreeNode[],
  expanded: ReadonlySet<string>,
): FlatPageRow[] {
  const out: FlatPageRow[] = []
  const walk = (list: readonly PageTreeNode[], depth: number) => {
    for (const node of list) {
      out.push({ page: node.page, depth, hasChildren: node.children.length > 0 })
      if (expanded.has(node.page.id)) walk(node.children, depth + 1)
    }
  }
  walk(nodes, 0)
  return out
}

/** Gốc nhánh của một trang: leo chuỗi parentId tới cùng. Mồ côi (cha không có
 * trong danh sách) coi là gốc. CHU TRÌNH: dừng ở thành viên đầu tiên của vòng
 * gặp trên đường leo, khớp đúng cách buildPageTree đẩy từng thành viên lõi
 * thành top-level riêng — xem lý do đầy đủ tại rootIdFromIndex. */
export function getRootId(pages: readonly PageMeta[], pageId: string): string {
  return rootIdFromIndex(new Map(pages.map((p) => [p.id, p])), pageId)
}

/** Lõi của getRootId nhưng nhận sẵn chỉ mục id→trang: caller lọc cả danh sách
 * (filterPagesByCategory) dựng chỉ mục MỘT lần thay vì một lần cho mỗi trang —
 * đường kéo trong sidebar chạy hàm này theo mỗi pointermove. */
function rootIdFromIndex(byId: ReadonlyMap<string, PageMeta>, pageId: string): string {
  const seen = new Set<string>([pageId])
  let current = byId.get(pageId)

  while (current !== undefined && current.parentId !== undefined) {
    const parent = byId.get(current.parentId)
    if (parent === undefined) break // mồ côi
    // Chu trình: dừng ở thành viên ĐẦU TIÊN của vòng gặp trên đường leo, tức
    // `parent` ngay lúc phát hiện. Không gấp cả lõi về id nhỏ nhất để "mọi
    // thành viên cùng một gốc": buildPageTree đẩy TỪNG thành viên lõi thành
    // top-level riêng, nên làm vậy trang có id lớn hơn bị đọc thành
    // thuộc nhóm của trang kia và biến mất khỏi tab nhóm của chính nó, trong
    // khi tab "Tất cả" vẫn hiện nó. Dừng ở `parent` cho kết quả khớp đúng cây:
    // thành viên lõi tự là gốc của mình, còn con thật của một thành viên lõi
    // leo lên đúng thành viên đó. Vẫn xác định (chỉ phụ thuộc pageId và
    // parentId, giống nhau trên mọi client) nên vẫn CRDT-safe.
    if (seen.has(parent.id)) return parent.id
    seen.add(parent.id)
    current = parent
  }
  return current?.id ?? pageId
}

/** Nhóm của một trang = categoryId của GỐC nhánh (chỉ trang gốc gán,
 * con kế thừa). categoryId đặt nhầm trên trang con không có nghĩa. */
export function getPageCategoryId(pages: readonly PageMeta[], pageId: string): string | null {
  return categoryIdFromIndex(new Map(pages.map((p) => [p.id, p])), pageId)
}

/** getPageCategoryId for every page, built on one shared index (one call per page
 * would rebuild the Map n times). */
export function getPageCategoryIds(pages: readonly PageMeta[]): Map<string, string | null> {
  const byId = new Map(pages.map((p) => [p.id, p]))
  return new Map(pages.map((p) => [p.id, categoryIdFromIndex(byId, p.id)]))
}

/** Lõi của getPageCategoryId dùng chung chỉ mục — xem rootIdFromIndex. */
function categoryIdFromIndex(byId: ReadonlyMap<string, PageMeta>, pageId: string): string | null {
  return byId.get(rootIdFromIndex(byId, pageId))?.categoryId ?? null
}

/** Lọc theo tab: null = "Tất cả" (nguyên danh sách). Lọc theo GỐC nhánh nên
 * tập trả về đóng (đủ cả nhánh) trong mọi cây lành mạnh. Ngoại lệ duy nhất là
 * chu trình do CRDT merge: mỗi thành viên lõi tự là gốc riêng nên chỉ thành
 * viên có nhóm mới vào tập, và trang lọt vào có thể trỏ cha đã bị lọc ra —
 * buildPageTree coi cha vắng mặt là gốc nên vẫn không mất trang.
 *
 * `categoryId` trỏ nhóm đã bị xoá sẽ cho tập RỖNG chứ không phải "Tất cả":
 * người gọi phải tự quy id treo về null trước (App.tsx làm việc đó bằng
 * effectiveCategoryId). */
export function filterPagesByCategory(
  pages: readonly PageMeta[],
  categoryId: string | null,
): PageMeta[] {
  if (categoryId === null) return [...pages]
  // Một chỉ mục cho CẢ lượt lọc: gọi getPageCategoryId từng trang sẽ dựng lại
  // Map trên toàn danh sách n lần (O(n²)) — và hàm này chạy theo mỗi
  // pointermove trong lúc kéo trang ở sidebar.
  const byId = new Map(pages.map((p) => [p.id, p]))
  return pages.filter((p) => categoryIdFromIndex(byId, p.id) === categoryId)
}
