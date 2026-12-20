import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import postcss, { type Declaration, type Rule } from 'postcss'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, waitFor } from '@testing-library/react'
import * as Y from 'yjs'
import { createPage } from '../models/factory'
import { blocksIntoFragment } from '../collab/conversion'
import type { Page } from '../models/types'
import { installBlocknotePolyfills } from '../test/blocknoteJsdomPolyfills'
import { ThemeProvider } from '../theme/ThemeProvider'

// Polyfill jsdom cho ProseMirror/BlockNote — cần vì các test dưới đây mount
// Editor THẬT để đối chiếu selector trong CSS override với DOM BlockNote thật sự
// render ra.
//
// WHY tự so cascade thay vì để `getComputedStyle` làm hộ: jsdom 26.1.0 KHÔNG
// implement specificity — nó chỉ lấy rule KHỚP CUỐI CÙNG theo thứ tự nguồn. Đã
// probe trực tiếp trên jsdom 26.1.0:
//   `#x{color:red} div{color:blue}`  -> rgb(0,0,255)   (đúng CSS phải là red)
//   `.c{color:green} div{color:blue}`-> rgb(0,0,255)   (đúng CSS phải là green)
//   `div{color:blue} #x{color:red}`  -> rgb(255,0,0)   (đúng, nhưng chỉ vì #x đứng sau)
// Tức getComputedStyle KHÔNG phân biệt được "thắng nhờ specificity" với "thắng
// nhờ đứng sau". Mà toàn bộ giá trị của nhóm test này nằm đúng ở chỗ đó: override
// phải thắng BlockNote BẰNG SPECIFICITY. Dùng getComputedStyle sẽ cho xanh giả —
// đã đo: hạ `.bn-root` xuống `:where(.bn-root)` (mất 1 bậc class) thì
// getComputedStyle vẫn trả về "var(--text)".
// (Ghi chú phụ: jsdom cũng không resolve var(), nên nó trả về nguyên văn chuỗi
// "var(--text)" — không dùng để kiểm giá trị màu thật được.)
installBlocknotePolyfills()

const DIR = path.dirname(fileURLToPath(import.meta.url))
const OVERRIDES_CSS_PATH = path.join(DIR, 'blocknote-overrides.css')
const INDEX_CSS_PATH = path.join(DIR, '..', 'index.css')
// CSS mà app THỰC SỰ NẠP — nguồn duy nhất của ngưỡng specificity phải thắng.
//
// WHY `@blocknote/react` chứ không `@blocknote/core`: chuỗi import thật là
// `src/components/Editor.tsx` -> `@blocknote/mantine/style.css` ->
// `@blocknote/mantine/src/style.css` -> `blocknoteStyles.css` ->
// `@import url("@blocknote/react/style.css")` -> file dưới đây.
// `@blocknote/core/dist/style.css` KHÔNG nằm trong chuỗi đó. Hai file
// chứa rule <select>/<option> y hệt nhau nên đọc nhầm không đổi kết quả, nhưng
// ĐÚNG kịch bản mà test này sinh ra để chống (BlockNote đổi selector ở bản mới)
// lại chính là lúc hai file có thể lệch nhau — khi đó ngưỡng đọc từ file app
// không nạp là ngưỡng sai.
//
// Đọc động thay vì chép số đo tay để nâng cấp thư viện không âm thầm vô hiệu hoá
// test (cùng chính sách với comment trong schema.ts: bám SYMBOL/nguồn thật,
// không bám số dòng đã đo một lần rồi thôi).
const BLOCKNOTE_STYLE_PATH = path.join(
  DIR,
  '..',
  '..',
  'node_modules',
  '@blocknote',
  'react',
  'dist',
  'style.css',
)

// SÀN PHỦ (coverage floor) — không có danh sách này thì test vẫn xanh khi file
// override bị rút xuống còn 1 biến, tức việc map màu editor sang biến app không được bảo vệ gì cả.
//
// Chốt CẶP GHÉP (--bn-* ↔ biến app) chứ không chỉ chốt "biến nào tồn tại": với
// một feature thuần-mapping thì chính cặp ghép LÀ spec. Chỉ chốt "có mặt" thì
// hoán đổi `--bn-colors-editor-text: var(--bg)` với `-background: var(--text)`
// sẽ đảo ngược toàn bộ màu editor mà mọi assertion vẫn xanh.
// Cố ý chỉ liệt kê những biến quyết định tông màu chính, không chốt cả file —
// tránh biến test thành change-detector cho các biến chrome phụ.
const REQUIRED_PAIRINGS: Record<string, string> = {
  '--bn-colors-editor-text': '--text',
  '--bn-colors-editor-background': '--bg',
  '--bn-colors-menu-text': '--text',
  '--bn-colors-menu-background': '--bg',
  '--bn-colors-border': '--border',
  '--bn-colors-selected-background': '--accent',
}

// Đúng 5 biến app mà việc map màu editor phải dùng.
const REQUIRED_APP_VARS = ['--bg', '--text', '--border', '--accent', '--code-bg']

interface CssDeclaration {
  prop: string
  value: string
}

interface CssRule {
  selector: string
  declarations: CssDeclaration[]
  /** At-rule bọc ngoài rule, từ trong ra ngoài (vd `["@media print"]`). Rỗng = cấp gốc. */
  atRuleContext: string[]
}

