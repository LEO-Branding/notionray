import * as Y from 'yjs'
import { getDescendantIds } from '../utils/pageTree'
import { createId } from '../utils/id'
import { serializeCauHinhCot, demMucBiBo, type CauHinhCot } from '../blocknote/cot/cotModel'
import {
  laTrangThaiBai, laSeoRong, parseSeoBai, serializeSeoBai, gopTruongSeo,
  chuanHoaDichPhatHanh, chuanHoaGhiChuPhatHanh, laHenDang,
  type SeoBai, type TrangThaiBai, type PatchSeo,
} from './baiBlog'
import { chuanHoaLienKet } from './lienKet'
import { chuanHoaTomTat } from './tomTat'
import { chuanHoaNhan, chuanHoaMotNhan, khoaNhan, kiemTraNhan, TRAN_NHAN_MANG, TRAN_NHAN_MUC } from './nhan'
export { laHenDang } from './baiBlog'

/** Kiểu trình bày của trang khi xem qua link công khai. */
export type PageLayout = 'note' | 'doc'

export interface PageMeta {
  id: string
  title: string
  order: number
  createdAt: string
  /** Trang cha; thiếu = trang gốc. Thêm ở Phase 7 — dữ liệu cũ tự hợp lệ. */
  parentId?: string
  /** Emoji đại diện; thiếu = không icon. */
  icon?: string
  /** Nhóm (tab sidebar) — CHỈ có nghĩa với trang gốc; trang con suy ra từ gốc
   * nhánh (pageTree.getPageCategoryId). Trỏ nhóm đã xoá = chưa phân loại. */
  categoryId?: string
  /** Mốc xoá mềm (ISO). Thiếu = trang sống. Quá TRASH_GRACE_MS sẽ bị purge. */
  deletedAt?: string
  /** Kiểu trình bày khi xem qua link công khai. Thiếu = 'note' (như từ trước
   * tới nay) — chỉ trang gốc của link mới có tác dụng, xem publicLinks.ts. */
  layout?: PageLayout
  /** Màu chủ đạo '#rrggbb' của kiểu tài liệu. Thiếu = navy mặc định. */
  accent?: string
  /** Luật tô màu + danh sách lựa chọn theo tên cột, dạng chuỗi JSON thô.
   *  Đọc/ghi qua `parseCauHinhCot`/`setCauHinhCot` — KHÔNG parse tay tại chỗ
   *  dùng. Thiếu = trang không có luật nào. */
  cauHinhCot?: string
  /** Trạng thái luồng bài blog. Thiếu = trang thường,
   *  ngoài luồng. Giá trị lạ từ CRDT merge bị tầng đọc bỏ qua như `layout`. */
  trangThaiBai?: TrangThaiBai
  /** Khối SEO bản VI, đã parse. Lưu trong Y.Map dạng MỘT chuỗi JSON (field
   *  'seo', khuôn `cauHinhCot`) — sửa đồng thời từ hai máy là LWW CẢ KHỐI,
   *  chấp nhận cho app một người dùng. Đọc/ghi qua parseSeoBai/serializeSeoBai,
   *  KHÔNG parse tay tại chỗ dùng. */
  seo?: SeoBai
  /** Tên các web đích của bài — mảng chuỗi THUẦN trong Y.Map (LWW
   *  cả mảng, chấp nhận cho app một người dùng). Rỗng/vắng = đích mặc định của
   *  dispatcher. Đọc qua chuanHoaDichPhatHanh — mục hỏng bị bỏ, không khoá panel. */
  dichPhatHanh?: string[]
  /** Ghi chú kết quả phát hành — DISPATCHER ghi qua PATCH agent, UI chỉ hiển
   *  thị. Là bản chiếu của ledger của dispatcher, không phải nguồn sự thật. */
  ghiChuPhatHanh?: string
  /** Thời điểm xuất bản hẹn trước (ISO 8601 UTC, đuôi `Z`) — agent ghi, dispatcher
   *  đọc để đăng đúng slot. Đọc qua `laHenDang`; giá trị lạ bị bỏ. */
  henDang?: string
  /** Có khoá `henDang` mà giá trị không qua `laHenDang` (khi đó `henDang` vắng).
   *  Không bỏ im lặng như các trường khác: dispatcher đọc vắng `henDang` là "đăng
   *  ngay", nên cờ này cho nó chuyển bài sang `loi_dang`. Chỉ sinh ở tầng đọc. */
  henDangLoi?: true
  /** Ngôn ngữ bản gốc của bài; vắng = 'vi' (bài viết tay). Chỉ nhận 'vi' | 'en'. */
  ngonNguGoc?: 'vi' | 'en'
  /** Tóm tắt một câu của trang — dòng của trang trong
   *  "index" mà agent đọc qua `GET /pages`. Agent ghi qua PATCH/POST; UI chưa
   *  hiện. ≤ TRAN_TOM_TAT, một dòng — đọc qua chuanHoaTomTat. */
  tomTat?: string
  /** Chỉ mục liên kết DẪN XUẤT: pageId mà nội dung trang
   *  này `@`-nhắc tới. Ghi bởi editor (debounce) và API agent sau mỗi lượt ghi;
   *  tự chữa khi mở trang. Mảng chuỗi thuần như `dichPhatHanh`.
   *
   *  VẮNG MẶT GỘP HAI NGHĨA, không phân biệt được: (a) đã quét, trang không
   *  trỏ tới ai; (b) CHƯA từng quét — trang có trước tính năng này và chưa mở
   *  lại lần nào, chưa qua lượt ghi nào của API agent, chưa bấm "Xây lại chỉ
   *  mục". Đừng suy ra "không có liên kết" từ trường vắng; nơi cần chắc chắn
   *  thì chạy "Xây lại chỉ mục" trước. Backlink của X = mọi trang sống có
   *  `lienKet` chứa X. */
  lienKet?: string[]
  /** Nhãn tự do của trang — mảng chuỗi THUẦN như
   *  `dichPhatHanh`, gán cho BẤT KỲ trang, KHÔNG kế thừa (khác category).
   *  Hiển thị giữ hoa/thường; trùng nhau xét theo `khoaNhan` (src/collab/nhan.ts).
   *  Đọc qua `chuanHoaNhan` — mục hỏng bị bỏ. Ghi qua `setNhan` (ném khi vượt
   *  trần 20 nhãn / 40 ký tự). Thiếu = không nhãn. */
  nhan?: string[]
  /** Id YouTube (11 ký tự `[A-Za-z0-9_-]`) của trang lồng tiếng — thẻ video ở
   *  `/dubbing` lấy ảnh bìa từ đây. Ghi khi "Thêm video" tạo trang. KHÔNG đi qua
   *  export/import: chỗ thứ tư của đường nhập là `src/persistence/storage.ts`
   *  (protected path); mất trường sau nhập chỉ mất ảnh bìa, thẻ rơi về ref của
   *  tệp lồng tiếng / ô nền. Đọc qua `chuanHoaVideoId`. */
  videoId?: string
}

