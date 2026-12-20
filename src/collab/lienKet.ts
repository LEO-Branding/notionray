import type * as Y from 'yjs'
import * as YRuntime from 'yjs'
import type { Block } from '../models/types'

// Chỉ mục liên kết giữa trang.
//
// `lienKet` trên meta trang là trường DẪN XUẤT từ nội dung: quét node inline
// `pageLink` trong Y.XmlFragment. Wire format (`nodeName === 'pageLink'`,
// attribute `pageId`) được `src/pageLinkWireFormat.test.ts` khoá bằng
// BlockNote thật; test của file này cũng dựng dữ liệu bằng BlockNote thật để
// scanner được kiểm chứng NGƯỢC, không phải trên cây tự dựng.
//
// Server có scanner riêng cùng hình (`server/src/publicTree.ts:pageIdTrongDoc`)
// — CỐ Ý không dùng chung (xem docblock bên đó): hai bản độc lập cùng bị test
// wire-format soi là lưới an toàn khi BlockNote đổi cách lưu.

const NODE_PAGE_LINK = 'pageLink'

/** Mọi pageId mà nội dung trỏ tới — duy nhất, theo thứ tự xuất hiện đầu tiên. */
export function timLienKetTrongFragment(fragment: Y.XmlFragment): string[] {
  const ids = new Set<string>()
  const duyet = (node: Y.XmlFragment | Y.XmlElement): void => {
    node.forEach((child) => {
      if (!(child instanceof YRuntime.XmlElement)) return
      if (child.nodeName === NODE_PAGE_LINK) {
        const id = child.getAttribute('pageId')
        if (typeof id === 'string' && id !== '') ids.add(id)
      }
      duyet(child)
    })
  }
  duyet(fragment)
  return [...ids]
}

/** So TẬP (không so thứ tự) — để không tạo update CRDT khi nội dung đổi
 *  nhưng danh sách trang được trỏ tới vẫn vậy. `undefined` = chưa có = []. */
export function lienKetKhac(a: readonly string[] | undefined, b: readonly string[]): boolean {
  const x = [...(a ?? [])].sort()
  const y = [...b].sort()
  if (x.length !== y.length) return true
  return x.some((v, i) => v !== y[i])
}

/** Đường đọc khoan dung từ Y.Map (cùng khuôn `chuanHoaDichPhatHanh`): mục
 *  hỏng bị bỏ, không ném; luôn trả mảng MỚI vì Y.Map trả đúng tham chiếu đã
 *  lưu, để lọt ra ngoài là caller sửa được CRDT ngoài transact. */
export function chuanHoaLienKet(v: unknown): string[] | undefined {
  if (!Array.isArray(v)) return undefined
  const ra: string[] = []
  for (const m of v) if (typeof m === 'string' && m !== '' && !ra.includes(m)) ra.push(m)
  return ra.length === 0 ? undefined : ra
}

const DO_DAI_TRICH = 160
const DO_SAU_TOI_DA = 100

interface InlineLa { type?: unknown; text?: unknown; props?: { pageId?: unknown }; content?: unknown }
interface BlockLa { content?: unknown; children?: unknown }

/** Một ô bảng: mảng inline trần, hoặc object bọc `{ content }` — BlockNote
 *  0.52.1 đổi sang hình sau, dữ liệu cũ vẫn còn hình trước (xem `trichDoanCoLink`). */
function doiO(cell: unknown, idMap: ReadonlyMap<string, string>): unknown {
  if (cell !== null && typeof cell === 'object' && 'content' in (cell as object))
    return { ...(cell as object), content: doiInline((cell as { content: unknown }).content, idMap, 0) }
  return doiInline(cell, idMap, 0)
}

function doiInline(content: unknown, idMap: ReadonlyMap<string, string>, doSau: number): unknown {
  if (doSau > DO_SAU_TOI_DA || !Array.isArray(content)) return content
  return (content as InlineLa[]).map((item) => {
    if (item === null || typeof item !== 'object') return item
    const ra: Record<string, unknown> = { ...(item as Record<string, unknown>) }
    if (item.type === NODE_PAGE_LINK && typeof item.props?.pageId === 'string') {
      const moi = idMap.get(item.props.pageId)
      if (moi !== undefined) ra.props = { ...item.props, pageId: moi }
    }
    if (item.content !== undefined) ra.content = doiInline(item.content, idMap, doSau + 1)
    return ra
  })
}

