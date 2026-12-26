import * as Y from 'yjs'
import { docCauHinhCot } from './cauHinhCot.js'

/**
 * Một trang trong workspace doc, ở dạng server cần để trả lời câu hỏi quyền.
 *
 * KHÔNG dùng lại `PageMeta` của client: `src/collab/workspace.ts` nằm ngoài
 * rootDir của build server, và server chỉ cần đúng mấy field này.
 */
export interface PageNode {
  id: string
  title: string
  icon: string | null
  parentId: string | null
  order: number
  createdAt: string
  deleted: boolean
  /** Kiểu trình bày công khai; chỉ có tác dụng ở trang GỐC của link. */
  layout: 'note' | 'doc'
  /** Màu chủ đạo '#rrggbb' đã kiểm dạng, null nếu chưa đặt hoặc không hợp lệ. */
  accent: string | null
  /** Luật tô màu bảng của CHÍNH trang này, dạng chuỗi JSON đã kiểm. */
  cauHinhCot: string | null
}

/**
 * Đọc map `pages` của workspace doc thành chỉ mục id → node.
 *
 * Cùng đường với `orphanGc.livePageDocNames`: decode bằng `yjs` thuần, không
 * cần BlockNote. Khác ở chỗ nó đọc cả `parentId`/`deletedAt` để dựng được quan
 * hệ cha–con.
 */
export function docCayTrang(workspaceData: Uint8Array): Map<string, PageNode> {
  const doc = new Y.Doc()
  try {
    Y.applyUpdate(doc, workspaceData)
    const out = new Map<string, PageNode>()
    doc.getMap('pages').forEach((entry, id) => {
      if (!(entry instanceof Y.Map)) return
      const parentId = entry.get('parentId')
      const icon = entry.get('icon')
      const order = entry.get('order')
      const createdAt = entry.get('createdAt')
      const layout = entry.get('layout')
      const accent = entry.get('accent')
      out.set(id, {
        id,
        title: String(entry.get('title') ?? ''),
        icon: typeof icon === 'string' ? icon : null,
        parentId: typeof parentId === 'string' ? parentId : null,
        order: typeof order === 'number' ? order : 0,
        createdAt: typeof createdAt === 'string' ? createdAt : '',
        deleted: typeof entry.get('deletedAt') === 'string',
        layout: layout === 'doc' ? 'doc' : 'note',
        // Kiểm dạng NGAY Ở ĐÂY: giá trị này đi ra route công khai không auth
        // rồi vào thuộc tính style của trình duyệt người xem. Client kiểm lần
        // nữa, cố ý — hai đầu, vì mỗi đầu đều có thể bị bỏ qua trong tương lai.
        accent: typeof accent === 'string' && /^#[0-9a-f]{6}$/i.test(accent) ? accent : null,
        cauHinhCot: docCauHinhCot(entry.get('cauHinhCot')),
      })
    })
    return out
  } finally {
    doc.destroy()
  }
}

/** Không có trang nào bị cắt — mặc định cho caller cũ và test thuần. */
const KHONG_CAT: ReadonlySet<string> = new Set()

/**
 * `pageId` có đọc được qua link công khai của `rootId` không?
 *
 * Điều kiện: là chính `rootId` hoặc hậu duệ của nó, VÀ không trang nào trên
 * đường leo (kể cả hai đầu) bị xoá mềm — trang trong thùng rác không được rò ra
 * internet, và xoá một trang giữa chuỗi phải cắt luôn nhánh dưới nó.
 *
 * `biCat` (F2): pageId của các trang có link
 * `dich_danh` CỦA CÙNG OWNER. Trang đặt "Chỉ người được mời" cắt nhánh cây công
 * khai của tổ tiên y như trang đã xoá — nếu không, ai cầm link công khai của
 * cha vẫn đọc trọn trang riêng (và cả cây dưới nó) qua `/p/<cha>/<riêng>`. Gốc
 * `rootId` KHÔNG tự cắt mình: người được mời mở đúng link riêng thì đọc được
 * cả cây dưới nó (trừ nhánh riêng khác, nếu có).
 *
 * `daTham` KHÔNG phải phòng thủ thừa: chu trình cha–con sinh ra được bằng CRDT
 * merge (hai thiết bị kéo đồng thời), và route gọi hàm này không có auth — thiếu
 * guard thì một URL đủ treo cả request.
 */