// Đọc "mềm": file chưa tồn tại -> chuỗi rỗng -> assertion FAIL rõ ràng thay vì
// ném lỗi lúc load module (test error khó đọc hơn test fail).
function readCssOrEmpty(filePath: string): string {
  return existsSync(filePath) ? readFileSync(filePath, 'utf8') : ''
}

/** At-rule bọc ngoài một rule, từ trong ra ngoài. */
function atRuleContextOf(rule: Rule): string[] {
  const context: string[] = []
  for (let node = rule.parent; node && node.type !== 'root'; node = node.parent) {
    if (node.type === 'atrule') {
      const atRule = node as unknown as { name: string; params: string }
      context.push(`@${atRule.name} ${atRule.params}`.trim())
    }
  }
  return context
}

function collectRules(css: string): CssRule[] {
  const rules: CssRule[] = []
  postcss.parse(css).walkRules((rule) => {
    rules.push({
      selector: rule.selector,
      declarations: rule.nodes
        .filter((node): node is Declaration => node.type === 'decl')
        .map((decl) => ({ prop: decl.prop, value: decl.value })),
      atRuleContext: atRuleContextOf(rule),
    })
  })
  return rules
}

/**
 * Chỉ giữ rule ÁP DỤNG VÔ ĐIỀU KIỆN — tức không nằm trong at-rule nào.
 *
 * WHY: `postcss.walkRules` đi XUYÊN vào trong `@media`/`@supports`/`@layer` rồi
 * vứt ngữ cảnh, chỉ giữ lại `rule.selector`. Hệ quả là mọi assertion phía dưới
 * trả lời đúng câu "rule có THẮNG cascade không" nhưng không ai hỏi "rule có ÁP
 * DỤNG không". Đã tái hiện được 2 mutation LỌT LƯỚI hoàn toàn:
 *   - bọc 2 rule <select>/<option> trong `@media print`
 *   - bọc TOÀN BỘ blocknote-overrides.css trong `@media (max-width: 1px)`
 * Cả hai làm CSS override chết sạch trên màn hình (lỗi chữ trắng trên nền trắng
 * quay lại, map biến `--bn-*` cũng chết) mà 18/18 test vẫn xanh.
 *
 * Cố ý loại BỎ CẢ at-rule không-điều-kiện (`@layer`): nó không gate việc áp dụng
 * nhưng lại hạ ưu tiên cascade (rule không-layer thắng rule trong layer), nên
 * cũng không được ngầm coi là tương đương. Hướng loại trừ này an toàn một chiều:
 * bỏ sót chỉ có thể làm test ĐỎ (các assertion đều đòi "phải tìm được ít nhất
 * một rule"), không bao giờ tạo xanh giả.
 */
function unconditionalRules(rules: CssRule[]): CssRule[] {
  return rules.filter((rule) => rule.atRuleContext.length === 0)
}

/** [id, class/attr/pseudo-class, element] — bộ ba specificity của CSS. */
type Specificity = [number, number, number]

/** >0 nếu `a` thắng cascade so với `b` (so sánh từ trái sang phải). */
function compareSpecificity(a: Specificity, b: Specificity): number {
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return a[i] - b[i]
  }
  return 0
}

/**
 * Tách danh sách selector theo dấu phẩy Ở CẤP CAO NHẤT — phẩy nằm trong `()`
 * (`:not(.a, .b)`) hoặc trong `[]` (`[data-x='p,q']`) KHÔNG phải ranh giới nhánh.
 */
function splitSelectorList(selector: string): string[] {
  const parts: string[] = []
  let depth = 0
  let current = ''
  for (const char of selector) {
    if (char === '(' || char === '[') depth += 1
    else if (char === ')' || char === ']') depth -= 1
    else if (char === ',' && depth === 0) {
      parts.push(current.trim())
      current = ''
      continue
    }
    current += char
  }
  if (current.trim() !== '') parts.push(current.trim())
  return parts
}

/** Đọc từ dấu `(` tại `start`, trả nội dung bên trong + chỉ số ngay sau `)`. */
function readParens(source: string, start: number): { inner: string; next: number } {
  let depth = 0
  for (let i = start; i < source.length; i += 1) {
    if (source[i] === '(') depth += 1
    else if (source[i] === ')') {
      depth -= 1
      if (depth === 0) return { inner: source.slice(start + 1, i), next: i + 1 }
    }
  }
  return { inner: source.slice(start + 1), next: source.length }
}

// Pseudo-class lấy specificity của đối số thay vì tự cộng 1 (CSS Selectors L4 §17).
const SPECIFICITY_FROM_ARGUMENT = new Set(['is', 'not', 'has', 'matches', '-moz-any', '-webkit-any'])
// Pseudo-element viết bằng CÚ PHÁP CŨ một dấu hai chấm — đếm vào cột element.
const LEGACY_PSEUDO_ELEMENTS = new Set(['before', 'after', 'first-line', 'first-letter'])

/**
 * Specificity của MỘT complex selector (không chứa dấu phẩy cấp cao nhất — dùng
 * `splitSelectorList` trước nếu có).
 *
 * WHY cần: rule khớp đúng phần tử nhưng specificity thấp hơn BlockNote thì vẫn
 * thua cascade — lỗi màu còn nguyên mà assertion "có rule khớp" vẫn xanh.
 *
 * Quét theo token thay vì đếm bằng regex trên cả chuỗi: bản đếm-regex
 * tính `::pseudo-element` vào cột class (đúng ra là cột element) và cộng cả `:not`
 * lẫn mọi selector bên trong nó, nên vừa sai vừa che lỗi.
 */