const DANG_VIDEO_ID = /^[A-Za-z0-9_-]{11}$/

/** Giá trị lạ (CRDT merge từ bản app khác, dữ liệu hỏng) coi như không có,
 *  chứ không đẩy chuỗi rác vào URL ảnh bìa. */
export function chuanHoaVideoId(x: unknown): string | undefined {
  return typeof x === 'string' && DANG_VIDEO_ID.test(x) ? x : undefined
}

/** PHẢI bằng ORPHAN_GRACE_MS của server/src/orphanGc.ts — thùng rác client hết
 * hạn thì meta bị purge, content doc thành mồ côi và GC server dọn nốt. */
export const TRASH_GRACE_MS = 30 * 24 * 60 * 60 * 1000

/**
 * Dạng hợp lệ của `accent`. Khai TẠI CHỖ chứ không import từ `src/public/`:
 * gate `publicBundleIsolation` cấm entry công khai chạm `src/collab/**`, nên
 * hai tầng không thể dùng chung một hằng. Trùng lặp regex ở ba tầng (đây,
 * server, `PublicPage`) là CỐ Ý — giữ nguyên thế.
 */
const DANG_ACCENT = /^#[0-9a-f]{6}$/i

const pagesMap = (doc: Y.Doc): Y.Map<Y.Map<unknown>> => doc.getMap('pages')
const metaMap = (doc: Y.Doc): Y.Map<unknown> => doc.getMap('meta')

export function listPages(doc: Y.Doc): PageMeta[] {
  const out: PageMeta[] = []
  pagesMap(doc).forEach((entry, id) => {
    const meta: PageMeta = {
      id,
      title: String(entry.get('title') ?? ''),
      order: Number(entry.get('order') ?? 0),
      createdAt: String(entry.get('createdAt') ?? ''),
    }
    const parentId = entry.get('parentId')
    if (typeof parentId === 'string') meta.parentId = parentId
    const icon = entry.get('icon')
    if (typeof icon === 'string') meta.icon = icon
    const categoryId = entry.get('categoryId')
    if (typeof categoryId === 'string') meta.categoryId = categoryId
    const deletedAt = entry.get('deletedAt')
    if (typeof deletedAt === 'string') meta.deletedAt = deletedAt
    // Chỉ nhận đúng 'doc': giá trị lạ (CRDT merge từ bản app khác, dữ liệu
    // hỏng) coi như không có, chứ không đẩy chuỗi rác lên tới CSS.
    if (entry.get('layout') === 'doc') meta.layout = 'doc'
    // Kiểm CẢ DẠNG chứ không chỉ kiểu: một chuỗi rác lọt qua đây sẽ hiện thẳng
    // trong ô hex của bảng chia sẻ, và bấm nút "Tài liệu" (`ápMau(accent ?? …)`)
    // sẽ ghi lại chính chuỗi rác đó thay vì rơi về navy mặc định.
    const accent = entry.get('accent')
    if (typeof accent === 'string' && DANG_ACCENT.test(accent)) meta.accent = accent
    const cauHinhCot = entry.get('cauHinhCot')
    if (typeof cauHinhCot === 'string') meta.cauHinhCot = cauHinhCot
    const trangThaiBai = entry.get('trangThaiBai')
    if (laTrangThaiBai(trangThaiBai)) meta.trangThaiBai = trangThaiBai
    const seo = parseSeoBai(entry.get('seo'))
    if (seo !== undefined) meta.seo = seo
    const dich = chuanHoaDichPhatHanh(entry.get('dichPhatHanh'))
    if (dich !== undefined) meta.dichPhatHanh = dich
    const ghiChu = chuanHoaGhiChuPhatHanh(entry.get('ghiChuPhatHanh'))
    if (ghiChu !== undefined) meta.ghiChuPhatHanh = ghiChu
    const henDang = entry.get('henDang')
    if (laHenDang(henDang)) meta.henDang = henDang
    else if (entry.has('henDang')) meta.henDangLoi = true
    const ngonNguGoc = entry.get('ngonNguGoc')
    if (ngonNguGoc === 'vi' || ngonNguGoc === 'en') meta.ngonNguGoc = ngonNguGoc
    const tomTat = chuanHoaTomTat(entry.get('tomTat'))
    if (tomTat !== undefined) meta.tomTat = tomTat
    const lienKet = chuanHoaLienKet(entry.get('lienKet'))
    if (lienKet !== undefined) meta.lienKet = lienKet
    const nhan = chuanHoaNhan(entry.get('nhan'))
    if (nhan !== undefined) meta.nhan = nhan
    const videoId = chuanHoaVideoId(entry.get('videoId'))
    if (videoId !== undefined) meta.videoId = videoId
    out.push(meta)
  })
  return out.sort((a, b) => a.order - b.order || a.createdAt.localeCompare(b.createdAt))
}

