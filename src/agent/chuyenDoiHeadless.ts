// src/agent/chuyenDoiHeadless.ts
//
// Entry của bundle chuyển đổi cho API agent (build bằng `npm run build:agent`,
// server nạp lúc runtime). RANH GIỚI VỚI SERVER CHỈ LÀ BYTES + JSON: mọi hàm
// nhận/trả Uint8Array (Y update đã encode) hoặc JSON thuần. Không bao giờ nhận
// hay trả object Y.* — bundle mang bản yjs RIÊNG, còn server dùng yjs trong
// server/node_modules; hai bản đó không được phép chạm vào object của nhau.
import * as Y from 'yjs'
import { importMarkdownToBlocks } from '../blocknote/markdownImport'
import { exportBlocksToMarkdown } from '../blocknote/markdownExport'
import {
  clearPageLinkContext, getPageLinkContext, setPageLinkContext,
} from '../blocknote/pageLinkBridge'
import type { PartialBlock } from '../blocknote/schema'
import { HEADING_LONG_TIENG_XUAT } from '../blocknote/chuXuat'
import { fragmentToBlocks, blocksIntoFragment } from '../collab/conversion'
import { demKhoiDeQuy, demKhoiTrongFragment } from '../lichSuPhienBan/demKhoi'
import { docDubtrack } from '../blocknote/blocks/youtube/youtubeModel'
import { docBangLongTieng, type DuLieuLongTieng } from '../blocknote/blocks/youtube/bangLongTieng'
import type { BlockLike } from '../blocknote/blocks/youtube/timDuLieu'
import {
  listPages, upsertPageMeta, renamePageMeta, setPageIcon, setTrangThaiBai, setSeoBai,
  setDichPhatHanh, setGhiChuPhatHanh, setHenDang, setNgonNguGoc, setTomTat, setLienKet, setNhan,
  type PageMeta, listCategories, type CategoryMeta,
} from '../collab/workspace'
import type { SeoBai, TrangThaiBai } from '../collab/baiBlog'
import { createId } from '../utils/id'
import { timLoaiMatMat } from './matMatMarkdown'
import { normalizeForSearch } from '../utils/searchPages'
import { parseQuestion } from '../blocknote/blocks/form/formModel'
import { answerText } from '../blocknote/blocks/form/answerText'
import { docBang, suaHangBang, type BangDoc, type KetQuaSuaHang, type LoiBang, type YeuCauSuaHang } from './bangAgent'

export type { PageMeta, CategoryMeta, DuLieuLongTieng }
export { createId }

/**
 * Phiên bản HỢP ĐỒNG của bundle — server (`server/src/agentApi.ts`, cùng tên)
 * đối chiếu lúc nạp và tắt `/api/agent/*` khi lệch. Guard theo TÊN hàm không
 * thấy được một bundle cũ đủ tên nhưng thiếu TRƯỜNG mới (vd `tomTat` trong
 * `suaMetaUpdate`): PATCH trả 200 mà GET không có trường. TĂNG số này mỗi khi
 * đổi hợp đồng theo cách tên hàm không phản ánh (thêm/đổi trường của
 * `PageMeta`/`suaMetaUpdate`, đổi ngữ nghĩa hàm) — và tăng CÙNG LÚC ở server.
 */
export const PHIEN_BAN_CHUYEN_DOI = 4

export function markdownToBlocks(markdown: string): unknown[] {
  return importMarkdownToBlocks(markdown)
}

/**
 * Xuất markdown của một page doc.
 *
 * `workspaceUpdate` (tuỳ chọn): update của workspace doc cùng user, để `@trang`
 * ra `[Tên trang](?page=<id>)` thay vì `[<id>](?page=<id>)`. Bundle chạy
 * headless KHÔNG có bridge App (`pageLinkBridge`), nên tên trang phải được đưa
 * vào từ ngoài; ở đây dựng một bridge TẠM chỉ trong lượt export rồi trả lại
 * bridge cũ — module singleton đó dùng chung với editor thật khi bundle chạy
 * trong trình duyệt (test), không được để dấu vết.
 */
