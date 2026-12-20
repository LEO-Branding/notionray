// server/src/domGia.ts
//
// Dựng DOM giả (jsdom) cho bundle chuyển đổi agent — BlockNote cần `document`
// và họ hàng ngay từ lúc import module (markdownImport/markdownExport dựng
// BlockNoteEditor ở module scope). PHẢI gọi ensureDom() TRƯỚC khi import
// bundle/module chuyển đổi. Chỉ điền global còn THIẾU — không đè thứ Node đã
// có (vd `navigator` là getter read-only từ Node 21+).
import { JSDOM } from 'jsdom'

let dom: JSDOM | null = null

export function ensureDom(): void {
  if (dom !== null) return
  dom = new JSDOM('<!doctype html><html><body></body></html>')
  const w = dom.window as unknown as Record<string, unknown>
  const g = globalThis as unknown as Record<string, unknown>
  for (const k of [
    'document', 'DOMParser', 'Node', 'Text', 'Element', 'HTMLElement',
    'SVGElement', 'DocumentFragment', 'NodeFilter', 'XMLSerializer',
  ]) {
    if (g[k] === undefined) g[k] = w[k]
  }
  if (g.window === undefined) g.window = dom.window
}
