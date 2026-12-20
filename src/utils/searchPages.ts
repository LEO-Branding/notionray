import type { Page } from '../models/types'

/**
 * Chuẩn hóa cho so khớp: lowercase → NFD bỏ dấu kết hợp → đ/Đ → d.
 * lowercase TRƯỚC để Đ thành đ rồi mới map. GIỮ NGUYÊN độ dài với đầu vào NFC
 * (dạng bàn phím Việt gõ ra) — searchPages dựa vào đó để đổi tọa độ khớp từ
 * chuỗi chuẩn hóa về chuỗi gốc; đầu vào đã-NFD làm tọa độ lệch vài ký tự,
 * chấp nhận (snippet chỉ hơi xê dịch, không sai trang).
 */
export function normalizeForSearch(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
}

interface UnknownBlock {
  content?: unknown
  children?: unknown[]
}

/**
 * Gom text từ inline content (mảng styled-text/link) hoặc table content.
 * Ô bảng của BlockNote có HAI dạng tùy phiên bản/loại bảng: mảng inline cũ
 * (`cells: [[...]]`, rơi thẳng vào nhánh mảng ở trên) hoặc object
 * `{type:'tableCell', content:[...]}` (0.52.1) — nhánh object bên dưới phải
 * nhận diện `content` của CHÍNH cell trước khi coi nó là `{rows}` của bảng,
 * nếu không text trong ô bị nuốt im lặng.
 */
function collectInline(content: unknown, out: string[]): void {
  if (Array.isArray(content)) {
    for (const item of content) {
      if (item && typeof item === 'object') {
        const o = item as { text?: unknown; content?: unknown }
        if (typeof o.text === 'string') out.push(o.text)
        // link: { type:'link', content: [styled text...] }; tableCell object tương tự.
        if (o.content !== undefined) collectInline(o.content, out)
      }
    }
    return
  }
  if (content && typeof content === 'object') {
    const c = content as { content?: unknown; rows?: { cells?: unknown[] }[] }
    // ô dạng object: { type:'tableCell', props, content: [...] } — không phải {rows}.
    if (c.content !== undefined) {
      collectInline(c.content, out)
      return
    }
    // bảng: { type:'tableContent', rows: [{ cells: [...] }] }
    for (const row of c.rows ?? []) for (const cell of row.cells ?? []) collectInline(cell, out)
  }
}

/**
 * Văn bản thuần của một trang (không gồm tiêu đề). CHỦ ĐÍCH không duyệt
 * `props`: source của mermaid/chart là mã nguồn sơ đồ, không phải văn bản.
 */
export function extractPageText(page: Page): string {
  const out: string[] = []
  const walk = (blocks: readonly unknown[]) => {
    for (const b of blocks) {
      const block = b as UnknownBlock
      collectInline(block.content, out)
      if (Array.isArray(block.children)) walk(block.children)
    }
  }
  walk(page.blocks)
  return out.join(' ')
}

export interface PreparedPage {
  id: string
  title: string
  normTitle: string
  body: string
  normBody: string
}

/**
 * Bước trích + chuẩn hóa tách khỏi bước so khớp: UI memo
 * kết quả này theo [pages] nên mỗi phím gõ chỉ chạy phần filter chuỗi, không
 * trích lại văn bản của mọi trang.
 */
export function preparePages(pages: readonly Page[]): PreparedPage[] {
  return pages.map((page) => {
    const body = extractPageText(page)
    return {
      id: page.id,
      title: page.title,
      normTitle: normalizeForSearch(page.title),
      body,
      normBody: normalizeForSearch(body),
    }
  })
}

/**
 * Cùng bước chuẩn bị của `preparePages`, nhưng nhận thẳng {id, title, body} đã
 * trích sẵn thay vì `Page` — dùng ở `SearchModal`: trên nền CRDT,
 * trang chỉ có `PageMeta` (không có `blocks`) + văn bản trích riêng qua
 * `collab/exportImport.ts:getPageText`, không có `Page` đầy đủ để đưa cho
 * `preparePages`.
 */
export function prepareSearchEntries(
  entries: readonly { id: string; title: string; body: string }[],
): PreparedPage[] {
  return entries.map(({ id, title, body }) => ({
    id,
    title,
    normTitle: normalizeForSearch(title),
    body,
    normBody: normalizeForSearch(body),
  }))
}

export interface SearchHit {
  pageId: string
  title: string
  /** Đoạn thân quanh vị trí khớp đầu; '' nếu chỉ khớp tiêu đề. */
  snippet: string
  /** Vị trí bắt đầu TRONG snippet của term cần highlight; -1 nếu không có.
   *  matchLength là độ dài của MỘT term (term xuất hiện sớm nhất trong thân),
   *  KHÔNG phải cả cụm query — quyết định P4b: highlight một term là đủ để mắt
   *  bám vào vùng khớp, không gộp cụm. */
  matchStart: number
  matchLength: number
  titleMatched: boolean
}

const SNIPPET_BEFORE = 40
const SNIPPET_AFTER = 60

/**
 * Quét trực tiếp, không index: với quy mô vài trăm trang, filter chuỗi dưới ms
 * — và không bao giờ có bug "index lệch state". Nhiều từ là AND trên
 * (tiêu đề + thân); xếp hạng: khớp tiêu đề đứng trước.
 */
export function searchPrepared(prepared: readonly PreparedPage[], query: string): SearchHit[] {
  const terms = normalizeForSearch(query).split(/\s+/).filter(Boolean)
  if (terms.length === 0) return []

  const hits: SearchHit[] = []
  for (const { id, title, normTitle, body, normBody } of prepared) {
    const haystack = `${normTitle} ${normBody}`
    if (!terms.every((t) => haystack.includes(t))) continue

    const titleMatched = terms.every((t) => normTitle.includes(t))
    // Vị trí khớp đầu trong THÂN của term xuất hiện sớm nhất (nếu có).
    let pos = -1
    let matchLength = 0
    for (const t of terms) {
      const i = normBody.indexOf(t)
      if (i !== -1 && (pos === -1 || i < pos)) {
        pos = i
        matchLength = t.length
      }
    }
    let snippet = ''
    let matchStart = -1
    if (pos !== -1) {
      const start = Math.max(0, pos - SNIPPET_BEFORE)
      const end = Math.min(body.length, pos + matchLength + SNIPPET_AFTER)
      snippet = `${start > 0 ? '…' : ''}${body.slice(start, end)}${end < body.length ? '…' : ''}`
      matchStart = pos - start + (start > 0 ? 1 : 0) // +1 cho ký tự '…'
    }
    hits.push({ pageId: id, title, snippet, matchStart, matchLength, titleMatched })
  }
  return hits.sort((a, b) => Number(b.titleMatched) - Number(a.titleMatched))
}

export function searchPages(pages: readonly Page[], query: string): SearchHit[] {
  return searchPrepared(preparePages(pages), query)
}