export function docMarkdownTuUpdate(update: Uint8Array, workspaceUpdate?: Uint8Array): string {
  // Mọi `Y.Doc` dựng trong file này là NHÁP dùng một lần. Trong tiến trình
  // server (job GC/backfill quét hàng trăm trang một lượt) chúng phải được
  // `destroy()` tường minh: Y.Doc giữ observer và subdoc tới khi bị huỷ, nên
  // bỏ mặc cho GC là giữ rác sống lâu hơn cần thiết.
  const doc = new Y.Doc()
  const ws = workspaceUpdate === undefined ? null : new Y.Doc()
  try {
    Y.applyUpdate(doc, update)
    const blocks = fragmentToBlocks(doc.getXmlFragment('document-store')) as unknown as PartialBlock[]
    if (ws === null) return exportBlocksToMarkdown(blocks)

    Y.applyUpdate(ws, workspaceUpdate as Uint8Array)
    const pages = listPages(ws).map((p) => ({ id: p.id, title: p.title, icon: p.icon }))
    const truoc = getPageLinkContext()
    setPageLinkContext({ getPages: () => pages, subscribe: () => () => {}, navigate: () => {} })
    try {
      return exportBlocksToMarkdown(blocks)
    } finally {
      if (truoc === null) clearPageLinkContext()
      else setPageLinkContext(truoc)
    }
  } finally {
    doc.destroy()
    ws?.destroy()
  }
}

/**
 * Trả về DIFF update để đưa fragment của một page doc về nội dung mong muốn.
 *
 * `append` KHÔNG đụng node có sẵn — chỉ insert phần tử mới ở cuối, nên sửa đổi
 * song song của người dùng trên các block cũ luôn sống sót qua CRDT merge.
 * `replace` xoá toàn bộ rồi chèn lại (chỉ dùng cho trang agent
 * quản). Blocks được dựng trong một doc nháp rồi `clone()` sang — clone trả
 * bản CHƯA tích hợp nên chèn được vào doc đích; doc nháp vứt đi, không để lại
 * rác trong doc thật.
 *
 * `blocksIntoFragment` (BlockNote `blocksToYXmlFragment`) luôn dựng doc
 * ProseMirror dạng `doc > blockGroup > blockContainer*` rồi serialize — nghĩa
 * là `nhap` luôn có ĐÚNG MỘT phần tử gốc: node `blockGroup` bọc các
 * `blockContainer` con (một cho mỗi block), KHÔNG PHẢI một phần tử cho mỗi
 * block. Gốc fragment của doc thật cũng chỉ được phép có đúng 1 `blockGroup`
 * — schema `doc` của ProseMirror chỉ nhận 1 `blockGroup` con, nên chèn thêm
 * một `blockGroup` thứ hai làm anh em ở gốc sẽ bị `yXmlFragmentToProseMirrorRootNode`
 * ÂM THẦM loại bỏ khi đọc lại (không ném lỗi) — mất trắng nội dung vừa
 * append. Vì vậy `append` vào fragment đã có nội dung phải chèn các
 * `blockContainer` con của nhóm mới vào BÊN TRONG `blockGroup` gốc có sẵn,
 * chứ không chèn cả `blockGroup` làm phần tử gốc mới.
 *
 * ĐÁNH ĐỔI ĐÃ BIẾT — clientID mới mỗi lượt ghi: mỗi lần gọi hàm này dựng
 * `new Y.Doc()`, Yjs tự sinh một `clientID` ngẫu nhiên cho doc đó. Yjs chỉ
 * gộp (squash) các item LIỀN KỀ có CÙNG clientID, nên hai lượt ghi liên tiếp
 * (kể cả cùng một trang, hai lượt append sát nhau) không bao giờ gộp được —
 * mỗi lượt cộng thêm ~6 byte vào state vector của doc so với việc tái dùng
 * một clientID cố định. Chấp nhận cho đợt này vì tần suất ghi của agent thấp.
 *
 * KHÔNG ghim `clientID` cố định một cách ngây thơ để tối ưu khoản trên: Yjs
 * đếm clock theo từng clientID RIÊNG trong mỗi doc (bắt đầu lại từ 0 ở doc
 * mới), nên hai doc nháp dựng độc lập mà cùng clientID SẼ tạo ra cặp
 * `(clientID, clock)` trùng nhau giữa hai item khác nội dung — Yjs coi đó là
 * cùng một item, CRDT vỡ. Hiện an toàn vì doc nháp trong hàm này luôn dựng từ
 * `hienTai` đọc ngay trong CÙNG transact ở nơi gọi (đọc-quyết-ghi đồng bộ,
 * không await chen giữa) nên không có hai lượt ghi chạy đè nhau; bất biến đó
 * vỡ nếu có nhiều process server cùng ghi một doc. Ghim clientID là tối ưu
 * BACKLOG CÓ ĐIỀU KIỆN — chỉ làm khi kèm cơ chế đảm bảo clientID không đụng
 * giữa các process.
 */