/**
 * Tạo mới hoặc cập nhật metadata một trang.
 *
 * Khi entry đã tồn tại thì set từng trường thay vì thay nguyên `Y.Map`. Thay
 * nguyên map là một thao tác CRDT khác hẳn: nó xoá đối tượng cũ và tạo đối
 * tượng mới, nên chỉnh sửa đồng thời từ tab khác (đổi tên, đổi thứ tự) trên
 * entry cũ sẽ bị vứt trọn thay vì hoà vào — và mỗi lần như vậy để lại một
 * tombstone cho toàn bộ map con.
 *
 * CẢNH BÁO HỢP ĐỒNG: đây là upsert GHI TOÀN PHẦN, không phải patch từng
 * phần. Gọi hàm này trên một trang ĐÃ TỒN TẠI mà không truyền lại
 * `parentId`/`icon`/`deletedAt` hiện có sẽ XOÁ các trường đó khỏi entry (xem
 * nhánh set bên dưới — field vắng mặt trong `meta` luôn bị `delete`).
 * Mọi call site hiện tại chỉ upsert cho id MỚI (trang chưa từng có entry) nên
 * an toàn; caller tương lai cập nhật trang đã tồn tại phải tự đọc entry cũ
 * (`listPages`) rồi merge trước khi gọi, không được coi đây là partial update.
 */
export function upsertPageMeta(doc: Y.Doc, meta: PageMeta): void {
  doc.transact(() => {
    const existing = pagesMap(doc).get(meta.id)
    const entry = existing ?? new Y.Map<unknown>()
    entry.set('title', meta.title)
    entry.set('order', meta.order)
    entry.set('createdAt', meta.createdAt)
    if (meta.parentId !== undefined) entry.set('parentId', meta.parentId)
    else entry.delete('parentId')
    if (meta.icon !== undefined) entry.set('icon', meta.icon)
    else entry.delete('icon')
    if (meta.categoryId !== undefined) entry.set('categoryId', meta.categoryId)
    else entry.delete('categoryId')
    if (meta.deletedAt !== undefined) entry.set('deletedAt', meta.deletedAt)
    else entry.delete('deletedAt')
    if (meta.layout !== undefined) entry.set('layout', meta.layout)
    else entry.delete('layout')
    if (meta.accent !== undefined) entry.set('accent', meta.accent)
    else entry.delete('accent')
    if (meta.cauHinhCot !== undefined) entry.set('cauHinhCot', meta.cauHinhCot)
    else entry.delete('cauHinhCot')
    if (meta.trangThaiBai !== undefined) entry.set('trangThaiBai', meta.trangThaiBai)
    else entry.delete('trangThaiBai')
    if (meta.seo !== undefined && !laSeoRong(meta.seo)) entry.set('seo', serializeSeoBai(meta.seo))
    else entry.delete('seo')
    // Sao chép mảng khi ghi: Y.Map giữ đúng tham chiếu được set, caller giữ
    // mảng gốc rồi push thêm là sửa CRDT ngoài transact.
    if (meta.dichPhatHanh !== undefined && meta.dichPhatHanh.length > 0)
      entry.set('dichPhatHanh', [...meta.dichPhatHanh])
    else entry.delete('dichPhatHanh')
    if (meta.ghiChuPhatHanh !== undefined && meta.ghiChuPhatHanh !== '')
      entry.set('ghiChuPhatHanh', meta.ghiChuPhatHanh)
    else entry.delete('ghiChuPhatHanh')
    if (meta.henDang !== undefined && meta.henDang !== '') entry.set('henDang', meta.henDang)
    else entry.delete('henDang')
    if (meta.ngonNguGoc !== undefined) entry.set('ngonNguGoc', meta.ngonNguGoc)
    else entry.delete('ngonNguGoc')
    if (meta.tomTat !== undefined && meta.tomTat !== '') entry.set('tomTat', meta.tomTat)
    else entry.delete('tomTat')
    if (meta.lienKet !== undefined && meta.lienKet.length > 0) entry.set('lienKet', [...meta.lienKet])
    else entry.delete('lienKet')
    if (meta.nhan !== undefined && meta.nhan.length > 0) entry.set('nhan', [...meta.nhan])
    else entry.delete('nhan')
    if (meta.videoId !== undefined) entry.set('videoId', meta.videoId)
    else entry.delete('videoId')
    if (existing === undefined) pagesMap(doc).set(meta.id, entry)
  })
}

export function renamePageMeta(doc: Y.Doc, id: string, title: string): void {
  const entry = pagesMap(doc).get(id)
  if (entry !== undefined) entry.set('title', title)
}

export function softDeletePageTree(doc: Y.Doc, id: string, deletedAt: string): string[] {
  const candidates = [id, ...getDescendantIds(listPages(doc), id)]
  const marked: string[] = []
  doc.transact(() => {
    for (const pid of candidates) {
      const entry = pagesMap(doc).get(pid)
      if (entry === undefined) continue
      // Con đã nằm sẵn trong thùng rác (xoá riêng trước đó) giữ nguyên mốc xoá
      // cũ: ghi đè sẽ làm restore cha hồi sinh nó và đặt lại đồng hồ purge 30
      // ngày của nó từ đầu.
      if (entry.get('deletedAt') !== undefined) continue
      entry.set('deletedAt', deletedAt)
      marked.push(pid)
    }
  })
  return marked
}

