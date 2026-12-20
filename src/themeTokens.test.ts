import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import postcss, { type Declaration, type Rule, type AtRule } from 'postcss'
import { describe, expect, it } from 'vitest'

// WHY: hai khối [data-theme] là BẢN CHÉP của khối :root gốc + khối @media dark
// (bắt buộc phải lặp vì CSS không có "media query HOẶC attribute selector").
// Chép tay thì sẽ lệch — ai đó chỉnh màu dark trong @media mà quên khối
// [data-theme='dark'] là hai chế độ "dark hệ thống" và "dark chọn tay" khác
// màu nhau một cách im lặng. Test này khóa: lệch là đỏ.
const css = readFileSync(
  path.join(path.dirname(fileURLToPath(import.meta.url)), 'index.css'),
  'utf8',
)
const root = postcss.parse(css)

function decls(rule: Rule | undefined): Map<string, string> {
  const out = new Map<string, string>()
  rule?.walkDecls((d: Declaration) => {
    if (d.prop.startsWith('--')) out.set(d.prop, d.value)
  })
  return out
}

function findRule(selector: string): Rule | undefined {
  let found: Rule | undefined
  root.walkRules((r) => {
    if (r.selector === selector && r.parent?.type === 'root') found = r
  })
  return found
}

function findMediaDarkRoot(): Rule | undefined {
  let found: Rule | undefined
  root.walkAtRules('media', (at: AtRule) => {
    if (at.params.includes('prefers-color-scheme: dark'))
      at.walkRules((r) => {
        if (r.selector === ':root') found = r
      })
  })
  return found
}

describe('token theme — hai khối [data-theme] không lệch khỏi khối gốc', () => {
  const mediaDark = decls(findMediaDarkRoot())
  const attrDark = decls(findRule(":root[data-theme='dark']"))
  const attrLight = decls(findRule(":root[data-theme='light']"))
  const baseLight = decls(findRule(':root'))

  it('cả ba khối tồn tại và media-dark không rỗng', () => {
    expect(mediaDark.size).toBeGreaterThan(0)
    expect(attrDark.size).toBe(mediaDark.size)
    expect(attrLight.size).toBe(mediaDark.size)
  })

  it("[data-theme='dark'] khai đúng từng token = khối @media dark", () => {
    expect(Object.fromEntries(attrDark)).toEqual(Object.fromEntries(mediaDark))
  })

  it("[data-theme='light'] khai đúng các token bị override, giá trị = :root gốc", () => {
    for (const [prop, value] of attrLight) {
      expect(baseLight.get(prop), prop).toBe(value)
    }
    expect([...attrLight.keys()].sort()).toEqual([...mediaDark.keys()].sort())
  })

  // `decls()` chỉ lọc `--*` nên `color-scheme` (không phải custom property) nằm
  // ngoài mọi assertion ở trên — phải chốt riêng, nếu không khối dark lỡ khai
  // `color-scheme: light` vẫn xanh trong khi scrollbar/checkbox/select native
  // của trình duyệt render sai tông.
  it('color-scheme khai tường minh và khớp tên khối', () => {
    const of = (selector: string) =>
      findRule(selector)?.nodes.find(
        (node) => node.type === 'decl' && node.prop === 'color-scheme',
      ) as Declaration | undefined

    expect(of(":root[data-theme='dark']")?.value).toBe('dark')
    expect(of(":root[data-theme='light']")?.value).toBe('light')
  })
})
