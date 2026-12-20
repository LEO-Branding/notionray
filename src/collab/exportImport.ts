import type * as Y from 'yjs'
import { openDoc, waitProviderSynced } from './docManager'
import { listPages, upsertPageMeta, listCategories, createCategory, setLienKet } from './workspace'
import { fragmentToBlocks, blocksIntoFragment } from './conversion'
import { trichDoanCoLink, timLienKetTrongFragment, lienKetKhac, doiIdLienKetTrongBlocks } from './lienKet'
import { CURRENT_VERSION, type AppState } from '../persistence/storage'
import { createId } from '../utils/id'
import { livePages } from '../utils/pageTree'
import type { Block, Page } from '../models/types'
import { parseQuestion } from '../blocknote/blocks/form/formModel'
import { answerText } from '../blocknote/blocks/form/answerText'
import {
  laTrangThaiBai, chuanHoaSeoNhap, serializeSeoBai, chuanHoaDichPhatHanh, chuanHoaGhiChuPhatHanh,
} from './baiBlog'
import { chuanHoaNhan } from './nhan'
import { t } from '../i18n'
import { chuanHoaTomTat } from './tomTat'

// Giữ handle mở thêm một lúc sau khi ghi để provider/IndexedDB kịp đẩy update đi
const RELEASE_DELAY_MS = 5_000

// `whenLoaded` (IndexedDB) chỉ đảm bảo đã đọc xong bản CỤC BỘ — trên một máy
// chưa từng mở trang này, bản cục bộ rỗng, và whenLoaded bắn gần như tức thì
// dù server đang có nội dung thật. Không chờ thêm `waitProviderSynced` thì
// Xuất JSON trên máy đó âm thầm ra `blocks: []` — mất dữ liệu KHÔNG BÁO LỖI.
// Timeout ngắn hơn SYNC_WAIT_MS của migrateLegacy.ts (8s) vì đây là đường
// đọc-để-hiển-thị (Xuất JSON, tìm kiếm), người dùng đang chờ phản hồi.
const READ_SYNC_WAIT_MS = 5_000

export async function readPageBlocks(pageId: string, timeoutMs = READ_SYNC_WAIT_MS): Promise<Block[]> {
  const h = openDoc(`page:${pageId}`)
  try {
    await h.whenLoaded
    if (!(await waitProviderSynced(h, timeoutMs))) {
      throw new Error(t('khung.duLieu.chuaTaiTrang'))
    }
    return fragmentToBlocks(h.doc.getXmlFragment('document-store'))
  } finally {
    h.release()
  }
}

interface InlineText {
  text?: string
  content?: unknown
}
interface BlockLike {
  type?: string
  props?: Record<string, unknown>
  content?: unknown
  children?: BlockLike[]
}

// Ngưỡng đệ quy dùng chung cho `inlineText` (lồng link-trong-link) và `walk`
// (lồng block-trong-block) — đo ĐỘ SÂU, không bao giờ đo bề rộng. Dữ liệu thật
// (do BlockNote dựng lại từ Yjs) không bao giờ lồng quá vài cấp, nhưng hai hàm
// này cũng chạy trên dữ liệu từ file JSON người dùng tự nhập vào (import
// backup) — một cấu trúc lồng cực sâu hoặc tự tham chiếu (circular) ở đó phải
// dừng êm, không được làm tràn ngăn xếp gọi (`RangeError: Maximum call stack
// size exceeded`). 100 là rộng rãi so với độ sâu thực tế (0-1 cấp) nên không
// cắt mất chữ hợp lệ nào.
//
// CẢNH BÁO: mọi nơi gọi `inlineText` qua `.map()` PHẢI bọc arrow function.
// `.map(inlineText)` truyền index vào đúng vị trí tham số `doSau`, biến ngưỡng
// độ sâu này thành máy cắt chữ theo số thứ tự mẩu inline — mất chữ im lặng từ
// mẩu thứ 102 trở đi. Có test canh cả hai chỗ gọi.
const DO_SAU_DE_QUY_TOI_DA = 100

/** Text của một mẩu inline, đệ quy vào `content` (mẩu `link`/`pageLink` giữ chữ ở trong). */
function inlineText(piece: unknown, doSau = 0): string {
  if (doSau > DO_SAU_DE_QUY_TOI_DA) return ''
  if (piece === null || typeof piece !== 'object') return ''
  const record = piece as InlineText
  if (typeof record.text === 'string') return record.text
  if (Array.isArray(record.content)) {
    return record.content.map((con) => inlineText(con, doSau + 1)).join('')
  }
  return ''
}