export function restorePageTree(doc: Y.Doc, id: string): void {
  const pages = listPages(doc)
  const ids = [id, ...getDescendantIds(pages, id)]
  doc.transact(() => {
    const root = pagesMap(doc).get(id)
    if (root === undefined) return
    // Cha không còn sống (đang trong thùng rác hoặc đã xoá vĩnh viễn) → nâng
    // nhánh lên gốc, tránh khôi phục ra một trang vô hình dưới cha đã chết.
    const parentId = root.get('parentId')
    if (typeof parentId === 'string') {
      const parent = pages.find((p) => p.id === parentId)
      if (parent === undefined || parent.deletedAt !== undefined) root.delete('parentId')
    }
    // Chỉ gỡ deletedAt của hậu duệ bị kéo theo trong CÙNG lần xoá cha (mốc
    // trùng với gốc nhánh) — con người dùng đã xoá riêng (mốc khác) ở lại
    // thùng rác, không bị hồi sinh ngoài ý muốn.
    const rootDeletedAt = root.get('deletedAt')
    root.delete('deletedAt')
    for (const pid of ids) {
      const entry = pagesMap(doc).get(pid)
      if (entry !== undefined && entry.get('deletedAt') === rootDeletedAt) entry.delete('deletedAt')
    }
  })
}

export function hardDeletePageTree(doc: Y.Doc, id: string): string[] {
  const ids = [id, ...getDescendantIds(listPages(doc), id)]
  const removed: string[] = []
  doc.transact(() => {
    for (const pid of ids) {
      if (pagesMap(doc).has(pid)) {
        pagesMap(doc).delete(pid)
        removed.push(pid)
      }
    }
  })
  return removed
}

export function purgeExpiredTrash(doc: Y.Doc, nowMs: number, graceMs: number = TRASH_GRACE_MS): string[] {
  const expired = listPages(doc).filter((p) => {
    if (p.deletedAt === undefined) return false
    const ts = Date.parse(p.deletedAt)
    // deletedAt hỏng (không parse được) coi là quá hạn: NaN làm mọi phép so
    // sánh trả false → trang kẹt trong thùng rác vĩnh viễn, không ai dọn được.
    // Log riêng (khác purge thường) để nếu có báo cáo "mất trang bất ngờ" thì
    // truy được ngay nguyên nhân là timestamp hỏng chứ không phải hết 30 ngày.
    if (Number.isNaN(ts)) {
      console.warn(
        `[workspace] Page "${p.id}" has an unreadable deletedAt ("${p.deletedAt}") — purging now instead of leaving it stuck in the trash forever.`,
      )
      return true
    }
    return nowMs - ts > graceMs
  })
  doc.transact(() => {
    for (const p of expired) pagesMap(doc).delete(p.id)
  })
  return expired.map((p) => p.id)
}

export function movePageMeta(
  doc: Y.Doc,
  id: string,
  parentId: string | null,
  orderedSiblingIds: string[],
): void {
  // Guard chu trình ở tầng GHI — hàng rào UI (projectDrop) chỉ che call site
  // hiện tại; một call site tương lai tạo chu trình sẽ được buildPageTree âm
  // thầm "sửa" bằng cách vứt trang lên gốc, không ai phát hiện ra lỗi.
  if (parentId !== null) {
    if (
      parentId === id ||
      !pagesMap(doc).has(parentId) ||
      getDescendantIds(listPages(doc), id).includes(parentId)
    ) {
      console.warn(
        `[workspace] Skipping movePageMeta("${id}"): new parent "${parentId}" is the page itself, one of its descendants, or does not exist.`,
      )
      return
    }
  }
  doc.transact(() => {
    const entry = pagesMap(doc).get(id)
    if (entry === undefined) return
    if (parentId === null) entry.delete('parentId')
    else entry.set('parentId', parentId)
    orderedSiblingIds.forEach((sid, index) => {
      pagesMap(doc).get(sid)?.set('order', index)
    })
  })
}

export function setPageIcon(doc: Y.Doc, id: string, icon: string | null): void {
  const entry = pagesMap(doc).get(id)
  if (entry === undefined) return
  if (icon === null) entry.delete('icon')
  else entry.set('icon', icon)
}

/**
 * Đặt kiểu trình bày công khai cho một trang — khuôn giống `setPageIcon`.
 *
 * KHÔNG đi qua `upsertPageMeta`: hàm đó ghi TOÀN PHẦN, nên gọi nó ở đây sẽ xoá
 * `parentId`/`icon`/`categoryId` của trang nếu caller không truyền lại (xem
 * cảnh báo hợp đồng trong docblock của nó).
 *
 * 'note' + null XOÁ hẳn hai trường thay vì lưu giá trị mặc định: mặc định
 * không nằm trong dữ liệu thì mọi trang cũ và mọi trang mới đều nhất quán, và
 * đọc ở server không phải phân biệt "chưa đặt" với "đặt về mặc định".
 *
 * Hai tham số ĐỘC LẬP: `'note'` kèm một `accent` khác null giữ lại màu dưới
 * dạng mồ côi, và đó chính là đường mà nút "Ghi chú" của bảng chia sẻ đi — bấm
 * qua kiểu ghi chú rồi quay lại tài liệu phải thấy đúng màu cũ. Màu mồ côi vô
 * hại vì chỉ trang gốc ở kiểu 'doc' mới đọc tới nó.
 */
export function setPageLayout(
  doc: Y.Doc,
  id: string,
  layout: PageLayout,
  accent: string | null,
): void {
  const entry = pagesMap(doc).get(id)
  if (entry === undefined) return
  doc.transact(() => {
    if (layout === 'note') entry.delete('layout')
    else entry.set('layout', layout)
    if (accent === null) entry.delete('accent')
    else entry.set('accent', accent)
  })
}