export function trongCayCongKhai(
  cay: ReadonlyMap<string, PageNode>,
  rootId: string,
  pageId: string,
  biCat: ReadonlySet<string> = KHONG_CAT,
): boolean {
  const goc = cay.get(rootId)
  if (goc === undefined || goc.deleted) return false
  const daTham = new Set<string>()
  let hienTai = cay.get(pageId)
  while (hienTai !== undefined) {
    if (hienTai.deleted) return false
    if (hienTai.id === rootId) return true
    if (biCat.has(hienTai.id)) return false // trang riêng cắt nhánh (kiểm SAU gốc: gốc không tự cắt)
    if (daTham.has(hienTai.id)) return false // chu trình
    daTham.add(hienTai.id)
    hienTai = hienTai.parentId === null ? undefined : cay.get(hienTai.parentId)
  }
  return false // hết cha mà chưa gặp gốc, hoặc parentId mồ côi
}

/**
 * True when the page or any of its ancestors is trashed. Trashing marks every descendant,
 * except a child another device created at that same moment: it only shows through its parent.
 * An orphaned parent or a cycle is not trashed; `daTham` ends the walk (CRDT merges can make cycles).
 */
export function coToTienDaXoa(cay: ReadonlyMap<string, PageNode>, pageId: string): boolean {
  const daTham = new Set<string>()
  let hienTai = cay.get(pageId)
  while (hienTai !== undefined && !daTham.has(hienTai.id)) {
    if (hienTai.deleted) return true
    daTham.add(hienTai.id)
    hienTai = hienTai.parentId === null ? undefined : cay.get(hienTai.parentId)
  }
  return false
}

/**
 * Quyết định DUY NHẤT về "trang này có đọc được qua link công khai của gốc
 * không" — dùng chung cho route JSON (`publicLinks.ts`) và route vỏ HTML
 * (`app.ts`).
 *
 * Trước đây hai route tự tính lấy, bằng hai cách encode khác nhau (một bên
 * discriminated union, một bên sentinel `title === null`), và không gì buộc
 * chúng khớp nhau. Thêm một điều kiện gate mới ở một bên là bên kia lặng lẽ
 * lệch — cụ thể là `og:title` của vỏ HTML vẫn khoe tiêu đề trang mà JSON đã
 * từ chối, và trình unfurl (Slack/Zalo) đọc đúng cái vỏ đó.
 *
 * Ba kết quả, KHÔNG phải hai: `'goc'` tách khỏi `'trong-cay'` vì hai ca này lấy
 * title/icon từ hai NGUỒN khác nhau — gốc lấy từ hàng `public_links` (bản sao
 * chủ trang đã chốt lúc chia sẻ, còn dùng được cả khi workspace doc chưa đồng
 * bộ), trang con lấy từ cây. Gộp lại thì mất chính khác biệt đó.
 */
export function quyetDinhDocTrang(
  cay: ReadonlyMap<string, PageNode>,
  rootPageId: string,
  pageId: string,
  biCat: ReadonlySet<string> = KHONG_CAT,
): 'goc' | 'trong-cay' | 'tu-choi' {
  // Gốc đã vào thùng rác ⇒ link chết, kể cả khi hàng `public_links` còn sót.
  // Chỉ chặn khi TRA ĐƯỢC node và nó `deleted`: cây rỗng vì workspace doc chưa
  // đồng bộ là "không biết", không phải "đã xoá".
  const goc = cay.get(rootPageId)
  if (goc !== undefined && goc.deleted) return 'tu-choi'
  if (pageId === rootPageId) return 'goc'
  return trongCayCongKhai(cay, rootPageId, pageId, biCat) ? 'trong-cay' : 'tu-choi'
}