export function suaNoiDungUpdate(
  hienTai: Uint8Array | null,
  blocks: unknown[],
  cheDo: 'append' | 'replace',
): Uint8Array {
  const doc = new Y.Doc()
  const docNhap = new Y.Doc()
  try {
    if (hienTai !== null) Y.applyUpdate(doc, hienTai)
    const truoc = Y.encodeStateVector(doc)
    const frag = doc.getXmlFragment('document-store')
    const nhap = docNhap.getXmlFragment('nhap')
    blocksIntoFragment(blocks as never, nhap)
    const nhomMoi = nhap.get(0) as Y.XmlElement
    doc.transact(() => {
      if (cheDo === 'replace') frag.delete(0, frag.length)
      if (cheDo === 'replace' || frag.length === 0) {
        // Fragment gốc rỗng (trang mới hoặc vừa xoá sạch) — chèn cả blockGroup
        // mới làm phần tử gốc duy nhất, y hệt cấu trúc chuẩn.
        //
        // KHE ĐÃ BIẾT, CHƯA HEAL (backlog): nếu một client cũng đang khởi tạo
        // blockGroup gốc cho CHÍNH fragment rỗng này song song (vd mở trang
        // vừa tạo trước khi update của client đó tới server) và update của
        // agent áp vào trước, hai bên cùng chèn một blockGroup làm phần tử gốc
        // → merge CRDT ra HAI blockGroup anh em ở gốc → đúng tình huống mô tả ở
        // docblock trên hàm này (`yXmlFragmentToProseMirrorRootNode` âm thầm
        // loại 1, không ném lỗi). Nhánh `append vào fragment ĐÃ có nội dung`
        // phía dưới đã né được lỗi này bằng cách chèn con vào bên trong
        // blockGroup có sẵn; nhánh fragment RỖNG này thì chưa — cả hai bên đều
        // nghĩ mình là người tạo blockGroup gốc đầu tiên.
        frag.insert(0, [nhomMoi.clone()])
        return
      }
      // append vào fragment đã có nội dung: chèn CON của blockGroup mới vào
      // cuối blockGroup gốc — giữ bất biến "gốc fragment chỉ có 1 blockGroup".
      const goc = frag.get(0)
      // Không ép kiểu mù: nếu phần tử gốc không phải `blockGroup` (doc hỏng, hoặc
      // một bản merge lỗi để lại `XmlText` ở gốc) thì `insert` vẫn chạy trót lọt
      // nhưng các `blockContainer` nằm sai cha và bị
      // `yXmlFragmentToProseMirrorRootNode` loại bỏ ÂM THẦM khi đọc lại — route
      // trả 200 trong khi nội dung agent vừa ghi không tồn tại. Ném ở đây để lỗi
      // nổ ra ĐÚNG CHỖ thay vì biến thành mất dữ liệu không dấu vết.
      if (!(goc instanceof Y.XmlElement) || goc.nodeName !== 'blockGroup') {
        throw new Error(
          `root fragment is not a blockGroup (found ${goc instanceof Y.XmlElement ? goc.nodeName : typeof goc}) — cannot append safely`,
        )
      }
      const nhomGoc = goc
      // `.d.ts` của yjs tự nó lệch: toArray() khai có thể trả YXmlHook (kiểu
      // legacy hiếm) nhưng insert() không nhận — blocksToYXmlFragment của
      // BlockNote không bao giờ tạo YXmlHook nên cast này an toàn ở runtime.
      const conMoi = nhomMoi.toArray().map((node) => node.clone()) as (Y.XmlElement | Y.XmlText)[]
      nhomGoc.insert(nhomGoc.length, conMoi)
    })
    return Y.encodeStateAsUpdate(doc, truoc)
  } finally {
    doc.destroy()
    docNhap.destroy()
  }
}