/**
 * Kết quả một lượt ghi cấu hình cột.
 *
 * Union chứ không boolean: ba lý do thất bại đòi ba câu nói khác nhau với
 * người dùng. Gộp chung vào `false` từng khiến App bảo người dùng "rút gọn tên
 * cột" trong khi thứ vừa xảy ra là trang bị xoá ở tab khác — hoặc, với
 * `'phien-ban-moi'`, che mất việc panel vừa từ chối ghi để khỏi xoá vĩnh viễn
 * phần cấu hình do một bundle mới hơn đặt.
 */
export type KetQuaGhiCauHinh = 'ok' | 'qua-dai' | 'khong-co-trang' | 'phien-ban-moi'

/**
 * Ghi luật tô màu và danh sách lựa chọn của một trang.
 *
 * `'khong-co-trang'`: trang không còn trong `pagesMap` — đã bị xoá (có thể ở tab
 * khác, ngay trong lúc popover đang mở). `'qua-dai'`: vượt trần byte của
 * `serializeCauHinhCot`. `'phien-ban-moi'`: chuỗi `cauHinhCot` ĐANG LƯU chứa
 * thứ bản hiện tại không hiểu (`demMucBiBo` > 0) — nghĩa là một bundle mới hơn
 * đã ghi vào đó, và bản trên tay bên gọi (đi qua `parseCauHinhCot` khoan dung)
 * đã mất phần đó rồi; ghi đè lúc này là xoá vĩnh viễn phần đã mất qua CRDT.
 * Hệ quả người dùng thấy: panel cấu hình của trang đó bị khoá — không sửa được
 * — cho tới khi tải lại trang để chạy bản bundle mới.
 *
 * Cả ba nhánh thất bại đều KHÔNG ghi gì. Ghi một phần rồi báo lỗi là cách chắc
 * chắn nhất để mất cấu hình cũ mà người dùng không hiểu vì sao.
 *
 * Cấu hình rỗng thì XOÁ field thay vì lưu `{"luat":[],"luaChon":[]}`: cùng lý do
 * `setPageLayout` xoá `layout` khi về 'note' — mặc định không nằm trong dữ liệu
 * thì trang cũ và trang mới nhất quán, và server không phải phân biệt "chưa đặt"
 * với "đặt về rỗng".
 */
export function setCauHinhCot(doc: Y.Doc, id: string, cauHinh: CauHinhCot): KetQuaGhiCauHinh {
  const entry = pagesMap(doc).get(id)
  if (entry === undefined) return 'khong-co-trang'

  // `parseCauHinhCot` khoan dung nên bản đang ở trên tay bên gọi ĐÃ mất mọi thứ
  // bundle này không hiểu; ghi nó xuống là xoá vĩnh viễn phần đã mất. Đọc thẳng
  // chuỗi thô của entry NGAY LÚC GHI — không qua state React, vốn có thể trễ
  // một render so với thứ máy khác vừa đồng bộ về.
  //
  // Chốt đặt TRƯỚC nhánh "cấu hình rỗng": xoá hẳn field là ca mất dữ liệu tệ
  // nhất, không được phép lọt qua vì rẽ nhánh sớm.
  if (demMucBiBo(entry.get('cauHinhCot')) > 0) return 'phien-ban-moi'

  return ghiCauHinhVaoEntry(doc, entry, cauHinh)
}

/**
 * Ghi cấu hình BỎ QUA chốt `'phien-ban-moi'` — đường thoát cho trạng thái khoá.
 *
 * Hàm RIÊNG chứ không phải cờ boolean trên `setCauHinhCot`: chỗ gọi đọc lên
 * phải tự tố cáo là nó đang cố ý xoá dữ liệu của bản mới hơn. Một
 * `setCauHinhCot(doc, id, cauHinh, true)` ở giữa file thì không ai đọc ra điều
 * đó, và cờ đó sẽ sớm bị truyền xuống từ một biến nào đó.
 *
 * VÌ SAO CẦN: chốt `'phien-ban-moi'` đúng cho lượt ghi thường, nhưng nó khoá
 * panel và lời khuyên kèm theo ("tải lại trang") chỉ đúng khi bundle mới VẪN
 * đang được phục vụ. Sau một lần rollback thì không — mọi trang từng bị bản mới
 * hơn ghi sẽ khoá vĩnh viễn, không sửa được, không xoá được. Đây là
 * cửa duy nhất ra khỏi trạng thái đó, và nó chỉ mở được từ một nút có bước xác
 * nhận trong panel, không phải từ đường ghi thường.
 *
 * Kiểu trả về HẸP HƠN `KetQuaGhiCauHinh`: hàm này không bao giờ trả
 * `'phien-ban-moi'`, và `Exclude<…>` bắt bên gọi bỏ nhánh xử lý đó đi thay vì
 * viết một nhánh chết. Hai chốt còn lại vẫn nguyên — bỏ qua chốt phiên bản
 * không có nghĩa là bỏ qua trần byte hay bỏ qua việc trang đã bị xoá.
 */
export function ghiDeCauHinhCot(
  doc: Y.Doc,
  id: string,
  cauHinh: CauHinhCot,
): Exclude<KetQuaGhiCauHinh, 'phien-ban-moi'> {
  const entry = pagesMap(doc).get(id)
  if (entry === undefined) return 'khong-co-trang'
  return ghiCauHinhVaoEntry(doc, entry, cauHinh)
}

/** Phần thân dùng chung của hai hàm trên — tách ra để chúng không thể trôi lệch
 *  ở nhánh "rỗng thì xoá field" hay ở chốt trần byte. */