/**
 * Con TRỰC TIẾP còn sống, theo đúng thứ tự anh em của app (order rồi createdAt).
 * `biCat`: con có link riêng không được liệt kê (cùng lý do `trongCayCongKhai`).
 */
export function conTrucTiep(
  cay: ReadonlyMap<string, PageNode>,
  pageId: string,
  biCat: ReadonlySet<string> = KHONG_CAT,
): PageNode[] {
  const out: PageNode[] = []
  for (const node of cay.values()) {
    if (node.parentId === pageId && !node.deleted && !biCat.has(node.id)) out.push(node)
  }
  return out.sort((a, b) => a.order - b.order || a.createdAt.localeCompare(b.createdAt))
}

/** Tên node của inline content `@trang` trong Y.Xml — xem docblock hàm dưới. */
const NODE_PAGE_LINK = 'pageLink'

/**
 * Mọi pageId được `@`-nhắc trong nội dung một trang.
 *
 * Đọc THÔ cây Y.Xml, không qua BlockNote: `@blocknote/core` không có trong
 * server/package.json, và module `dist/yjs.js` của nó tham chiếu `document`
 * (project vitest 'server' chạy environment 'node', không có DOM).
 *
 * KHÔNG dùng `fragment.toString()` + regex: toString() hạ chữ hoa thành
 * `<pagelink>`, nên regex viết theo `pageLink` khớp KHÔNG GÌ CẢ và hàm trả về
 * mảng rỗng — im lặng, không lỗi nào, mọi mention mất tên trên production.
 * `nodeName` mới giữ đúng chữ hoa. Hình dạng này được
 * `src/pageLinkWireFormat.test.ts` khoá lại bằng BlockNote thật.
 *
 * `duyet` dưới đây và `timPageLink` trong file test đó CỐ Ý trùng hình — ĐỪNG
 * trích thành một helper dùng chung. Bài test kia là phép kiểm CHỨNG NGƯỢC:
 * nó dựng dữ liệu bằng BlockNote thật rồi soi xem hàm này có đọc ra đúng
 * không. Cho cả hai gọi chung một implementation là biến nó thành tautology —
 * BlockNote đổi cách lưu, cả sản phẩm lẫn test cùng đọc sai theo cùng một
 * kiểu, và bài test vẫn xanh.
 */
/**
 * Tập pageId bị cắt khỏi cây công khai của `rootPageId`: mọi trang có link
 * `dich_danh` của owner, TRỪ chính gốc. `docName` dạng `<owner>/page:<id>`;
 * tên không đúng dạng bị bỏ qua (không có trang nào để cắt).
 */
export function tapBiCat(docNamesLinkRieng: readonly string[], rootPageId: string): ReadonlySet<string> {
  const out = new Set<string>()
  for (const docName of docNamesLinkRieng) {
    const viTri = docName.indexOf('/page:')
    if (viTri < 0) continue
    const id = docName.slice(viTri + '/page:'.length)
    if (id !== '' && id !== rootPageId) out.add(id)
  }
  return out
}

export function pageIdTrongDoc(doc: Y.Doc): string[] {
  const ids = new Set<string>()
  const duyet = (node: Y.XmlFragment | Y.XmlElement): void => {
    node.forEach((child) => {
      if (!(child instanceof Y.XmlElement)) return
      if (child.nodeName === NODE_PAGE_LINK) {
        const id = child.getAttribute('pageId')
        if (typeof id === 'string' && id !== '') ids.add(id)
      }
      duyet(child)
    })
  }
  duyet(doc.getXmlFragment('document-store'))
  return [...ids]
}

/** Bản nhận bytes — cho test và caller chưa có Y.Doc. Route KHÔNG dùng bản này:
 *  nó đã decode doc rồi, gọi đây là decode lần hai trên mọi request công khai. */
export function pageIdDuocMention(pageData: Uint8Array): string[] {
  const doc = new Y.Doc()
  try {
    Y.applyUpdate(doc, pageData)
    return pageIdTrongDoc(doc)
  } finally {
    doc.destroy()
  }
}