function tableText(content: unknown): string[] {
  if (
    content === null ||
    typeof content !== 'object' ||
    (content as { type?: unknown }).type !== 'tableContent'
  ) {
    return []
  }
  const rows = (content as { rows?: unknown }).rows
  if (!Array.isArray(rows)) return []

  const dong: string[] = []
  for (const row of rows) {
    // Cùng kiểu phòng thủ với `cell` bên dưới: `rows` tới từ dữ liệu ngoài
    // tầm kiểm soát (CRDT, dán, file import) nên một phần tử null/undefined
    // không được phép làm ném cả hàm.
    if (row === null || typeof row !== 'object') continue
    const cells = (row as { cells?: unknown }).cells
    if (!Array.isArray(cells)) continue
    const o = cells.map((cell) => {
      // Ô là mảng inline content, hoặc object `tableCell` bọc mảng đó.
      const inline = Array.isArray(cell)
        ? cell
        : cell !== null && typeof cell === 'object' && Array.isArray((cell as { content?: unknown }).content)
          ? ((cell as { content: unknown[] }).content)
          : []
      // Bọc arrow: `.map(inlineText)` sẽ đẩy index vào tham số `doSau`.
      return inline.map((manh) => inlineText(manh)).join('')
    })
    const line = o.filter((text) => text !== '').join(' ')
    if (line !== '') dong.push(line)
  }
  return dong
}

export function blocksPlainText(blocks: Block[]): string {
  const parts: string[] = []
  // `walk` đệ quy qua `b.children` chịu chung một luật với `inlineText` —
  // xem comment ở `DO_SAU_DE_QUY_TOI_DA`: input tới từ file JSON người dùng
  // tự nhập, một cây children lồng cực sâu không được phép làm tràn ngăn xếp.
  const walk = (list: BlockLike[], doSau = 0): void => {
    if (doSau > DO_SAU_DE_QUY_TOI_DA) return
    for (const b of list) {
      if (Array.isArray(b.content)) {
        // Bọc arrow: `.map(inlineText)` sẽ đẩy index vào tham số `doSau`.
        const line = (b.content as InlineText[]).map((manh) => inlineText(manh)).join('')
        if (line !== '') parts.push(line)
      } else {
        // Nội dung bảng KHÔNG phải mảng mà là `{type:'tableContent', rows}`,
        // nên nhánh trên không với tới — trước đợt này toàn bộ chữ trong bảng
        // vô hình với ô tìm kiếm.
        parts.push(...tableText(b.content))
      }
      // Chữ nằm trong PROP: `formQuestion` giữ câu hỏi và đáp án ở `props.data`
      // dạng JSON, không có mẩu inline nào để nhánh trên đọc được.
      if (b.type === 'formQuestion') {
        const model = parseQuestion(b.props?.data)
        if (model.prompt.trim() !== '') parts.push(model.prompt)
        const dapAn = answerText(model)
        if (dapAn !== '') parts.push(dapAn)
      }
      if (Array.isArray(b.children)) walk(b.children, doSau + 1)
    }
  }
  walk(blocks as unknown as BlockLike[])
  return parts.join('\n')
}

export async function getPageText(pageId: string): Promise<string> {
  return blocksPlainText(await readPageBlocks(pageId))
}

/** Đoạn trích cho panel backlink: block của trang `nguonId` có `@trang` trỏ
 *  `pageId`. Mở doc như `getPageText` (chờ sync, release sau) — chỉ gọi khi
 *  panel mở, không gọi hàng loạt. */
export async function trichDoanCuaTrang(nguonId: string, pageId: string): Promise<string[]> {
  return trichDoanCoLink(await readPageBlocks(nguonId), pageId)
}

/**
 * Quét TOÀN BỘ trang sống, ghi lại `lienKet` cho trang nào lệch. Đường sửa
 * chỉ mục trôi (client cũ chưa có hook, agent lỗi giữa chừng). Tuần tự từng
 * trang — mở 300 doc cùng lúc là 300 kết nối provider. Trang lỗi (chưa sync
 * được) đếm vào `soLoi`, không kéo sập cả lượt (khuôn allSettled của SearchModal).
 */