function ghiCauHinhVaoEntry(
  doc: Y.Doc,
  entry: Y.Map<unknown>,
  cauHinh: CauHinhCot,
): 'ok' | 'qua-dai' {
  const rong = cauHinh.luat.length === 0 && cauHinh.luaChon.length === 0
  if (rong) {
    doc.transact(() => entry.delete('cauHinhCot'))
    return 'ok'
  }

  const chuoi = serializeCauHinhCot(cauHinh)
  if (chuoi === null) return 'qua-dai'
  doc.transact(() => entry.set('cauHinhCot', chuoi))
  return 'ok'
}

export interface CategoryMeta {
  id: string
  name: string
  order: number
}

// Y.Map('categories'): id → Y.Map{ name, order } — cùng khuôn pagesMap.
const categoriesMap = (doc: Y.Doc): Y.Map<Y.Map<unknown>> => doc.getMap('categories')

export function listCategories(doc: Y.Doc): CategoryMeta[] {
  const out: CategoryMeta[] = []
  categoriesMap(doc).forEach((entry, id) => {
    out.push({
      id,
      name: String(entry.get('name') ?? ''),
      order: Number(entry.get('order') ?? 0),
    })
  })
  // Tie-break theo id để hai client cùng thấy MỘT thứ tự khi order trùng
  // (hai bên tạo nhóm đồng thời trước khi merge).
  return out.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id))
}

export function createCategory(doc: Y.Doc, name: string): string {
  const id = createId()
  const maxOrder = listCategories(doc).reduce((max, c) => Math.max(max, c.order), -1)
  doc.transact(() => {
    const entry = new Y.Map<unknown>()
    entry.set('name', name)
    entry.set('order', maxOrder + 1)
    categoriesMap(doc).set(id, entry)
  })
  return id
}

export function renameCategory(doc: Y.Doc, id: string, name: string): void {
  categoriesMap(doc).get(id)?.set('name', name)
}

/** Chỉ xoá entry nhóm — KHÔNG quét gỡ categoryId trên trang: trên hai thiết
 * bị, quét như vậy chạy hai lần và ghi đè lẫn nhau. Trang trỏ id đã mất tự
 * rơi về "chưa phân loại" ở tầng đọc. */
export function deleteCategory(doc: Y.Doc, id: string): void {
  categoriesMap(doc).delete(id)
}

export function reorderCategories(doc: Y.Doc, orderedIds: string[]): void {
  doc.transact(() => {
    orderedIds.forEach((id, index) => {
      categoriesMap(doc).get(id)?.set('order', index)
    })
  })
}

/** Gán/gỡ nhóm cho một trang — khuôn giống setPageIcon. KHÔNG validate id nhóm
 * hay trang-là-gốc: dangling là trạng thái hợp lệ, guard nằm ở UI. */
export function setPageCategory(doc: Y.Doc, pageId: string, categoryId: string | null): void {
  const entry = pagesMap(doc).get(pageId)
  if (entry === undefined) return
  if (categoryId === null) entry.delete('categoryId')
  else entry.set('categoryId', categoryId)
}

/** Đặt/gỡ trạng thái luồng blog — khuôn setPageIcon. `null` = gỡ khỏi luồng.
 *  Gỡ trạng thái KHÔNG xoá khối `seo`: đưa lại vào luồng thì SEO cũ còn nguyên. */
export function setTrangThaiBai(doc: Y.Doc, id: string, trangThai: TrangThaiBai | null): void {
  const entry = pagesMap(doc).get(id)
  if (entry === undefined) return
  if (trangThai === null) entry.delete('trangThaiBai')
  else entry.set('trangThaiBai', trangThai)
}

/** Ghi khối SEO — `null` hoặc khối rỗng ruột thì XOÁ field (cùng lý do
 *  setPageLayout xoá 'layout' khi về mặc định: mặc định không nằm trong dữ
 *  liệu). Caller validate trần bằng `kiemTraSeoBai` TRƯỚC khi gọi.
 *
 *  ĐƯỜNG CỦA AGENT, không phải của UI: hàm này ghi ĐÈ cả khối, nên gọi nó từ
 *  một form (nơi luôn có bản sao cục bộ trễ hơn doc) sẽ xoá trường mà nguồn
 *  khác vừa ghi. UI dùng `patchSeoBai` ngay bên dưới. */
export function setSeoBai(doc: Y.Doc, id: string, seo: SeoBai | null): void {
  const entry = pagesMap(doc).get(id)
  if (entry === undefined) return
  if (seo === null || laSeoRong(seo)) entry.delete('seo')
  else entry.set('seo', serializeSeoBai(seo))
}

/** Sửa ĐÚNG một trường của khối SEO, các trường khác lấy từ chính doc. Đường
 *  ghi của UI phải đi qua đây chứ không phải `setSeoBai`: form giữ một bản sao
 *  cục bộ (nháp) có thể đã cũ vài trăm ms so với doc — agent PATCH hoặc tab thứ
 *  hai chen vào đúng khoảng đó thì ghi cả khối từ bản sao là xoá sạch thứ vừa
 *  tới, im lặng. `setSeoBai` vẫn là đường của agent, nơi CẢ khối
 *  mới đúng là thứ caller muốn ghi. Caller validate bằng `kiemTraSeoBai`. */
export function patchSeoBai(doc: Y.Doc, id: string, patch: PatchSeo): void {
  const entry = pagesMap(doc).get(id)
  if (entry === undefined) return
  setSeoBai(doc, id, gopTruongSeo(parseSeoBai(entry.get('seo')) ?? {}, patch))
}