/**
 * Loại block/tính chất của trang KHÔNG sống sót một vòng đọc-ra-markdown rồi
 * ghi-markdown-đó-trở-lại. Rỗng = vòng đó an toàn.
 *
 * Nền cho trường `matMat` của `GET /api/agent/pages/:id` và gate 409 của
 * `PUT .../content` — xem lý do đầy đủ ở đầu `matMatMarkdown.ts`.
 */
export function docLoaiMatMat(update: Uint8Array): string[] {
  const doc = new Y.Doc()
  try {
    Y.applyUpdate(doc, update)
    return timLoaiMatMat(fragmentToBlocks(doc.getXmlFragment('document-store')) as unknown[])
  } finally {
    doc.destroy()
  }
}

export function docDanhSachTrang(update: Uint8Array): PageMeta[] {
  const doc = new Y.Doc()
  try {
    Y.applyUpdate(doc, update)
    return listPages(doc)
  } finally {
    doc.destroy()
  }
}

/** Danh sách nhóm của workspace. Chỉ đọc — dispatcher cần ánh xạ TÊN nhóm
 *  ("Blog") sang id, vì ghép id cứng vào cấu hình sẽ gãy im lặng khi nhóm bị
 *  tạo lại. */
export function docDanhSachNhom(update: Uint8Array): CategoryMeta[] {
  const doc = new Y.Doc()
  try {
    Y.applyUpdate(doc, update)
    return listCategories(doc)
  } finally {
    doc.destroy()
  }
}

/** `upsertPageMeta` là upsert GHI TOÀN PHẦN (xem hợp đồng trong workspace.ts)
 *  — server CHỈ được gọi hàm này cho id MỚI; sửa trang có sẵn đi qua
 *  `suaMetaUpdate` bên dưới (set từng field). */
export function taoTrangUpdate(hienTai: Uint8Array | null, meta: PageMeta): Uint8Array {
  const doc = new Y.Doc()
  try {
    if (hienTai !== null) Y.applyUpdate(doc, hienTai)
    const truoc = Y.encodeStateVector(doc)
    upsertPageMeta(doc, meta)
    return Y.encodeStateAsUpdate(doc, truoc)
  } finally {
    doc.destroy()
  }
}