function specificity(selector: string): Specificity {
  let id = 0
  let cls = 0
  let el = 0
  let i = 0

  while (i < selector.length) {
    const rest = selector.slice(i)
    let match: RegExpExecArray | null

    if ((match = /^#[\w-]+/.exec(rest))) {
      id += 1
      i += match[0].length
    } else if ((match = /^\.[\w-]+/.exec(rest))) {
      cls += 1
      i += match[0].length
    } else if (selector[i] === '[') {
      cls += 1
      // GIỚI HẠN ĐÃ BIẾT: tìm điểm đóng bằng `indexOf(']')` nên cắt SAI nếu giá
      // trị attribute chứa chính ký tự `]` trong chuỗi (vd `[data-x="a]b"]`) —
      // phần đuôi còn lại có thể bị đếm nhầm thành element selector. Chấp nhận
      // vì đã grep toàn bộ `@blocknote/{core,react}/dist/style.css`: 0 selector
      // nào có `]` bên trong value. Nếu upstream sinh ra một selector như vậy
      // thì phải đổi sang quét có nhận biết dấu nháy, không vá tạm.
      i = selector.indexOf(']', i) + 1 || selector.length
    } else if ((match = /^::[\w-]+/.exec(rest))) {
      el += 1
      i += match[0].length
    } else if ((match = /^:([\w-]+)/.exec(rest))) {
      const name = match[1].toLowerCase()
      i += match[0].length
      const hasArgument = selector[i] === '('
      const { inner, next } = hasArgument
        ? readParens(selector, i)
        : { inner: '', next: i }
      i = next

      if (LEGACY_PSEUDO_ELEMENTS.has(name)) el += 1
      else if (name === 'where') continue // `:where()` luôn đóng góp 0
      else if (hasArgument && SPECIFICITY_FROM_ARGUMENT.has(name)) {
        // Lấy nhánh đối số CAO NHẤT, cộng vào tổng (không cộng thêm 1 cho chính
        // pseudo-class này).
        const best = splitSelectorList(inner)
          .map(specificity)
          .reduce<Specificity>(
            (acc, cur) => (compareSpecificity(cur, acc) > 0 ? cur : acc),
            [0, 0, 0],
          )
        id += best[0]
        cls += best[1]
        el += best[2]
      } else cls += 1
    } else if ((match = /^[a-zA-Z][\w-]*/.exec(rest))) {
      el += 1
      i += match[0].length
    } else {
      // Combinator, khoảng trắng, `*` (universal — đóng góp 0).
      i += 1
    }
  }

  return [id, cls, el]
}

/**
 * `element.matches(selector)` nhưng nuốt selector mà jsdom KHÔNG parse được.
 *
 * WHY: CSS của @blocknote/core có 7 nhánh dùng `:has()` mà nwsapi (engine selector
 * của jsdom) ném lỗi. Chúng đều thuộc toggle/file-block/suggestion — không liên
 * quan tới màu <select>/<option> — nên coi là "không khớp" là an toàn. Việc bỏ sót
 * KHÔNG thể làm test xanh giả: ngưỡng BlockNote bắt buộc phải tìm được ít nhất một
 * rule (assertion trong `blocknoteThreshold`), nếu `:has()` nuốt mất rule cuối cùng
 * thì test ĐỎ chứ không im lặng.
 */
function safeMatches(element: Element, selector: string): boolean {
  try {
    return element.matches(selector)
  } catch {
    return false
  }
}

/**
 * Specificity mà `selectorList` THỰC SỰ áp lên `element`: chỉ xét các nhánh mà
 * phần tử khớp, lấy nhánh cao nhất (đúng ngữ nghĩa cascade). `null` nếu rule
 * không áp lên phần tử.
 */
function matchedSpecificity(element: Element, selectorList: string): Specificity | null {
  const matched = splitSelectorList(selectorList).filter((branch) => safeMatches(element, branch))
  if (matched.length === 0) return null
  return matched
    .map(specificity)
    .reduce<Specificity>((acc, cur) => (compareSpecificity(cur, acc) > 0 ? cur : acc), [0, 0, 0])
}

function bnVarProps(rule: CssRule): string[] {
  return rule.declarations.map((decl) => decl.prop).filter((prop) => prop.startsWith('--bn-'))
}

/** Cặp ghép `--bn-* → biến app` thực tế khai trong một tập rule. */
function bnVarPairings(rules: CssRule[]): Map<string, string[]> {
  const pairings = new Map<string, string[]>()
  for (const rule of rules) {
    for (const decl of rule.declarations) {
      if (!decl.prop.startsWith('--bn-')) continue
      pairings.set(decl.prop, collectVarReferences(decl.value))
    }
  }
  return pairings
}

/** Mọi khai báo trong file override, kèm selector chứa nó. */
function collectDeclarations(css: string): Array<CssDeclaration & { selector: string }> {
  const declarations: Array<CssDeclaration & { selector: string }> = []
  postcss.parse(css).walkDecls((decl) => {
    declarations.push({
      selector: (decl.parent as Rule).selector,
      prop: decl.prop,
      value: decl.value,
    })
  })
  return declarations
}

/** Tên mọi custom property được THAM CHIẾU qua var() trong một giá trị CSS. */
function collectVarReferences(value: string): string[] {
  return [...value.matchAll(/var\(\s*(--[\w-]+)/g)].map((match) => match[1])
}

/**
 * Biến app ĐỔI THEO THEME — tức được khai lại bên trong
 * `@media (prefers-color-scheme: dark)` của index.css.
 *
 * WHY quan trọng: index.css còn có nhóm biến CỐ Ý cố định (`--bg-sidebar`,
 * `--text-sidebar`…, xem comment "chrome sidebar cố định" trong index.css). Map
 * một biến `--bn-*` sang nhóm đó thì UI BlockNote sẽ KHÔNG đổi theo light/dark —
 * đúng thứ cần ngăn — nhưng mọi assertion "có dùng var()" đều vẫn xanh.
 */
function collectThemeResponsiveAppVars(css: string): Set<string> {
  const props = new Set<string>()
  postcss.parse(css).walkAtRules('media', (atRule) => {
    if (!atRule.params.includes('prefers-color-scheme: dark')) return
    atRule.walkDecls((decl) => {
      if (decl.prop.startsWith('--')) props.add(decl.prop)
    })
  })
  return props
}

/**
 * Biến app khai ở khối `:root` cấp gốc của index.css — dùng cho nhóm map
 * KHÔNG phải màu (font stack), thứ cố ý bất biến theo theme nên không thể đòi
 * nó xuất hiện trong khối dark. Vẫn chặn được hai lỗi thật: hardcode giá trị
 * thay vì var(), và trỏ sang tên biến không tồn tại (var() rơi về rỗng).
 */
function collectRootAppVars(css: string): Set<string> {
  const props = new Set<string>()
  postcss.parse(css).walkRules((rule) => {
    if (rule.selector !== ':root' || rule.parent?.type !== 'root') return
    rule.walkDecls((decl) => {
      if (decl.prop.startsWith('--')) props.add(decl.prop)
    })
  })
  return props
}

/**
 * Khai báo về TYPOGRAPHY, không phải màu. Tách riêng vì ràng buộc "phải đổi
 * theo theme" chỉ đúng với màu: font stack của app là một, dùng chung cho cả
 * light lẫn dark.
 */
function isTypographyProp(prop: string): boolean {
  return prop.endsWith('font-family') || prop.endsWith('font-family-monospace')
}

function installMatchMediaMock(prefersDark: boolean) {
  // stubGlobal (không phải gán thẳng `window.matchMedia = ...`) để
  // vi.unstubAllGlobals() ở afterEach thật sự khôi phục được giá trị gốc.
  vi.stubGlobal(
    'matchMedia',
    vi.fn().mockReturnValue({
      matches: prefersDark,
      media: '(prefers-color-scheme: dark)',
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    } as unknown as MediaQueryList),
  )
}

/** Bản thân phần tử + toàn bộ tổ tiên — nơi biến CSS phải được khai để kế thừa xuống. */
function selfAndAncestors(element: Element): Element[] {
  const chain: Element[] = []
  for (let current: Element | null = element; current; current = current.parentElement) {
    chain.push(current)
  }
  return chain
}

async function renderEditor(prefersDark: boolean, page: Page) {
  installMatchMediaMock(prefersDark)
  const { default: Editor } = await import('../components/Editor')
  const fragment = new Y.Doc().getXmlFragment('document-store')
  blocksIntoFragment(page.blocks, fragment)
  return render(<Editor fragment={fragment} provider={null} userName="Tab test" userColor="#ff0000" />, {
    wrapper: ThemeProvider,
  })
}

/** Trang có heading + quote ĐÃ được tô màu chữ — hai loại block duy nhất mà
 *  BlockNote render ra phần tử con có rule `color` của riêng nó. */
function makeColoredBlocksPage(): Page {
  const page = createPage('Trang tô màu')
  page.blocks = [
    {
      id: 'heading-do',
      type: 'heading',
      props: { level: 2, textColor: 'red' },
      content: [{ type: 'text', text: 'Tiêu đề đỏ', styles: {} }],
      children: [],
    },
    {
      id: 'quote-xanh',
      type: 'quote',
      props: { textColor: 'blue' },
      content: [{ type: 'text', text: 'Trích dẫn xanh', styles: {} }],
      children: [],
    },
  ] as unknown as Page['blocks']
  return page
}

function makeCodeBlockPage(): Page {
  const page = createPage('Trang code')
  page.blocks = [
    {
      id: 'code-block-1',
      type: 'codeBlock',
      props: { language: 'javascript' },
      content: [{ type: 'text', text: 'const a = 1', styles: {} }],
      children: [],
    } as unknown as Page['blocks'][number],
  ]
  return page
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

/**
 * `specificity()` là HẠ TẦNG chịu tải của toàn bộ mạng lưới an toàn bên dưới:
 * mọi assertion "override phải THẮNG cascade của BlockNote" đều quy về nó. Sai ở
 * đây là false-green im lặng — CSS vỡ thật mà test vẫn xanh — nên nó cần ca test
 * riêng, chạy nhanh, không mount editor.
 */
describe('specificity()/matchedSpecificity() — hạ tầng so cascade', () => {
  /** DOM tối thiểu mô phỏng cây code block của BlockNote (không cần mount editor). */
  function makeCodeBlockDom(): { select: HTMLSelectElement; option: HTMLOptionElement } {
    const root = document.createElement('div')
    root.className = 'bn-root'
    root.innerHTML =
      '<div class="bn-block-content" data-content-type="codeBlock">' +
      '<div><select><option value="javascript">JavaScript</option></select></div>' +
      '</div>'
    return {
      select: root.querySelector('select')!,
      option: root.querySelector('option')!,
    }
  }

  const OVERRIDE_SELECT = ".bn-root .bn-block-content[data-content-type='codeBlock'] > div > select"
  const OVERRIDE_OPTION = `${OVERRIDE_SELECT} > option`
  const BN_SELECT = '.bn-block-content[data-content-type=codeBlock]>div>select'
  const BN_OPTION = `${BN_SELECT}>option`

  it.each([
    // 4 selector đang dùng thật (2 của app override, 2 của BlockNote dist/style.css).
    [OVERRIDE_SELECT, [0, 3, 2]],
    [OVERRIDE_OPTION, [0, 3, 3]],
    [BN_SELECT, [0, 2, 2]],
    [BN_OPTION, [0, 2, 3]],
    // Pseudo-element đếm vào CỘT ELEMENT, không phải cột class.
    ['select::-webkit-scrollbar', [0, 0, 2]],
    // Pseudo-element cú pháp cũ (một dấu hai chấm) cũng là element.
    ['div:before', [0, 0, 2]],
    // `:not()` KHÔNG tự cộng 1 vào cột class; nó lấy specificity của complex
    // selector cụ thể nhất trong danh sách đối số (CSS Selectors Level 4 §17).
    // `.b .c` = (0,2,0) nên tổng = .a(0,1,0) + (0,2,0) + select(0,0,1).
    ['.a:not(.b .c) select', [0, 3, 1]],
    // `:where()` luôn đóng góp 0 — mặt đối lập của `:not()`, giữ để nếu ai đó
    // "sửa" bằng cách bỏ qua mọi pseudo-class có đối số thì ca này đỏ.
    ['.a:where(#x, .y) select', [0, 1, 1]],
    // Pseudo-class thường vẫn cộng 1 vào cột class.
    ['a:hover', [0, 1, 1]],
    // `*` không đóng góp gì.
    ['* > select', [0, 0, 1]],
  ] as Array<[string, Specificity]>)('specificity(%s) = %j', (selector, expected) => {
    expect(specificity(selector)).toEqual(expected)
  })

  it('tách danh sách selector theo dấu phẩy ở CẤP CAO NHẤT (bỏ qua phẩy trong ()/[])', () => {
    expect(splitSelectorList('a, b')).toEqual(['a', 'b'])
    expect(splitSelectorList('.a:not(.b, .c) select, .d')).toEqual(['.a:not(.b, .c) select', '.d'])
    expect(splitSelectorList("[data-x='p,q'] select")).toEqual(["[data-x='p,q'] select"])
  })

  it('comma-list: specificity tính THEO NHÁNH KHỚP phần tử, KHÔNG cộng dồn cả list', () => {
    // ĐÂY LÀ CA HỒI QUY của lỗi false-green đã tái hiện được: gộp 2 rule cùng
    // `color: var(--text)` thành một comma-list rồi bỏ `.bn-root` khỏi nhánh
    // <select> là refactor CSS hoàn toàn tự nhiên, nhưng làm nhánh đó tụt xuống
    // (0,2,2) — THUA `color:#fff` của BlockNote, lỗi chữ trắng trên nền trắng
    // quay lại THẬT. Cộng dồn cả hai nhánh ra (0,4,5) nên vẫn xanh.
    const { select, option } = makeCodeBlockDom()
    const commaList = `${BN_SELECT}, ${OVERRIDE_OPTION}`

    // <select> chỉ khớp nhánh ĐẦU -> phải nhận đúng (0,2,2), không phải tổng.
    expect(matchedSpecificity(select, commaList)).toEqual([0, 2, 2])
    // <option> chỉ khớp nhánh SAU.
    expect(matchedSpecificity(option, commaList)).toEqual([0, 3, 3])
  })

  it('nhiều nhánh cùng khớp thì lấy nhánh CAO NHẤT (đúng ngữ nghĩa cascade)', () => {
    const { select } = makeCodeBlockDom()
    expect(matchedSpecificity(select, `select, ${OVERRIDE_SELECT}`)).toEqual([0, 3, 2])
  })

  it('không nhánh nào khớp thì trả null (rule không áp lên phần tử)', () => {
    const { select } = makeCodeBlockDom()
    expect(matchedSpecificity(select, '.khong-ton-tai, table')).toBeNull()
  })

  describe('cổng at-rule — "rule có ÁP DỤNG không", tách khỏi "có THẮNG cascade không"', () => {
    it('ghi lại at-rule bọc ngoài, lồng nhiều tầng thì ghi từ trong ra ngoài', () => {
      const rules = collectRules(
        'a{color:red}' +
          '@media print{b{color:red}}' +
          '@supports (display:grid){@media screen{c{color:red}}}' +
          '@layer base{d{color:red}}',
      )
      expect(rules.map((rule) => [rule.selector, rule.atRuleContext])).toEqual([
        ['a', []],
        ['b', ['@media print']],
        ['c', ['@media screen', '@supports (display:grid)']],
        ['d', ['@layer base']],
      ])
    })

    it('unconditionalRules giữ ĐÚNG rule cấp gốc, loại mọi rule bị at-rule bọc', () => {
      // Đây là ca hồi quy trực tiếp của 2 mutation từng lọt lưới: bọc rule trong
      // `@media print` hoặc `@media (max-width:1px)` làm CSS chết trên màn hình,
      // nhưng `walkRules` vẫn trả về chúng kèm nguyên `selector` nên mọi assertion
      // "có rule khớp + thắng specificity" vẫn xanh.
      const rules = collectRules(
        '.keep{color:red}' +
          '@media print{.print-only{color:red}}' +
          '@media (max-width:1px){.never{color:red}}',
      )
      expect(rules).toHaveLength(3)
      expect(unconditionalRules(rules).map((rule) => rule.selector)).toEqual(['.keep'])
    })

    it('bọc TOÀN BỘ file override trong @media thì không còn rule nào áp dụng', () => {
      const overridesCss = readCssOrEmpty(OVERRIDES_CSS_PATH)
      const wrapped = `@media (max-width: 1px){${overridesCss}}`

      expect(
        unconditionalRules(collectRules(overridesCss)).length,
        'file thật phải có rule cấp gốc',
      ).toBeGreaterThan(0)
      expect(
        unconditionalRules(collectRules(wrapped)),
        'bọc cả file trong @media -> 0 rule áp dụng vô điều kiện',
      ).toHaveLength(0)
    })
  })
})

describe('blocknote-overrides.css', () => {
  it('mọi giá trị đều map sang biến app CÓ ĐỔI THEO THEME trong index.css', () => {
    const indexCss = readCssOrEmpty(INDEX_CSS_PATH)
    const themeResponsiveVars = collectThemeResponsiveAppVars(indexCss)
    const rootAppVars = collectRootAppVars(indexCss)
    const declarations = collectDeclarations(readCssOrEmpty(OVERRIDES_CSS_PATH))

    expect(
      themeResponsiveVars.size,
      'index.css phải có khối @media (prefers-color-scheme: dark) khai biến app',
    ).toBeGreaterThan(0)
    expect(declarations.length, 'override phải có khai báo').toBeGreaterThan(0)

    for (const { prop, value, selector } of declarations) {
      const references = collectVarReferences(value)
      expect(
        references.length,
        `${selector} { ${prop}: ${value} } phải dùng var(--<biến app>), không hardcode màu`,
      ).toBeGreaterThan(0)
      for (const reference of references) {
        if (isTypographyProp(prop)) {
          expect(
            [...rootAppVars],
            `${prop} map sang ${reference} — font stack phải trỏ biến app có thật ở :root index.css (--sans/--mono), sai tên là var() rơi về rỗng và font hệ thống quay lại im lặng`,
          ).toContain(reference)
          continue
        }
        expect(
          [...themeResponsiveVars],
          `${prop} map sang ${reference} — biến này phải được khai lại trong @media (prefers-color-scheme: dark) của index.css, nếu không UI BlockNote sẽ kẹt một tông màu`,
        ).toContain(reference)
      }
    }

    const referencedVars = new Set(declarations.flatMap((decl) => collectVarReferences(decl.value)))
    for (const appVar of REQUIRED_APP_VARS) {
      expect([...referencedVars], `biến giao diện của app ${appVar} phải được map qua BlockNote`).toContain(appVar)
    }
  })

  it('selector nhánh sáng/tối khớp DOM BlockNote thật, và nhánh tối phủ đủ biến của nhánh sáng', async () => {
    const bnVarRules = unconditionalRules(collectRules(readCssOrEmpty(OVERRIDES_CSS_PATH))).filter(
      (rule) => bnVarProps(rule).length > 0,
    )
    expect(
      bnVarRules.length,
      'override phải có rule khai biến --bn-* ÁP DỤNG VÔ ĐIỀU KIỆN (không bị @media/@supports/@layer bọc)',
    ).toBeGreaterThan(0)

    async function rulesApplyingTo(prefersDark: boolean): Promise<CssRule[]> {
      const { container, unmount } = await renderEditor(prefersDark, createPage('Trang test'))
      const editorElement = await waitFor(() => {
        const found = container.querySelector('.bn-editor')
        expect(found, 'BlockNote phải render phần tử .bn-editor').toBeTruthy()
        return found as Element
      })
      const chain = selfAndAncestors(editorElement)
      const applying = bnVarRules.filter((rule) => chain.some((el) => el.matches(rule.selector)))
      unmount()
      return applying
    }

    const lightRules = await rulesApplyingTo(false)
    const darkRules = await rulesApplyingTo(true)

    expect(lightRules.length, 'phải có rule khai --bn-* khớp editor ở chế độ SÁNG').toBeGreaterThan(
      0,
    )
    expect(darkRules.length, 'phải có rule khai --bn-* khớp editor ở chế độ TỐI').toBeGreaterThan(0)

    // Nhánh tối riêng: BlockNote tự khai lại toàn bộ --bn-colors-* trong khối
    // dark của nó với specificity cao hơn khối sáng, nên override chỉ dùng một
    // khối chung sẽ bị BlockNote thắng ở dark mode. Bắt buộc phải có ít nhất một
    // rule chỉ khớp khi dark.
    const darkOnlyRules = darkRules.filter(
      (rule) => !lightRules.some((lightRule) => lightRule.selector === rule.selector),
    )
    expect(
      darkOnlyRules.map((rule) => rule.selector),
      'phải có rule chỉ áp dụng ở dark mode (selector dark phải khớp DOM thật)',
    ).not.toHaveLength(0)

    const lightProps = new Set(lightRules.flatMap(bnVarProps))
    // So với darkOnlyRules chứ KHÔNG phải toàn bộ darkRules: rule nhánh sáng
    // (`.bn-root`) cũng khớp ở dark mode nên so với darkRules là assertion rỗng.
    const darkOnlyProps = new Set(darkOnlyRules.flatMap(bnVarProps))

    const lightPairings = bnVarPairings(lightRules)
    const darkOnlyPairings = bnVarPairings(darkOnlyRules)

    for (const [bnVar, appVar] of Object.entries(REQUIRED_PAIRINGS)) {
      expect([...lightProps], `${bnVar} phải được map ở nhánh sáng`).toContain(bnVar)
      expect([...darkOnlyProps], `${bnVar} phải được map ở nhánh tối`).toContain(bnVar)
      expect(
        lightPairings.get(bnVar),
        `${bnVar} ở nhánh sáng phải map sang ${appVar} (map sang biến app khác sẽ lệch tông hoặc đảo ngược màu mà mọi assertion "có dùng var()" vẫn xanh)`,
      ).toContain(appVar)
      expect(
        darkOnlyPairings.get(bnVar),
        `${bnVar} ở nhánh tối phải map sang ${appVar}`,
      ).toContain(appVar)
    }

    for (const prop of lightProps) {
      expect(
        [...darkOnlyProps],
        `${prop} khai ở nhánh sáng nhưng thiếu ở nhánh dark → BlockNote sẽ thắng ở dark mode`,
      ).toContain(prop)
    }
  })

  it('code block: cả nền lẫn màu chữ đều được override bằng rule khớp CHÍNH phần tử code block', async () => {
    // BlockNote hardcode `color:#fff; background-color:#161616` cho code block.
    // Đổi nền sang var(--code-bg) (RẤT SÁNG ở light mode) mà quên đổi `color`
    // thì thành chữ trắng trên nền trắng — nên phải chốt CẢ HAI.
    //
    // Khớp CHÍNH code block (không phải tổ tiên): nếu chỉ hỏi "có rule nào trên
    // chain khớp không" thì một rule bất kỳ trên `.bn-root` dùng --code-bg cũng
    // làm test xanh giả.
    const rules = unconditionalRules(collectRules(readCssOrEmpty(OVERRIDES_CSS_PATH)))
    const backgroundRules = rules.filter((rule) =>
      rule.declarations.some(
        (decl) => decl.prop === 'background-color' && decl.value.includes('var(--code-bg)'),
      ),
    )
    const colorRules = rules.filter((rule) =>
      rule.declarations.some(
        (decl) => decl.prop === 'color' && decl.value.includes('var(--text)'),
      ),
    )

    const { container } = await renderEditor(false, makeCodeBlockPage())
    const codeBlock = await waitFor(() => {
      const found = container.querySelector('[data-content-type="codeBlock"]')
      expect(found, 'BlockNote phải render code block').toBeTruthy()
      return found as Element
    })

    expect(
      backgroundRules.filter((rule) => codeBlock.matches(rule.selector)).map((r) => r.selector),
      'phải có rule background-color: var(--code-bg) khớp CHÍNH phần tử code block',
    ).not.toHaveLength(0)
    expect(
      colorRules.filter((rule) => codeBlock.matches(rule.selector)).map((r) => r.selector),
      'phải có rule `color` khớp CHÍNH code block — nếu không, chữ #fff của BlockNote sẽ vô hình trên nền --code-bg sáng',
    ).not.toHaveLength(0)
  })

  it('<select> gốc của BlockNote KHÔNG còn trong DOM — nên override màu cho nó đã được gỡ', async () => {
    // ĐÂY LÀ CA CANH GIỮ MỘT KHOẢNG TRỐNG CÓ CHỦ ĐÍCH trong file CSS.
    //
    // Lịch sử: BlockNote hardcode `color:#fff` cho <select> ngôn ngữ và
    // `color:#000` cho <option> (dist/style.css). Trên nền --code-bg rất sáng ở
    // light mode đó là chữ trắng trên nền trắng, nên `blocknote-overrides.css`
    // từng có hai rule chuyên để thắng cascade đó.
    //
    // `codeBlockSpec.ts` GỠ HẲN <select> khỏi nodeView và thay bằng thanh
    // công cụ riêng, nên hai rule kia không còn phần tử nào để khớp và đã được
    // xoá. Rủi ro thật là ai đó bỏ lớp bọc spec: <select> gốc quay lại CÙNG lỗi
    // chữ trắng trên nền trắng, mà lúc đó không còn override nào đỡ.
    //
    // Test này bắt đúng nhánh đó — và nó chỉ có nghĩa khi kiểm tra CẢ HAI vế:
    // <select> đã biến mất VÀ có thứ khác thế chỗ. Chỉ assert vế đầu thì một bản
    // build làm hỏng hẳn code block cũng xanh.
    const { container } = await renderEditor(false, makeCodeBlockPage())
    const codeBlock = await waitFor(() => {
      const found = container.querySelector('[data-content-type="codeBlock"]')
      expect(found, 'BlockNote phải render code block').toBeTruthy()
      return found as Element
    })

    expect(
      codeBlock.querySelector('select'),
      '<select> gốc quay lại DOM — hoặc gỡ lớp bọc trong codeBlockSpec.ts, hoặc phải khôi phục 2 rule override màu đã xoá khỏi blocknote-overrides.css',
    ).toBeNull()
    expect(
      codeBlock.querySelector('.code-block-toolbar'),
      'không thấy thanh công cụ thay thế — code block đang không có cách nào đổi ngôn ngữ',
    ).not.toBeNull()

    // Và vì <select> không còn: file override KHÔNG được mang lại rule cho nó.
    // (Rule chết không gây lỗi hiển thị, nhưng nó nói dối người đọc sau rằng DOM
    // vẫn có <select> — đúng kiểu hiểu nhầm dẫn tới "sửa" nhầm chỗ.)
    const rules = unconditionalRules(collectRules(readCssOrEmpty(OVERRIDES_CSS_PATH)))
    // Bắt `select` ở vị trí TÊN THẺ (đầu selector hoặc sau tổ hợp tử), không bắt
    // chuỗi con — `.ProseMirror-selectednode` cũng chứa "select".
    const targetsSelectElement = /(^|[\s>+~])select\b/
    expect(
      rules.filter((rule) => targetsSelectElement.test(rule.selector)).map((rule) => rule.selector),
      'blocknote-overrides.css còn rule nhắm <select> — không phần tử nào khớp nữa',
    ).toHaveLength(0)
  })

  it('màu người dùng tô cho block THẮNG mọi rule `color` đặt trên phần tử con', async () => {
    // BlockNote đặt màu người dùng chọn lên block CHA (`[data-text-color]` trên
    // `.bn-block-content`) và để nó ăn xuống bằng THỪA KẾ. Thừa kế thua bất kỳ
    // rule nào đặt `color` thẳng lên con — bất kể specificity của rule cha. Với
    // heading (BlockNote render <h1>/<h2>/<h3> thật) rule `h1,h2,h3` của app
    // trúng đúng con đó; với quote thì CSS của chính BlockNote trúng
    // <blockquote>. Cả hai ca đều từng làm "đổi màu block" không có tác dụng.
    //
    // Test đo ĐÚNG thứ quyết định kết quả: trong TẤT CẢ rule `color` khớp phần
    // tử con (gộp CSS app + CSS BlockNote), rule thắng cascade phải là rule trả
    // lại thừa kế. Không đếm "có rule khớp không" — một rule khớp mà thua
    // specificity thì màu vẫn vỡ trong khi assertion vẫn xanh.
    const appRules = [
      ...unconditionalRules(collectRules(readCssOrEmpty(INDEX_CSS_PATH))),
      ...unconditionalRules(collectRules(readCssOrEmpty(OVERRIDES_CSS_PATH))),
    ]
    const blocknoteRules = unconditionalRules(collectRules(readCssOrEmpty(BLOCKNOTE_STYLE_PATH)))
    expect(blocknoteRules, `không đọc được CSS của BlockNote tại ${BLOCKNOTE_STYLE_PATH}`).not.toHaveLength(0)

    const { container } = await renderEditor(false, makeColoredBlocksPage())
    const blocks = await waitFor(() => {
      const found = container.querySelectorAll('.bn-block-content[data-text-color]')
      expect(found.length, 'BlockNote phải render 2 block có data-text-color').toBe(2)
      return [...found]
    })

    for (const block of blocks) {
      const loai = block.getAttribute('data-content-type')
      const con = block.firstElementChild
      expect(con, `block ${loai} phải có phần tử con mang nội dung`).not.toBeNull()

      // Mọi rule `color` khớp CHÍNH phần tử con, kèm specificity thực tế.
      const canhTranh = [...appRules, ...blocknoteRules]
        .filter((rule) => rule.declarations.some((d) => d.prop === 'color'))
        .map((rule) => ({
          selector: rule.selector,
          value: rule.declarations.filter((d) => d.prop === 'color').at(-1)!.value,
          spec: matchedSpecificity(con!, rule.selector),
        }))
        .filter((e): e is { selector: string; value: string; spec: Specificity } => e.spec !== null)

      expect(
        canhTranh.length,
        `không rule \`color\` nào khớp <${con!.tagName.toLowerCase()}> của block ${loai} — tiền đề đã đổi, xem lại`,
      ).toBeGreaterThan(0)

      const thang = canhTranh.reduce((a, b) => (compareSpecificity(b.spec, a.spec) >= 0 ? b : a))
      expect(
        thang.value.trim(),
        `rule thắng cascade cho <${con!.tagName.toLowerCase()}> của block ${loai} là \`${thang.selector} { color: ${thang.value} }\` — phải là \`inherit\`, nếu không màu người dùng tô cho block sẽ bị nuốt`,
      ).toBe('inherit')
    }
  })
})
