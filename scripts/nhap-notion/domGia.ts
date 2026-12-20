// Dựng DOM giả cho bundle chuyển đổi HTML — BlockNote cần `document` ngay từ
// lúc import module. PHẢI gọi ensureDom() TRƯỚC khi import bundle. Chỉ điền
// global còn THIẾU, không đè thứ Node đã có.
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