export function suaMetaUpdate(
  hienTai: Uint8Array,
  id: string,
  thayDoi: {
    title?: string
    icon?: string | null
    trangThaiBai?: TrangThaiBai | null
    seo?: SeoBai | null
    dichPhatHanh?: string[] | null
    ghiChuPhatHanh?: string | null
    henDang?: string | null
    ngonNguGoc?: 'vi' | 'en' | null
    tomTat?: string | null
    lienKet?: string[]
    nhan?: string[] | null
  },
): Uint8Array {
  const doc = new Y.Doc()
  try {
    Y.applyUpdate(doc, hienTai)
    const truoc = Y.encodeStateVector(doc)
    if (thayDoi.title !== undefined) renamePageMeta(doc, id, thayDoi.title)
    if (thayDoi.icon !== undefined) setPageIcon(doc, id, thayDoi.icon)
    if (thayDoi.trangThaiBai !== undefined) setTrangThaiBai(doc, id, thayDoi.trangThaiBai)
    if (thayDoi.seo !== undefined) setSeoBai(doc, id, thayDoi.seo)
    if (thayDoi.dichPhatHanh !== undefined) setDichPhatHanh(doc, id, thayDoi.dichPhatHanh)
    if (thayDoi.ghiChuPhatHanh !== undefined) setGhiChuPhatHanh(doc, id, thayDoi.ghiChuPhatHanh)
    if (thayDoi.henDang !== undefined) setHenDang(doc, id, thayDoi.henDang)
    if (thayDoi.ngonNguGoc !== undefined) setNgonNguGoc(doc, id, thayDoi.ngonNguGoc)
    if (thayDoi.tomTat !== undefined) setTomTat(doc, id, thayDoi.tomTat)
    if (thayDoi.lienKet !== undefined) setLienKet(doc, id, thayDoi.lienKet)
    if (thayDoi.nhan !== undefined) setNhan(doc, id, thayDoi.nhan)
    return Y.encodeStateAsUpdate(doc, truoc)
  } finally {
    doc.destroy()
  }
}

/**
 * `normalizeForSearch` đi ra ngoài qua bundle để server dùng ĐÚNG MỘT bản với
 * app. Không chép tay sang `server/` — hai bản chuẩn hoá
 * lệch nhau là lỗi im lặng đúng kiểu mirror `khoaNhan`.
 * `src/utils/searchPages.ts` chỉ có `import type` nên không kéo DOM/IndexedDB
 * vào bundle headless.
 */
export { normalizeForSearch }

/** Sâu tối đa của cây `children` — cùng lý do với `blocksPlainText` bên
 *  exportImport.ts: dữ liệu tới từ CRDT/dán/nhập, không được phép tràn ngăn xếp. */
const DO_SAU_TOI_DA = 100

function textInline(manh: unknown, doSau = 0): string {
  if (doSau > DO_SAU_TOI_DA) return ''
  if (manh === null || typeof manh !== 'object') return ''
  const o = manh as { text?: unknown; content?: unknown }
  if (typeof o.text === 'string') return o.text
  // `link` bọc text con nên giữ chữ trong `content`. `pageLink` thì KHÔNG có
  // `content` (`pageLinkSpec` khai `content: 'none'`, xem `src/blocknote/schema.ts`)
  // — nó rơi xuống `return ''` cuối hàm, đúng như `inlineText` bên
  // `directiveExport.ts` đã ghi: "`pageLink` không chữ → ''".
  if (Array.isArray(o.content)) return o.content.map((con) => textInline(con, doSau + 1)).join('')
  return ''
}

/** Text của một ô bảng. Ô là mảng inline (dạng cũ) hoặc `{type:'tableCell', content:[...]}`. */
function textO(cell: unknown): string {
  const inline = Array.isArray(cell)
    ? cell
    : cell !== null && typeof cell === 'object' && Array.isArray((cell as { content?: unknown }).content)
      ? (cell as { content: unknown[] }).content
      : []
  // Bọc arrow: `.map(textInline)` sẽ đẩy index vào tham số `doSau`.
  return inline.map((manh) => textInline(manh)).join('')
}

/**
 * Text thuần của trang THEO BLOCK — đầu vào cho tìm toàn văn phía server.
 * Mỗi phần tử là một block; mỗi ô bảng là MỘT phần tử riêng để
 * đoạn trích chỉ về đúng ô. Bỏ ô công thức (text bắt đầu bằng `=`: agent tìm
 * chữ, không tìm biểu thức) và KHÔNG duyệt `props` (mermaid/chart/docHero giữ
 * mã nguồn hoặc JSON ở đó, không phải văn bản) — ngoại lệ duy nhất là
 * `formQuestion`: câu hỏi và đáp án của nó CHỈ nằm trong `props.data`, lấy
 * đúng hai mẩu chữ đó qua `parseQuestion`/`answerText` như `blocksPlainText`
 * bên app. Directive (`:::`) chỉ là biểu diễn markdown — ở tầng block,
 * callout/toggle/cột vẫn mang inline content nên chữ của chúng vẫn ra. Khác
 * `docMarkdownTuUpdate`: không cần workspace vì `@trang` không có chữ để tìm.
 */