export async function xayLaiChiMucLienKet(
  workspaceDoc: Y.Doc,
): Promise<{ soTrang: number; soDoi: number; soLoi: number }> {
  const metas = livePages(listPages(workspaceDoc))
  let soDoi = 0
  let soLoi = 0
  for (const m of metas) {
    const h = openDoc(`page:${m.id}`)
    try {
      await h.whenLoaded
      if (!(await waitProviderSynced(h, READ_SYNC_WAIT_MS))) throw new Error('provider not synced yet')
      const fragment = h.doc.getXmlFragment('document-store')
      // BlockNote thật luôn giữ ÍT NHẤT một block, nên fragment RỖNG nghĩa là
      // chưa nạp được nội dung, KHÔNG phải "trang không trỏ tới ai" — cùng lý
      // do với guard trong `useCapNhatLienKet` (hooks.ts). Ở đây guard phải
      // NÉM chứ không im lặng bỏ qua: `waitProviderSynced` trả `true` ngay khi
      // `provider === null` (tắt đồng bộ hoặc key bị thu hồi), nên mọi trang
      // máy này chưa từng mở đều rơi vào nhánh này — quét tiếp là XOÁ SẠCH
      // `lienKet` của cả kho mà `soLoi` vẫn 0, toast báo thành công.
      if (fragment.length === 0) throw new Error('content not loaded yet')
      const moi = timLienKetTrongFragment(fragment)
      if (lienKetKhac(m.lienKet, moi)) {
        setLienKet(workspaceDoc, m.id, moi)
        soDoi += 1
      }
    } catch (error) {
      console.error(`[lienKet] Could not scan page ${m.id}.`, error)
      soLoi += 1
    } finally {
      h.release()
    }
  }
  return { soTrang: metas.length, soDoi, soLoi }
}

export async function buildExportState(workspaceDoc: Y.Doc): Promise<AppState> {
  // Chỉ xuất trang SỐNG — listPages() trả cả trang đã vào thùng rác
  // (deletedAt), xuất nguyên set đó rồi nhập lại (importIntoWorkspace luôn
  // cấp id mới) sẽ âm thầm hồi sinh trang người dùng đã xoá.
  const metas = livePages(listPages(workspaceDoc))
  const pages: Page[] = []
  for (const m of metas) {
    pages.push({
      id: m.id,
      title: m.title,
      // Cây trang + icon phải theo bản xuất — thiếu chúng thì nhập lại backup
      // làm phẳng toàn bộ phân cấp, âm thầm.
      ...(m.parentId !== undefined ? { parentId: m.parentId } : {}),
      ...(m.icon !== undefined ? { icon: m.icon } : {}),
      // Nhóm đi theo bản xuất — thiếu nó thì nhập lại backup mất toàn bộ phân loại.
      ...(m.categoryId !== undefined ? { categoryId: m.categoryId } : {}),
      // Kiểu trình bày + màu chủ đạo cũng vậy: thiếu chúng thì nhập lại backup
      // của một trang tài liệu ra một trang ghi chú, im lặng.
      ...(m.layout !== undefined ? { layout: m.layout } : {}),
      ...(m.accent !== undefined ? { accent: m.accent } : {}),
      // Luật tô màu cũng vậy: thiếu nó thì nhập lại backup của một trang có
      // luật tô màu là MẤT SẠCH LUẬT, im lặng — cùng lỗi với layout/accent ở
      // trên. Đây là DANH SÁCH các chỗ phải mang field mới theo khi thêm field
      // vào PageMeta: (1) đây, (2) importIntoWorkspace ngay dưới, (3) hai cặp
      // set/delete trong workspace.ts, VÀ (4) `migratePage`/
      // `normalizeImportedCauHinhCot` trong persistence/storage.ts — đường
      // DUY NHẤT dữ liệu từ một FILE nhập vào (khác state truyền thẳng trong
      // bộ nhớ như hai test round-trip trong `exportImport.test.ts`).
      ...(m.cauHinhCot !== undefined ? { cauHinhCot: m.cauHinhCot } : {}),
      // trangThaiBai + seo rồi dichPhatHanh + ghiChuPhatHanh đều đi
      // đúng 4 chỗ ở trên — seo xuất dạng CHUỖI JSON (như cauHinhCot) để đường
      // file chỉ có một hình dạng.
      ...(m.trangThaiBai !== undefined ? { trangThaiBai: m.trangThaiBai } : {}),
      ...(m.seo !== undefined ? { seo: serializeSeoBai(m.seo) } : {}),
      // dichPhatHanh + ghiChuPhatHanh cùng khuôn 4 chỗ ở trên — mảng
      // thuần, không JSON-string hoá (xem models/types.ts).
      ...(m.dichPhatHanh !== undefined ? { dichPhatHanh: m.dichPhatHanh } : {}),
      ...(m.ghiChuPhatHanh !== undefined ? { ghiChuPhatHanh: m.ghiChuPhatHanh } : {}),
      ...(m.henDang !== undefined ? { henDang: m.henDang } : {}),
      ...(m.ngonNguGoc !== undefined ? { ngonNguGoc: m.ngonNguGoc } : {}),
      // tomTat (LLM Wiki W3) — cùng 4 chỗ như trên; chuỗi thuần một dòng.
      ...(m.tomTat !== undefined ? { tomTat: m.tomTat } : {}),
      // nhan (second brain A2) — cùng 4 chỗ như trên; mảng thuần.
      ...(m.nhan !== undefined ? { nhan: m.nhan } : {}),
      blocks: await readPageBlocks(m.id),
      // KHÔNG `as Page` ở đây: `pages` là `Page[]`, nên contextual typing của
      // `push` là phép kiểm kiểu DUY NHẤT còn lại giữa `PageMeta` và `Page` —
      // hai khai chép tay của cùng một dữ liệu. Đo thực nghiệm: với cast, nới
      // `TrangThaiBai` thêm giá trị thứ 6 mà quên sửa union trong
      // `models/types.ts` vẫn biên dịch SẠCH (cast chỉ đòi hai kiểu so sánh
      // được); bỏ cast thì tsc đỏ đúng field `trangThaiBai`.
    })
  }
  const categories = listCategories(workspaceDoc)
  return {
    version: CURRENT_VERSION,
    pages,
    activePageId: pages[0]?.id ?? null,
    ...(categories.length > 0 ? { categories } : {}),
  }
}