/** Ghi NHIỀU trường SEO bằng MỘT update — đường của nút "Điền SEO": AI
 *  trả về cả bốn trường một lượt, mà bốn `patchSeoBai` rời là bốn update, máy
 *  khác thấy khối SEO nhấp nháy bốn lần. Gộp bốn patch trên khối HIỆN TẠI đọc
 *  từ doc rồi `setSeoBai` đúng một lần (= một `entry.set`); không cần
 *  `doc.transact` — chỉ có một thao tác Y. Vẫn là PATCH chứ không phải ghi cả
 *  khối từ bản sao: trường AI không trả giữ nguyên thứ người dùng/agent đã ghi
 *  Caller validate bằng `kiemTraSeoBai` TRƯỚC khi gọi.
 *
 *  Trường RỖNG (`''`/`[]`) cũng được coi là "AI không trả" chứ KHÔNG xoá:
 *  `gopTruongSeo` hiểu rỗng là XOÁ, đúng cho panel — nơi người dùng chủ ý xoá
 *  ô — nhưng hàm này chỉ phục vụ đường AI, nơi model trả `""`/`[]` nghĩa là
 *  "không nghĩ ra", và xoá mất mô tả/từ khoá tác giả đã viết là không hoàn tác
 *  được (meta trang không nằm trong Ctrl+Z của editor). Muốn XOÁ một trường thì
 *  dùng `patchSeoBai` — đường của panel. */
export function patchNhieuTruongSeo(doc: Y.Doc, id: string, seo: SeoBai): void {
  const entry = pagesMap(doc).get(id)
  if (entry === undefined) return
  const patches: PatchSeo[] = []
  if (seo.title !== undefined && seo.title !== '') patches.push({ truong: 'title', giaTri: seo.title })
  if (seo.description !== undefined && seo.description !== '')
    patches.push({ truong: 'description', giaTri: seo.description })
  if (seo.tags !== undefined && seo.tags.length > 0) patches.push({ truong: 'tags', giaTri: seo.tags })
  if (seo.tuKhoa !== undefined && seo.tuKhoa.length > 0) patches.push({ truong: 'tuKhoa', giaTri: seo.tuKhoa })
  if (patches.length === 0) return
  setSeoBai(doc, id, patches.reduce(gopTruongSeo, parseSeoBai(entry.get('seo')) ?? {}))
}

/** Ghi danh sách đích — `null` hoặc `[]` XOÁ field (rỗng = đích mặc định, không
 *  nằm trong dữ liệu — cùng lý do setSeoBai xoá khối rỗng). Caller validate
 *  bằng `kiemTraDichPhatHanh` TRƯỚC khi gọi. Sao chép mảng, xem upsertPageMeta. */
export function setDichPhatHanh(doc: Y.Doc, id: string, dich: string[] | null): void {
  const entry = pagesMap(doc).get(id)
  if (entry === undefined) return
  if (dich === null || dich.length === 0) entry.delete('dichPhatHanh')
  else entry.set('dichPhatHanh', [...dich])
}

/** Ghi ghi chú phát hành — `null` hoặc `''` xoá field. Caller là bundle (PATCH
 *  agent từ dispatcher); UI không gọi hàm này. */
export function setGhiChuPhatHanh(doc: Y.Doc, id: string, ghiChu: string | null): void {
  const entry = pagesMap(doc).get(id)
  if (entry === undefined) return
  if (ghiChu === null || ghiChu === '') entry.delete('ghiChuPhatHanh')
  else entry.set('ghiChuPhatHanh', ghiChu)
}

/** Ghi giờ hẹn đăng — `null` hoặc `''` xoá field. Caller là bundle (PATCH
 *  agent); không kiểm dạng ở đây, tầng đọc (`laHenDang`) bỏ giá trị sai. */
export function setHenDang(doc: Y.Doc, id: string, v: string | null): void {
  const entry = pagesMap(doc).get(id)
  if (entry === undefined) return
  if (v === null || v === '') entry.delete('henDang')
  else entry.set('henDang', v)
}

/** Ghi ngôn ngữ gốc — `null` hoặc `''` xoá field (vắng = 'vi'). */
export function setNgonNguGoc(doc: Y.Doc, id: string, v: 'vi' | 'en' | null): void {
  const entry = pagesMap(doc).get(id)
  if (entry === undefined) return
  if (v === null || (v as string) === '') entry.delete('ngonNguGoc')
  else entry.set('ngonNguGoc', v)
}

/** Ghi tóm tắt — `null` hoặc `''` xoá field. Caller là bundle (PATCH/POST
 *  agent); UI không gọi. Caller chuẩn hoá + kiểm trần TRƯỚC (server làm), ở
 *  đây ghi thẳng như setGhiChuPhatHanh; đường đọc vẫn qua chuanHoaTomTat. */
export function setTomTat(doc: Y.Doc, id: string, tomTat: string | null): void {
  const entry = pagesMap(doc).get(id)
  if (entry === undefined) return
  if (tomTat === null || tomTat === '') entry.delete('tomTat')
  else entry.set('tomTat', tomTat)
}

/** Ghi nhãn của trang — chuẩn hoá từng mục, gộp trùng theo khoá (giữ dạng
 *  viết đầu tiên), `null`/`[]` xoá field. NÉM `Error` (tiếng Anh, theo mã lỗi của
 *  `kiemTraNhan`) khi vượt trần — đây là hàng rào CUỐI (UI và agent đã kiểm
 *  trước), ném để không có đường nào ghi một mảng quá khổ vào CRDT rồi khoá
 *  cứng mọi lượt ghi sau. Việc gộp trùng diễn ra TRƯỚC khi gọi `kiemTraNhan`
 *  nên trần 20 áp lên mảng ĐÃ khử trùng lặp (một nhãn lặp N lần chỉ tính 1);
 *  nhánh "trùng" của `kiemTraNhan` do đó không bao giờ chạm tới ở đây (chỉ
 *  còn ý nghĩa khi hàm được gọi trực tiếp với mảng chưa qua bước gộp này).
 *  Entry không có (trang vừa xoá hẳn) → im lặng, khuôn `setSeoBai`. Sao chép
 *  mảng, xem upsertPageMeta. */