export function docTextTuUpdate(update: Uint8Array): string[] {
  const doc = new Y.Doc()
  let blocks: unknown[]
  try {
    Y.applyUpdate(doc, update)
    blocks = fragmentToBlocks(doc.getXmlFragment('document-store')) as unknown[]
  } finally {
    doc.destroy()
  }
  const ra: string[] = []
  const day = (s: string) => {
    const gon = s.trim()
    if (gon !== '') ra.push(gon)
  }
  const duyet = (list: unknown[], doSau: number): void => {
    if (doSau > DO_SAU_TOI_DA) return
    for (const b of list) {
      if (b === null || typeof b !== 'object') continue
      const block = b as { type?: unknown; props?: unknown; content?: unknown; children?: unknown }
      if (block.type === 'formQuestion') {
        const model = parseQuestion((block.props as { data?: unknown } | undefined)?.data)
        day(model.prompt)
        day(answerText(model))
      } else if (Array.isArray(block.content)) {
        day(block.content.map((manh) => textInline(manh)).join(''))
      } else if (
        block.content !== null && typeof block.content === 'object' &&
        (block.content as { type?: unknown }).type === 'tableContent'
      ) {
        const rows = (block.content as { rows?: unknown }).rows
        if (Array.isArray(rows)) {
          for (const row of rows) {
            if (row === null || typeof row !== 'object') continue
            const cells = (row as { cells?: unknown }).cells
            if (!Array.isArray(cells)) continue
            for (const cell of cells) {
              const text = textO(cell)
              if (text.trimStart().startsWith('=')) continue
              day(text)
            }
          }
        }
      }
      if (Array.isArray(block.children)) duyet(block.children, doSau + 1)
    }
  }
  duyet(blocks, 0)
  return ra
}

/**
 * Replace every top-level `dubtrack` block for the same (videoId, giong) — and
 * the `## Lồng tiếng` heading right before each — with `blocksMoi`, inserted
 * where the LAST match was; no match → plain append. Re-dubbing the same voice
 * must not pile up blocks, otherwise the old sprite files stay referenced
 * forever and the GC can never reclaim them.
 *
 * Index arithmetic relies on `fragmentToBlocks` returning blocks in the same
 * order as the children of the root `blockGroup` — one blockContainer per
 * top-level block.
 *
 * CONVERSION RUNS ON A THROWAWAY CLONE, NEVER ON `doc`: y-prosemirror's
 * `createNodeFromYElement` deletes, right on the fragment it is converting,
 * any Yjs item it cannot build into a ProseMirror node (unknown block type —
 * see the docblock in `src/collab/conversion.ts`). `Y.encodeStateAsUpdate`
 * always carries a doc's FULL delete set regardless of the base state vector
 * passed to it, so if that stray deletion happened on `doc` it would ride
 * along in the diff this function returns and delete real content on the
 * user's live page when `/xong` applies it. Running `fragmentToBlocks` on a
 * clone keeps `doc` pristine; if the clone lost a child during conversion,
 * indices no longer line up with the live `goc` and we fall back to a plain
 * append instead of risking a delete at the wrong (shifted) position.
 */