export interface ImportResult {
  count: number
  /** id (MỚI, do hàm này cấp) của từng trang vừa nhập, ĐÚNG THỨ TỰ trong `state.pages`. */
  pageIds: string[]
}

export async function importIntoWorkspace(workspaceDoc: Y.Doc, state: AppState): Promise<ImportResult> {
  const base = listPages(workspaceDoc).length
  const pageIds: string[] = []
  // id luôn cấp mới (tránh đè doc đã tồn tại) → parentId trong file phải remap
  // old→new theo bảng này; cha không có trong file (hoặc trỏ chính nó) → về gốc.
  // TIỀN ĐIỀU KIỆN: id trong `state.pages` phải duy nhất — id trùng bị Map gộp
  // làm hai trang ghi đè nhau. Mọi đường gọi hiện tại đều thoả: parseImportedState
  // TỪ CHỐI file có id trùng, đường Markdown chỉ dựng một trang với createId().
  const idMap = new Map(state.pages.map((p) => [p.id, createId()]))
  // Nhóm cũng cấp id MỚI rồi remap old→new — y hệt parentId. createCategory
  // append order sau các nhóm sẵn có (import là merge-append, không ghi đè).
  const categoryIdMap = new Map<string, string>()
  for (const cat of [...(state.categories ?? [])].sort(
    (a, b) => a.order - b.order || a.id.localeCompare(b.id),
  )) {
    categoryIdMap.set(cat.id, createCategory(workspaceDoc, cat.name))
  }
  let index = 0
  for (const page of state.pages) {
    const id = idMap.get(page.id) as string
    const h = openDoc(`page:${id}`)
    await h.whenLoaded
    // `pageId` bên trong node `pageLink` phải remap old→new NGAY TRONG NỘI
    // DUNG, trước khi ghi vào fragment — xem docblock `doiIdLienKetTrongBlocks`
    // cho đường hỏng nếu bỏ bước này (lượt tự chữa đầu tiên kéo chỉ mục về id
    // đã chết, im lặng và không tự phát hiện lại được).
    const blocksDaRemap = doiIdLienKetTrongBlocks(page.blocks as Block[], idMap)
    blocksIntoFragment(blocksDaRemap, h.doc.getXmlFragment('document-store'))
    // Chỉ mục liên kết tính LẠI từ fragment vừa ghi — file xuất không mang
    // `lienKet` (trường dẫn xuất, và `migratePage` bên persistence không biết
    // nó). Quét THẲNG, không lọc thêm lần nữa: nội dung đã đúng không gian id,
    // nên đây là đúng thứ mà hook và "Xây lại chỉ mục" sẽ quét ra sau này. Id
    // ngoài bản xuất giữ nguyên trong cả nội dung lẫn chỉ mục (lọc ở đây thì
    // lượt tự chữa đầu tiên thêm lại — hai đường ghi lệch nhau). Giữ cả
    // self-link, nhất quán với hook và xây lại.
    const lienKetMoi = timLienKetTrongFragment(h.doc.getXmlFragment('document-store'))
    const newParentId = page.parentId !== undefined ? idMap.get(page.parentId) : undefined
    // Đọc khoan dung bằng đúng hàm workspace.ts dùng ở đường ĐỌC (`listPages`)
    // — đường ghi của nó dùng `serializeSeoBai`/`laSeoRong`, không phải hàm
    // này. Rác từ một file chỉnh tay bị lặng lẽ bỏ, không ném.
    //
    // `chuanHoaSeoNhap` chứ không `parseSeoBai` trần: đây là biên NGOÀI→TRONG,
    // phải ép trần luôn (xem docblock của nó), cùng lý do `migratePage` bên
    // persistence gọi đúng hàm này.
    const seoNhap = chuanHoaSeoNhap(page.seo)
    const dichNhap = chuanHoaDichPhatHanh(page.dichPhatHanh)
    const ghiChuNhap = chuanHoaGhiChuPhatHanh(page.ghiChuPhatHanh)
    const tomTatNhap = chuanHoaTomTat(page.tomTat)
    const nhanNhap = chuanHoaNhan(page.nhan)
    upsertPageMeta(workspaceDoc, {
      id,
      title: page.title,
      order: base + index,
      createdAt: new Date().toISOString(),
      ...(newParentId !== undefined && newParentId !== id ? { parentId: newParentId } : {}),
      ...(page.icon !== undefined ? { icon: page.icon } : {}),
      ...(page.categoryId !== undefined && categoryIdMap.get(page.categoryId) !== undefined
        ? { categoryId: categoryIdMap.get(page.categoryId) }
        : {}),
      // Không remap gì: ba field này là giá trị THUẦN, không phải tham chiếu
      // tới một id nào khác trong file — khác hẳn `parentId`/`categoryId` ngay trên.
      ...(page.layout !== undefined ? { layout: page.layout } : {}),
      ...(page.accent !== undefined ? { accent: page.accent } : {}),
      // TIỀN ĐIỀU KIỆN (cùng nếp "id duy nhất" ở idMap phía trên): hàm này
      // KHÔNG tự kiểm trần byte của cauHinhCot — người gọi phải bảo đảm dữ
      // liệu đã qua chuẩn hoá trước. Hai đường gọi hiện tại đều thoả:
      // parseImportedState → migratePage (normalizeImportedCauHinhCot ở
      // storage.ts) đã ép trần trước khi state tới đây; gọi trực tiếp trong
      // bộ nhớ (buildExportState → importIntoWorkspace, không qua file) cũng
      // an toàn vì nguồn luôn đi qua setCauHinhCot (đã ép trần) lúc ghi ban đầu.
      ...(page.cauHinhCot !== undefined ? { cauHinhCot: page.cauHinhCot } : {}),
      // trangThaiBai lạ (CRDT merge từ bản app khác, file chỉnh tay) bị bỏ qua
      // như layout; seo chuỗi hỏng/rỗng cũng vậy — parseSeoBai đã lo cả hai.
      // Trang nhập mang id MỚI nên ledger của dispatcher (theo id) coi là bài mới:
      // `san_sang` hạ về `dang_viet` và KHÔNG mang `henDang` — không thì khôi phục bản sao lưu là đăng trùng. Muốn đăng thì
      // tác giả gạt lại.
      ...(page.trangThaiBai !== undefined && laTrangThaiBai(page.trangThaiBai)
        ? { trangThaiBai: page.trangThaiBai === 'san_sang' ? 'dang_viet' : page.trangThaiBai }
        : {}),
      ...(seoNhap !== undefined ? { seo: seoNhap } : {}),
      ...(dichNhap !== undefined ? { dichPhatHanh: dichNhap } : {}),
      ...(ghiChuNhap !== undefined ? { ghiChuPhatHanh: ghiChuNhap } : {}),
      ...(page.ngonNguGoc === 'vi' || page.ngonNguGoc === 'en' ? { ngonNguGoc: page.ngonNguGoc } : {}),
      ...(tomTatNhap !== undefined ? { tomTat: tomTatNhap } : {}),
      ...(nhanNhap !== undefined ? { nhan: nhanNhap } : {}),
      ...(lienKetMoi.length > 0 ? { lienKet: lienKetMoi } : {}),
    })
    setTimeout(() => h.release(), RELEASE_DELAY_MS)
    pageIds.push(id)
    index += 1
  }
  return { count: state.pages.length, pageIds }
}
