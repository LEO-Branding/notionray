import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import postcss, { type Declaration, type Rule } from 'postcss'
import { describe, expect, it } from 'vitest'

// WHY: /dubbing luôn tối; mọi component dub tô màu bằng token, nên một token
// lệch palette dub là cả màn lệch. Khoá giá trị + độ tương phản ở đây.
const dir = path.dirname(fileURLToPath(import.meta.url))
const root = postcss.parse(readFileSync(path.join(dir, 'dubTheme.css'), 'utf8'))

const tokens = new Map<string, string>()
const rules: Rule[] = []
root.walkRules((r) => {
  if (r.selector === ":root[data-che-do='dub']") rules.push(r)
})
for (const r of rules)
  r.walkDecls((d: Declaration) => {
    if (d.prop.startsWith('--')) tokens.set(d.prop, d.value)
  })

function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16)
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

describe('dubTheme.css — token /dubbing', () => {
  it("có rule :root[data-che-do='dub']", () => {
    expect(rules.length).toBeGreaterThan(0)
  })

  it.each([
    ['--bg', '#09090d'],
    ['--text', '#f4f4f5'],
    ['--text-secondary', '#a1a1aa'],
    ['--accent', '#e6c34a'],
    ['--accent-text', '#e6c34a'],
    ['--border', 'rgba(255,255,255,.08)'],
    ['--focus-ring', '#7c7c88'],
    ['--bg-sidebar', '#10101a'],
    ['--dub-bg-elevated', '#10101a'],
    ['--dub-card', 'rgba(255,255,255,.03)'],
    ['--dub-glass', 'rgba(255,255,255,.05)'],
    ['--dub-border-strong', 'rgba(255,255,255,.16)'],
    ['--dub-text-muted', '#7c7c88'],
    ['--dub-accent', '#e6c34a'],
    ['--dub-accent-ink', '#2a2000'],
    ['--dub-accent-light', '#e6c34a'],
    ['--dub-radius-sm', '8px'],
    ['--dub-radius-md', '12px'],
    ['--dub-radius-lg', '16px'],
    ['--dub-radius-xl', '20px'],
    ['--dub-radius-pill', '999px'],
    ['--dub-shadow-card', '0 1px 0 rgba(255,255,255,.04) inset, 0 8px 32px rgba(0,0,0,.45)'],
    ['--dub-ease', 'cubic-bezier(.22,1,.36,1)'],
    ['--dub-font-mono', 'ui-monospace, "SF Mono", Menlo, Consolas, monospace'],
  ])('%s = %s', (prop, value) => {
    expect(tokens.get(prop)).toBe(value)
  })

  it('tương phản WCAG AA (>= 4.5) trên nền #09090d', () => {
    for (const p of ['--text', '--text-secondary', '--accent-text'])
      expect(contrast(tokens.get(p)!, '#09090d'), p).toBeGreaterThanOrEqual(4.5)
    expect(contrast('#2a2000', '#e6c34a')).toBeGreaterThanOrEqual(4.5)
  })

  it('--dub-text-muted đạt AA trên nền #09090d (chỉ dành cho chú thích, không cho dòng nội dung)', () => {
    expect(contrast(tokens.get('--dub-text-muted')!, '#09090d')).toBeGreaterThanOrEqual(4.5)
  })

  // WHY: the header voice select is transparent with inherited light text; Windows draws the
  // native popup white, so options without their own colours are light text on white.
  it('option và optgroup tự tô nền tối + chữ sáng', () => {
    const decl = new Map<string, string>()
    root.walkRules((r) => {
      if (r.selectors.includes(":root[data-che-do='dub'] option") && r.selectors.includes(":root[data-che-do='dub'] optgroup"))
        r.walkDecls((d) => {
          decl.set(d.prop, d.value)
        })
    })
    expect(decl.get('background-color')).toBe('var(--dub-bg-elevated)')
    expect(decl.get('color')).toBe('var(--text)')
  })
})

// WHY: App.css/index.css cố ý không khoá chuyển động chung theo reduced-motion
// (skeleton khởi đầu opacity:0 và chỉ hiện qua animation); một luật `*` ở đây
// sẽ làm skeleton của /dubbing biến mất trên máy bật reduced motion.
describe('reduced-motion trong CSS /dubbing', () => {
  for (const file of ['dubTheme.css', 'dubbing.css']) {
    it(`${file}: không luật reduced-motion nào chọn phần tử trần '*'`, () => {
      const css = postcss.parse(readFileSync(path.join(dir, file), 'utf8'))
      const bare: string[] = []
      css.walkAtRules('media', (m) => {
        if (!/prefers-reduced-motion\s*:\s*reduce/.test(m.params)) return
        m.walkRules((r) => {
          for (const sel of r.selectors) if (/(^|[\s>+~])\*($|[\s>+~:])/.test(sel)) bare.push(sel)
        })
      })
      expect(bare).toEqual([])
    })
  }
})
