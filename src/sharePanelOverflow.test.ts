// WHY file riêng, cùng khuôn `searchModalOverflow.test.ts`: bug nằm ở RULE CSS
// trong App.css, mà jsdom không chạy layout engine thật (mọi
// `getBoundingClientRect()` trả 0) — một test render component sẽ luôn xanh bất
// kể CSS đúng hay sai. Khoá thuộc tính bằng postcss AST, đọc App.css THẬT.
//
// Hồi quy được khoá: bảng chia sẻ cao do NGƯỜI DÙNG quyết (panel luật tô màu
// tới 20 dòng, mỗi dòng bảy ô wrap 2-3 hàng). Khi còn là Radix Popover, rule
// `.share-panel` phải tự khai max-height + overflow; nay bảng là thân của side
// panel `.lich-su-panel-than` (PanelChiaSe) — thân đó là thứ cuộn, nên phải
// giữ `overflow` cuộn được VÀ `min-height: 0` (con flex mặc định
// `min-height: auto` sẽ phình theo nội dung thay vì cuộn, đẩy nút "Thêm luật"
// rơi khỏi màn hình y như bug cũ). `.share-panel` KHÔNG được khai lại
// max-height/overflow riêng: hai vùng cuộn lồng nhau là thanh cuộn kép.
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import postcss, { type Rule } from 'postcss'
import { describe, expect, it } from 'vitest'

const dir = path.dirname(fileURLToPath(import.meta.url))
const css = readFileSync(path.join(dir, 'App.css'), 'utf8')
const root = postcss.parse(css)

/** Rule ở khối gốc (không nằm trong @media) theo đúng selector. */
function ruleGoc(selector: string): Rule | undefined {
  let found: Rule | undefined
  root.walkRules((r) => {
    if (r.selector === selector && r.parent?.type === 'root' && !found) found = r
  })
  return found
}

function decls(rule: Rule): Map<string, string> {
  const m = new Map<string, string>()
  // Thân có ngoặc: callback của postcss khai trả `false | void` (trả `false`
  // là dừng duyệt), mà `Map.set` trả về chính Map — arrow rút gọn đỏ tsc.
  rule.walkDecls((d) => {
    m.set(d.prop, d.value)
  })
  return m
}

describe('bảng chia sẻ tự xử lý tràn — thân side panel là vùng cuộn duy nhất', () => {
  it('.lich-su-panel-than cuộn được (overflow khác visible) và min-height: 0', () => {
    const rule = ruleGoc('.lich-su-panel-than')
    expect(rule, '.lich-su-panel-than (khối gốc)').toBeDefined()
    const d = decls(rule!)
    const overflow = d.get('overflow-y') ?? d.get('overflow')
    expect(overflow, 'phải khai overflow/overflow-y').toBeDefined()
    expect(overflow).not.toBe('visible')
    expect(d.get('min-height')).toBe('0')
  })

  it('.share-panel không tự cuộn nữa (không max-height/overflow riêng)', () => {
    const rule = ruleGoc('.share-panel')
    expect(rule, '.share-panel (khối gốc)').toBeDefined()
    const d = decls(rule!)
    expect(d.has('max-height')).toBe(false)
    expect(d.has('overflow-y')).toBe(false)
    expect(d.has('overflow')).toBe(false)
  })
})