export function thayDubtrackUpdate(
  hienTai: Uint8Array,
  blocksMoi: unknown[],
  khoa: { videoId: string; giong: string },
): Uint8Array {
  const doc = new Y.Doc()
  // Ba doc nháp của hàm này (doc gốc, clone để chuyển đổi, doc dựng khối mới)
  // đều bị huỷ trong `finally` — kể cả ở các nhánh `return` sớm rơi về append.
  let clone: Y.Doc | null = null
  let docNhap: Y.Doc | null = null
  try {
    Y.applyUpdate(doc, hienTai)
    const frag = doc.getXmlFragment('document-store')
    const goc = frag.get(0)
    if (!(goc instanceof Y.XmlElement) || goc.nodeName !== 'blockGroup') {
      return suaNoiDungUpdate(hienTai, blocksMoi, 'append')
    }
    clone = new Y.Doc()
    Y.applyUpdate(clone, hienTai)
    const gocClone = clone.getXmlFragment('document-store').get(0) as Y.XmlElement
    const truocDem = gocClone.length
    const blocks = fragmentToBlocks(clone.getXmlFragment('document-store')) as { type?: string; props?: { source?: unknown }; content?: unknown }[]
    // Two ways the index arithmetic below stops being safe. First: conversion
    // dropped an unbuildable child from the clone, so `blocks` no longer maps to
    // the children of the live `goc`. Second: even with nothing dropped, the
    // block list must line up ONE-TO-ONE with the live root's children — a root
    // child that yields no block (a stray `XmlText` from a bad merge, a shape
    // the converter skips instead of deleting) shifts every later index, and
    // `goc.delete(i, 1)` would then cut the wrong block out of the user's page.
    if (gocClone.length !== truocDem || blocks.length !== goc.length) {
      return suaNoiDungUpdate(hienTai, blocksMoi, 'append')
    }
    const xoa = new Set<number>()
    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i]
      if (b.type !== 'dubtrack') continue
      const m = docDubtrack(String(b.props?.source ?? ''))
      if (m === null || m.videoId !== khoa.videoId || m.giong !== khoa.giong) continue
      xoa.add(i)
      const truoc = blocks[i - 1]
      if (i > 0 && truoc.type === 'heading' && textCuaBlock(truoc) === HEADING_LONG_TIENG_XUAT) xoa.add(i - 1)
    }
    if (xoa.size === 0) return suaNoiDungUpdate(hienTai, blocksMoi, 'append')
    const truoc = Y.encodeStateVector(doc)
    docNhap = new Y.Doc()
    const nhap = docNhap.getXmlFragment('nhap')
    blocksIntoFragment(blocksMoi as never, nhap)
    const conMoi = (nhap.get(0) as Y.XmlElement).toArray().map((n) => n.clone()) as (Y.XmlElement | Y.XmlText)[]
    const viTri = Math.max(...xoa)
    doc.transact(() => {
      // Delete from the end so earlier indices stay valid; then insert at the
      // slot the last match occupied (indices below it shift by the deletions
      // that happened before it).
      const chiSo = [...xoa].sort((a, b) => b - a)
      for (const i of chiSo) goc.delete(i, 1)
      const daXoaTruoc = chiSo.filter((i) => i < viTri).length
      goc.insert(viTri - daXoaTruoc, conMoi)
    })
    return Y.encodeStateAsUpdate(doc, truoc)
  } finally {
    doc.destroy()
    clone?.destroy()
    docNhap?.destroy()
  }
}

function textCuaBlock(b: { content?: unknown }): string {
  return Array.isArray(b.content) ? b.content.map((m) => textInline(m)).join('').trim() : ''
}

export interface ThamChieuFile { url: string; videoId: string | null; giong: string | null }
const LOAI_CO_URL = new Set(['image', 'video', 'audio', 'file'])

/**
 * File URLs a page references, read from BLOCK JSON — never from markdown:
 * BlockNote's markdown export has no form for `<audio src>`/`<video src>`, so
 * a markdown-based scan would let the GC delete a user's hand-uploaded audio.
 *
 * `null` = THE PAGE COULD NOT BE READ, which is NOT the same as `[]`. Callers
 * feed the result to `dongBoFileRefsCuaTrang`, where an empty list means
 * "delete every ref of this page" — so a page we failed to decode must never
 * come back as `[]`. Two ways decoding fails:
 *   - the root element is not a `blockGroup` (corrupt doc, or a bad merge that
 *     left an `XmlText` at the root — see `suaNoiDungUpdate`);
 *   - `fragmentToBlocks` DROPPED a block: y-prosemirror deletes, right on the
 *     fragment it converts, any item it cannot build into a ProseMirror node
 *     (unknown block type — `src/collab/conversion.ts`). The server bundle can
 *     lag the client (deploy-main does not ship agent-bundle), so a block type
 *     the client already writes is a real production case; the blocks we did
 *     get back are an INCOMPLETE picture of the page.
 * The drop is detected by counting blocks RECURSIVELY on both sides
 * (`demKhoiTrongFragment` over the raw Yjs tree, `demKhoiDeQuy` over the
 * result) — comparing only the root's children would miss a nested block being
 * deleted at its own level, which is exactly the shape of an audio block
 * inside a column layout or a list item. `<` rather than `!==` for the same
 * reason `soKhoiBiRot` clamps at zero: conversion can only drop, never add,
 * and a count that somehow grew must not be read as a failure.
 */
