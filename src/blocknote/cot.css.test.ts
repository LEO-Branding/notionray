import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import postcss, { type Declaration, type Rule } from 'postcss'
import { describe, expect, it } from 'vitest'

const DIR = path.dirname(fileURLToPath(import.meta.url))
const CSS_PATH = path.join(DIR, 'cot.css')

function read(filePath: string): string {
  return existsSync(filePath) ? readFileSync(filePath, 'utf8') : ''
}

interface CssRule {
  selector: string
  decls: Record<string, string>
}

function collectRules(css: string): CssRule[] {
  const rules: CssRule[] = []
  postcss.parse(css).walkRules((rule: Rule) => {
    const declarations = rule.nodes.filter((node): node is Declaration => node.type === 'decl')
    rules.push({
      // Gộp khoảng trắng: selector dài được prettier ngắt dòng, nên chuỗi thô
      // chứa `\n` + thụt lề và mọi phép `includes` trên nó đều trượt.
      selector: rule.selector.replace(/\s+/g, ' ').trim(),
      decls: Object.fromEntries(
        // Khai trùng prop trong cùng rule thì bản SAU thắng, đúng như cascade.
        declarations.map((decl) => [decl.prop, decl.value.trim()]),
      ),
    })
  })
  return rules
}

const rules = collectRules(read(CSS_PATH))

/**
 * VÌ SAO CẦN GATE ĐỌC CSS, KHÔNG PHẢI TEST RENDER: jsdom không tính layout —
 * `getBoundingClientRect()` trả toàn 0 và `position`/`top`/`left` không hề được
 * áp — nên test mount editor thật trong jsdom vẫn xanh dù `.cot-chon-popover`
 * thiếu hẳn `position: fixed`. Sai chỉ lộ ra trên trình duyệt: popover tính toạ
 * độ theo VIEWPORT (`tinhViTriPopover`), mà `position: absolute` lại đo theo
 * tài liệu — trang vừa cuộn một nhịp là menu bay khỏi ô. Gate đọc văn bản CSS
 * bằng postcss AST là lưới cuối cùng còn lại cho các bất biến này.
 */
describe('cot.css — popover danh sách chọn', () => {
  it('.cot-chon-popover phải là position: fixed — toạ độ tính theo viewport', () => {
    const rule = rules.find((r) => r.selector === '.cot-chon-popover')
    expect(rule, 'thiếu rule .cot-chon-popover').toBeDefined()
    expect(
      rule!.decls.position,
      'thiếu position: fixed — `tinhViTriPopover` trả toạ độ viewport, đặt absolute là menu trôi khi cuộn',
    ).toBe('fixed')
  })

  // Trần `MAX_LUA_CHON = 20` mục cao hơn hẳn màn hình. `max-height` +
  // `overflow-y` là thứ làm `scrollIntoView` của mục hoạt động có nghĩa; bỏ nó
  // thì popover dài quá viewport và không cuộn nổi tới mục cuối.
  it('.cot-chon-popover phải giới hạn chiều cao và cuộn được', () => {
    const rule = rules.find((r) => r.selector === '.cot-chon-popover')
    expect(rule!.decls['max-height'], 'thiếu max-height').toBeDefined()
    expect(rule!.decls['overflow-y']).toBe('auto')
  })

  it('.cot-chon-popover phải nổi trên nội dung nhưng dưới modal', () => {
    const rule = rules.find((r) => r.selector === '.cot-chon-popover')
    const z = Number.parseFloat(rule?.decls['z-index'] ?? '')
    expect(z).toBeGreaterThanOrEqual(60)
    expect(z, 'z-index ≥ 1000 là leo lên trên modal').toBeLessThan(1000)
  })

  /**
   * Một nút 18×18 `position: absolute` treo ở mép phải ô từng bị bỏ vì đo được nó CHE ký tự cuối dòng khi cột hẹp
   * (`document.elementFromPoint` tại tâm chữ trả về chính nút) và còn treo lại
   * sau khi con trỏ đã rời ô. Nút bị bỏ hẳn: danh sách mở bằng cú
   * bấm vào chính ô. Ai định dựng lại một nút trong ô thì đọc lại chỗ này trước.
   */
  it('KHÔNG còn style nào cho nút trong ô — nút cũ che chữ ở cột hẹp', () => {
    expect(rules.map((r) => r.selector).filter((s) => s.includes('cot-chon-nut'))).toEqual([])
  })

  /**
   * Không thứ gì trong file này được nổi lên TRONG ô.
   *
   * Khoá theo BẤT BIẾN chứ không theo tên class: bản đầu của gate này hỏi đúng
   * một selector (`.cot-o-chon`) và `if (rule === undefined) return`, nên khi
   * rule đó biến mất hẳn thì cả ca test không đo gì nữa — và một nút quay lại
   * dưới tên khác (`.cot-o-mo-menu { position: absolute }`) lọt sạch.
   *
   * `position: absolute` là chữ ký của thứ đặt đè lên vùng chữ; popover thì
   * `fixed` (toạ độ viewport, do `tinhViTriPopover` tính) nên không dính luật.
   */
  it('KHÔNG rule nào dùng position: absolute — đó là chữ ký của nút trong ô', () => {
    const pham = rules.filter((r) => r.decls.position === 'absolute')
    expect(
      pham.map((r) => r.selector),
      'một phần tử absolute trong ô sẽ che ký tự cuối dòng ở cột hẹp — đúng lỗi đã bỏ nút để tránh',
    ).toEqual([])
  })

  // `::before`/`::after` là đường vòng còn lại để nhét một mũi tên vào ô mà
  // không cần phần tử nào — `content` là thứ duy nhất làm nó hiện ra.
  it('KHÔNG pseudo-element nào chèn nội dung vào ô', () => {
    const pham = rules.filter(
      (r) => /::(before|after)/.test(r.selector) && r.decls.content !== undefined,
    )
    expect(pham.map((r) => r.selector)).toEqual([])
  })

  // Ô vẫn không được khai thứ gì chiếm chỗ trong luồng chữ — giữ nguyên vế này,
  // nhưng nói rõ nhánh "chưa có rule nào" là hợp lệ thay vì lặng lẽ bỏ qua.
  it('.cot-o-chon không chiếm một pixel nào của vùng chữ', () => {
    const rule = rules.find((r) => r.selector === '.cot-o-chon')
    if (rule === undefined) {
      expect(rules.map((r) => r.selector)).not.toContain('.cot-o-chon')
      return
    }
    for (const prop of ['padding-right', 'padding', 'background', 'background-image']) {
      expect(rule.decls[prop], `.cot-o-chon không được khai ${prop}`).toBeUndefined()
    }
  })
})