export function setNhan(doc: Y.Doc, id: string, nhan: readonly string[] | null): void {
  const entry = pagesMap(doc).get(id)
  if (entry === undefined) return
  if (nhan === null || nhan.length === 0) {
    entry.delete('nhan')
    return
  }
  const sach: string[] = []
  const khoa = new Set<string>()
  for (const tho of nhan) {
    const m = chuanHoaMotNhan(tho)
    const k = khoaNhan(m)
    if (khoa.has(k)) continue
    khoa.add(k)
    sach.push(m)
  }
  const loi = kiemTraNhan(sach)
  if (loi !== null) {
    // Lỗi chỉ tới agent/API (server không có catalog) và hàng rào cuối của UI, nên viết thẳng tiếng Anh.
    const thongDiep = {
      quaTranMang: `At most ${TRAN_NHAN_MANG} tags per page.`,
      quaTranMuc: `Each tag can be at most ${TRAN_NHAN_MUC} characters.`,
      rong: 'A tag cannot be empty.',
      trung: 'A tag is duplicated (case-insensitive).',
    }[loi.ma]
    throw new Error(thongDiep)
  }
  entry.set('nhan', sach)
}

/** Ghi chỉ mục liên kết của một trang — `[]` xoá field. Caller so `lienKetKhac`
 *  TRƯỚC khi gọi để không tạo update CRDT vô nghĩa. Entry không có (trang vừa
 *  xoá hẳn giữa debounce) → im lặng, khuôn `setSeoBai`. */
export function setLienKet(doc: Y.Doc, id: string, ids: readonly string[]): void {
  const entry = pagesMap(doc).get(id)
  if (entry === undefined) return
  if (ids.length === 0) entry.delete('lienKet')
  else entry.set('lienKet', [...ids])
}

/** Trang SỐNG nhắc tới `id`, theo thứ tự của `pages`. Trang xoá mềm bị lọc ở
 *  đây nhưng `lienKet` của nó KHÔNG bị xoá — khôi phục từ thùng rác thì
 *  backlink quay lại đúng.
 *
 *  Bỏ CHÍNH trang đó: một trang có `@trang` trỏ về mình sẽ tự hiện trong mục
 *  "Được nhắc tới ở" của chính nó, vô nghĩa với người đọc. Lọc ở tầng HIỂN
 *  THỊ thôi — `lienKet` vẫn giữ id của chính trang (nó là sự thật về nội
 *  dung, và agent đọc trường này). Route `GET /pages/:id/backlinks` bên
 *  server lọc y hệt. */
export function backlinksCua(pages: readonly PageMeta[], id: string): PageMeta[] {
  return pages.filter(
    (p) => p.id !== id && p.deletedAt === undefined && p.lienKet?.includes(id) === true,
  )
}

export function observeCategories(doc: Y.Doc, cb: () => void): () => void {
  const handler = () => cb()
  categoriesMap(doc).observeDeep(handler)
  return () => categoriesMap(doc).unobserveDeep(handler)
}

export function observePages(doc: Y.Doc, cb: () => void): () => void {
  const handler = () => cb()
  pagesMap(doc).observeDeep(handler)
  return () => pagesMap(doc).unobserveDeep(handler)
}

export function isWorkspaceEmpty(doc: Y.Doc): boolean {
  return pagesMap(doc).size === 0
}

const LEGACY_APPENDED_PREFIX = 'legacyAppended:'

/** Đánh dấu một trang legacy (theo id GỐC trong localStorage) đã được
 * `migrateLegacyAppend` ghi xong — chốt idempotent cho lượt thử lại sau thất
 * bại giữa chừng. Marker `migratedFrom` chỉ đặt khi ghi xong TOÀN BỘ, nên các
 * key này là dấu vết duy nhất phân biệt "đã ghi ở lượt trước" với "chưa ghi". */
export function markLegacyAppended(doc: Y.Doc, legacyId: string): void {
  metaMap(doc).set(`${LEGACY_APPENDED_PREFIX}${legacyId}`, true)
}

export function getLegacyAppendedIds(doc: Y.Doc): Set<string> {
  const out = new Set<string>()
  metaMap(doc).forEach((value, key) => {
    if (value === true && key.startsWith(LEGACY_APPENDED_PREFIX)) {
      out.add(key.slice(LEGACY_APPENDED_PREFIX.length))
    }
  })
  return out
}

/** Dọn các key đánh dấu tạm sau khi append xong TRỌN VẸN — từ lúc đó marker
 * `migratedFrom` là chốt chặn lâu dài, không cần N key boolean đồng bộ tới
 * mọi client sống mãi trong meta map. Gọi trong CÙNG transaction với
 * `setMigratedFrom` để không có trạng thái nửa vời. */
export function clearLegacyAppended(doc: Y.Doc): void {
  const keys: string[] = []
  metaMap(doc).forEach((_value, key) => {
    if (key.startsWith(LEGACY_APPENDED_PREFIX)) keys.push(key)
  })
  for (const key of keys) metaMap(doc).delete(key)
}

export function getMigratedFrom(doc: Y.Doc): string | null {
  const v = metaMap(doc).get('migratedFrom')
  return typeof v === 'string' ? v : null
}

export function setMigratedFrom(doc: Y.Doc, source: string): void {
  metaMap(doc).set('migratedFrom', source)
}
