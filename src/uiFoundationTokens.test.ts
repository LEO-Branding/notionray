// WHY: themeTokens.test.ts chỉ khóa đồng bộ token ĐỔI THEO THEME giữa 3 khối
// (:root, [data-theme='dark'], @media dark). Các token BẤT BIẾN theo theme
// (motion, easing, radius, tracking...) chỉ khai một lần ở khối :root gốc và
// không được test nào khóa tên — đổi/xoá nhầm tên token là var() rơi về rỗng
// im lặng ở mọi nơi tiêu thụ (Lớp 2-4). Test này khóa tên các token đó.
//
// Đồng thời khóa việc nạp face italic/bold cho Inter + JetBrains Mono ở cả
// hai entry (app + public): thiếu import này thì font-synthesis: none chặn
// nghiêng/đậm giả, còn @fontsource-variable/inter index.css mặc định chỉ có
// face normal nên trình duyệt không rơi về hệ thống — chữ nghiêng biến mất
// lặng lẽ toàn app. Regression đã xảy ra thật, test này
// chống nó quay lại.
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import postcss, { type Declaration, type Rule } from 'postcss'
import { describe, expect, it } from 'vitest'

const dir = path.dirname(fileURLToPath(import.meta.url))
const css = readFileSync(path.join(dir, 'index.css'), 'utf8')
const root = postcss.parse(css)

function findRootRule(): Rule | undefined {
  let found: Rule | undefined
  root.walkRules((r) => {
    if (r.selector === ':root' && r.parent?.type === 'root' && !found) found = r
  })
  return found
}

const rootDecls = new Map<string, string>()
findRootRule()?.walkDecls((d: Declaration) => {
  if (d.prop.startsWith('--')) rootDecls.set(d.prop, d.value)
})

describe('token bất biến theo theme — khối :root gốc phải khai đủ tên', () => {
  const expectedTokens = [
    '--motion-fast',
    '--motion-base',
    '--motion-slow',
    '--ease-out',
    '--ease-in',
    '--radius-1',
    '--radius-2',
    '--radius-3',
    '--text-page-title-tracking',
    // Alias + overlay: cũng là token bất biến, khai một lần ở :root và đang
    // được tiêu thụ ở ≥8 chỗ (App.css, codeBlock.css) — xoá/đổi tên là bóng
    // và màn phủ biến mất im lặng.
    '--shadow-raised',
    '--shadow-overlay',
    '--shadow-raised-on-dark',
    '--shadow-overlay-on-dark',
    '--overlay-bg',
    // Skeleton: xám bán trong suốt đọc được trên CẢ hai theme (cùng lý lẽ với
    // --scrollbar-thumb), nên là token bất biến chứ không nhân thành 4 khối.
    '--skeleton-bg',
    '--skeleton-shine',
  ]

  it.each(expectedTokens)('khai báo token %s', (token) => {
    expect(rootDecls.has(token), token).toBe(true)
  })
})

// Hai token này LÀ mục tiêu của cả đợt self-host font: đổi --sans về system-ui
// thì mọi test còn lại vẫn xanh trong khi PR mất sạch ý nghĩa (chữ quay về font
// hệ thống, không ai biết). Khóa GIÁ TRỊ, không chỉ khóa tên.
describe('font stack — --sans/--mono phải trỏ đúng font self-host', () => {
  it.each([
    ['--sans', 'Inter Variable'],
    ['--mono', 'JetBrains Mono'],
  ])('%s chứa %s', (token, family) => {
    expect(rootDecls.get(token) ?? '', token).toContain(family)
  })
})

describe('font italic/bold — cả hai entry phải nạp face riêng', () => {
  const entries = [
    path.join(dir, 'main.tsx'),
    path.join(dir, 'public', 'main-public.tsx'),
  ]

  const requiredImports = [
    '@fontsource-variable/inter/wght-italic.css',
    '@fontsource/jetbrains-mono/400-italic.css',
    '@fontsource/jetbrains-mono/700.css',
  ]

  // KHÔNG dùng `content.includes(specifier)`: chuỗi vẫn còn nguyên khi dòng
  // import bị comment ra (`// import '...'`) — đúng regression mà test này sinh
  // ra để chống lại thì lọt lưới. Neo `^import` theo từng dòng, và chốt cả đuôi
  // `.css` để `/700.css` không bị `/700-italic.css` khớp nhầm nếu ai đó THAY
  // (chứ không THÊM) face.
  function hasImport(content: string, specifier: string): boolean {
    const escaped = specifier.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    return new RegExp(`^\\s*import\\s+['"]${escaped}['"]`, 'm').test(content)
  }

  for (const entry of entries) {
    const content = readFileSync(entry, 'utf8')
    const relative = path.relative(dir, entry)

    it.each(requiredImports)(`${relative} import %s`, (importPath) => {
      expect(hasImport(content, importPath), importPath).toBe(true)
    })
  }
})