function doiDsBlock(ds: readonly unknown[], idMap: ReadonlyMap<string, string>, doSau: number): unknown[] {
  if (doSau > DO_SAU_TOI_DA) return [...ds]
  return ds.map((b) => {
    if (b === null || typeof b !== 'object') return b
    const blk = b as BlockLa
    const ra: Record<string, unknown> = { ...(b as Record<string, unknown>) }
    if (Array.isArray(blk.content)) ra.content = doiInline(blk.content, idMap, 0)
    else if (blk.content !== null && typeof blk.content === 'object') {
      const rows = (blk.content as { rows?: unknown }).rows
      if (Array.isArray(rows))
        ra.content = {
          ...(blk.content as object),
          rows: (rows as { cells?: unknown }[]).map((row) =>
            Array.isArray(row?.cells) ? { ...row, cells: row.cells.map((c) => doiO(c, idMap)) } : row),
        }
    }
    if (Array.isArray(blk.children)) ra.children = doiDsBlock(blk.children, idMap, doSau + 1)
    return ra
  })
}

/**
 * Bản SAO của `blocks` với mọi `pageLink.props.pageId` đổi theo `idMap`. Id
 * không có trong map GIỮ NGUYÊN — không có trang mới nào để trỏ tới, link chết
 * y như trước khi nhập chứ không tệ hơn.
 *
 * Phải chạy TRƯỚC `blocksIntoFragment` ở đường nhập JSON: nội dung là nguồn
 * chân lý của `lienKet`, nên nếu để id cũ nằm lại trong fragment thì lượt tự
 * chữa ĐẦU TIÊN (`useCapNhatLienKet` khi mở trang, hoặc nút "Xây lại chỉ mục")
 * quét ra id cũ, thấy lệch với chỉ mục đã remap đúng rồi GHI ĐÈ bằng id đã
 * chết — im lặng, và sau lượt đó nội dung với meta lại KHỚP nhau nên không còn
 * gì phát hiện ra được nữa. Không sửa `blocks` gốc (caller sở hữu `AppState`).
 */
export function doiIdLienKetTrongBlocks(
  blocks: readonly Block[],
  idMap: ReadonlyMap<string, string>,
): Block[] {
  return doiDsBlock(blocks, idMap, 0) as Block[]
}

/** Duyệt một mảng inline: gom chữ vào `chuoi`, trả true nếu gặp pageLink trỏ `pageId`. */
function duyetInline(content: unknown, pageId: string, chuoi: string[], doSau: number): boolean {
  if (doSau > DO_SAU_TOI_DA || !Array.isArray(content)) return false
  let khop = false
  for (const item of content as InlineLa[]) {
    if (item === null || typeof item !== 'object') continue
    if (item.type === NODE_PAGE_LINK && item.props?.pageId === pageId) khop = true
    if (typeof item.text === 'string') chuoi.push(item.text)
    if (item.content !== undefined && duyetInline(item.content, pageId, chuoi, doSau + 1)) khop = true
  }
  return khop
}

/** Đoạn trích cho panel backlink: text thuần của các block có `@trang` trỏ
 *  `pageId`, gồm cả ô bảng và block con. Cắt `DO_DAI_TRICH` ký tự. */
export function trichDoanCoLink(blocks: readonly Block[], pageId: string, gioiHan = 2): string[] {
  const ra: string[] = []
  const duyet = (ds: readonly unknown[], doSau: number): void => {
    if (doSau > DO_SAU_TOI_DA) return
    for (const b of ds as BlockLa[]) {
      if (ra.length >= gioiHan) return
      if (b === null || typeof b !== 'object') continue
      const chuoi: string[] = []
      let khop = false
      if (Array.isArray(b.content)) khop = duyetInline(b.content, pageId, chuoi, 0)
      else if (b.content !== null && typeof b.content === 'object') {
        const rows = (b.content as { rows?: unknown }).rows
        if (Array.isArray(rows)) {
          for (const row of rows as { cells?: unknown }[]) {
            if (!Array.isArray(row?.cells)) continue
            for (const cell of row.cells as unknown[]) {
              const noiDung = cell !== null && typeof cell === 'object' && 'content' in (cell as object)
                ? (cell as { content: unknown }).content : cell
              if (duyetInline(noiDung, pageId, chuoi, 0)) khop = true
              chuoi.push(' ')
            }
          }
        }
      }
      if (khop) ra.push(chuoi.join('').slice(0, DO_DAI_TRICH))
      if (Array.isArray(b.children)) duyet(b.children, doSau + 1)
    }
  }
  duyet(blocks, 0)
  return ra
}