export function docThamChieuFile(update: Uint8Array): ThamChieuFile[] | null {
  const blocks = docKhoiDayDu(update)
  if (blocks === null) return null
  const theoUrl = new Map<string, ThamChieuFile>()
  const duyet = (list: unknown[], doSau: number): void => {
    if (doSau > DO_SAU_TOI_DA) return
    for (const b of list) {
      if (b === null || typeof b !== 'object') continue
      const block = b as { type?: unknown; props?: { url?: unknown; source?: unknown }; children?: unknown }
      if (typeof block.type === 'string' && LOAI_CO_URL.has(block.type)) {
        const url = block.props?.url
        if (typeof url === 'string' && url !== '' && !theoUrl.has(url)) theoUrl.set(url, { url, videoId: null, giong: null })
      } else if (block.type === 'dubtrack') {
        const m = docDubtrack(String(block.props?.source ?? ''))
        if (m !== null) for (const f of m.files) theoUrl.set(f.url, { url: f.url, videoId: m.videoId, giong: m.giong })
      }
      if (Array.isArray(block.children)) duyet(block.children, doSau + 1)
    }
  }
  duyet(blocks, 0)
  return [...theoUrl.values()]
}

/** Every block of the page, or `null` when the page cannot be read in full — see `docThamChieuFile`. */
function docKhoiDayDu(update: Uint8Array): unknown[] | null {
  const doc = new Y.Doc()
  try {
    Y.applyUpdate(doc, update)
    const frag = doc.getXmlFragment('document-store')
    const goc = frag.get(0)
    if (!(goc instanceof Y.XmlElement) || goc.nodeName !== 'blockGroup') return null
    const truocDem = demKhoiTrongFragment(frag)
    const blocks = fragmentToBlocks(frag) as unknown[]
    return demKhoiDeQuy(blocks as { children?: unknown[] }[]) < truocDem ? null : blocks
  } finally {
    doc.destroy()
  }
}

/**
 * Subtitle rows and dubtracks of `videoId` on a page — what the
 * server hashes at task creation and at `/xong`, and the source manifests it
 * may reuse. `null` = unreadable page, same guard as `docThamChieuFile`: a page
 * we could only half decode must not look like "no table".
 */
export function docDuLieuLongTieng(update: Uint8Array, videoId: string): DuLieuLongTieng | null {
  const blocks = docKhoiDayDu(update)
  return blocks === null ? null : docBangLongTieng(blocks as BlockLike[], videoId)
}

/** Table under the heading as keyed rows; an unreadable page is a non-standard table, never "no table". */
export function docBangUpdate(update: Uint8Array, tieuDe: string): BangDoc | { loi: LoiBang } {
  const blocks = docKhoiDayDu(update)
  return blocks === null ? { loi: 'bang_khong_chuan' } : docBang(blocks, tieuDe)
}

/** One row upsert/delete as a cell-level Y update (`update: null` = nothing to write). */
export function suaHangBangUpdate(hienTai: Uint8Array, yc: YeuCauSuaHang): KetQuaSuaHang {
  const blocks = docKhoiDayDu(hienTai)
  return blocks === null ? { loi: 'bang_khong_chuan' } : suaHangBang(hienTai, blocks, yc)
}