// --ring-elevated ĐỔI theo theme (light là no-op, dark là vạch sáng mép trên).
// themeTokens.test.ts chỉ so 3 khối và BỎ QUA :root[data-theme='light'] — khai
// thiếu đúng khối đó thì người bật theme sáng thủ công nhận var() rỗng, box-shadow
// hỏng cú pháp và mất luôn cả lớp bóng đứng sau. Khoá đủ 4.
describe('--ring-elevated — phải khai ở cả 4 khối theme', () => {
  const selectors = [
    ':root',
    ":root[data-theme='dark']",
    ":root[data-theme='light']",
  ]

  function declsOf(selector: string, insideMedia: boolean): Map<string, string> {
    const found = new Map<string, string>()
    root.walkRules((r) => {
      const inMedia = r.parent?.type === 'atrule'
      if (r.selector !== selector || inMedia !== insideMedia) return
      if (found.size > 0) return
      r.walkDecls((d) => {
        if (d.prop.startsWith('--')) found.set(d.prop, d.value)
      })
    })
    return found
  }

  it.each(selectors)('%s khai --ring-elevated', (selector) => {
    expect(declsOf(selector, false).has('--ring-elevated'), selector).toBe(true)
  })

  it('@media (prefers-color-scheme: dark) > :root khai --ring-elevated', () => {
    expect(declsOf(':root', true).has('--ring-elevated')).toBe(true)
  })

  it('khối light là no-op hợp lệ, khối dark là inset sáng', () => {
    expect(declsOf(':root', false).get('--ring-elevated')).toContain('transparent')
    expect(declsOf(":root[data-theme='dark']", false).get('--ring-elevated')).toContain('inset')
  })
})

// CLS lúc swap font: không preload được (Vite băm tên asset) nên chữ vẽ bằng
// fallback trước. Face 'Inter Fallback' ép metric của Arial khớp Inter để lần
// swap không đẩy layout. Bốn descriptor phải ĐỦ — thiếu một cái là bù sai một
// chiều và shift vẫn còn, nhưng không test nào kêu. Khoá cả bốn.
// WHY dùng postcss AST thay vì regex chuỗi: regex chạy trên CSS thô, không
// hiểu comment. Nếu ai bọc @font-face trong /* ... */ để vô hiệu hoá, regex
// VẪN khớp → test xanh giả. postcss tự bỏ comment khi parse, nên chỉ khớp
// rule @font-face thực sự có hiệu lực.
describe('fallback font metric-override — chống CLS lúc swap', () => {
  // Duyệt @font-face từ postcss AST, lọc lấy face có font-family = 'Inter Fallback'
  let fontFace: postcss.AtRule | undefined
  root.walkAtRules('font-face', (rule) => {
    rule.walkDecls('font-family', (d) => {
      if (d.value === "'Inter Fallback'" && !fontFace) {
        fontFace = rule
      }
    })
  })

  const faceDecls = new Map<string, string>()
  fontFace?.walkDecls((d) => {
    faceDecls.set(d.prop, d.value)
  })

  it('có khai @font-face cho Inter Fallback', () => {
    expect(fontFace).toBeDefined()
  })

  it.each([
    ['src', "local('Arial')"],
    ['ascent-override', '90.20%'],
    ['descent-override', '22.48%'],
    ['line-gap-override', '0.00%'],
    ['size-adjust', '107.40%'],
  ])('khai %s đúng giá trị', (_label, expectedValue) => {
    expect(faceDecls.get(_label), `descriptor ${_label}`).toBe(expectedValue)
  })

  // Thứ tự quan trọng: fallback phải đứng SAU font thật, nếu không trình duyệt
  // dùng luôn Arial-đã-ép-metric và font self-host thành vô nghĩa.
  it('--sans xếp Inter Fallback ngay sau Inter Variable', () => {
    const sans = rootDecls.get('--sans') ?? ''
    expect(sans.indexOf('Inter Variable')).toBeGreaterThanOrEqual(0)
    expect(sans.indexOf('Inter Fallback')).toBeGreaterThan(sans.indexOf('Inter Variable'))
  })
})

// `.chia-se-chip-go:hover` không được trỏ tới token không tồn tại
// (ví dụ `--status-danger`): `var()` rơi về fallback/rỗng im lặng nên hover không đổi màu.
// Khoá: mọi `var(--status-*)` mà CSS trong `src/` tiêu thụ phải được khai ở
// khối `:root` gốc của index.css (nhóm status là nhóm hay bị đoán tên nhất:
// err/danger/error, warn/warning, ok/success).
describe('token --status-* — mọi tên được tiêu thụ phải tồn tại', () => {
  function cssTrongSrc(thuMuc: string): string[] {
    return readdirSync(thuMuc, { withFileTypes: true }).flatMap((e) => {
      const p = path.join(thuMuc, e.name)
      if (e.isDirectory()) return cssTrongSrc(p)
      return e.name.endsWith('.css') ? [p] : []
    })
  }
  it('không có var(--status-<tên lạ>) nào ngoài các token đã khai', () => {
    const daKhai = new Set<string>()
    findRootRule()?.walkDecls((d) => { if (d.prop.startsWith('--status-')) daKhai.add(d.prop) })
    expect(daKhai.size).toBeGreaterThan(0)
    const laKhongKhai: string[] = []
    for (const file of cssTrongSrc(dir)) {
      const noiDung = readFileSync(file, 'utf8')
      for (const m of noiDung.matchAll(/var\((--status-[a-z-]+)/g)) {
        if (!daKhai.has(m[1])) laKhongKhai.push(`${path.relative(dir, file)}: ${m[1]}`)
      }
    }
    expect(laKhongKhai).toEqual([])
  })
})
