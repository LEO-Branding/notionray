import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import postcss, { type Declaration, type Rule } from 'postcss'
import { describe, expect, it } from 'vitest'

// WHY: jsdom does not load the stylesheet, so the Listen box geometry (D6: never below 200x200)
// is only guarded by reading the rule from disk.
const dir = path.dirname(fileURLToPath(import.meta.url))
const root = postcss.parse(readFileSync(path.join(dir, 'youtube.css'), 'utf8'))

function gia(selector: string, prop: string): string | undefined {
  let v: string | undefined
  root.walkRules((r: Rule) => {
    if (r.parent?.type === 'atrule' || !r.selectors.includes(selector)) return
    r.walkDecls(prop, (d: Declaration) => {
      v = d.value
    })
  })
  return v
}

describe('youtube.css — hộp Nghe', () => {
  const sel = ".youtube-hop[data-nghe='true'] .youtube-khung"
  it.each([
    ['aspect-ratio', '1 / 1'],
    ['min-width', '200px'],
    ['min-height', '200px'],
  ])('%s = %s', (prop, value) => {
    expect(gia(sel, prop)).toBe(value)
  })
})

function giaTrongMedia(query: string, selector: string, prop: string): string | undefined {
  let v: string | undefined
  root.walkAtRules('media', (at) => {
    if (at.params !== query) return
    at.walkRules((r: Rule) => {
      if (!r.selectors.includes(selector)) return
      r.walkDecls(prop, (d: Declaration) => {
        v = d.value
      })
    })
  })
  return v
}

describe('youtube.css — bảng Nghe', () => {
  const nghe = ".youtube-player[data-che-do='nghe']"

  it('nhóm Xem | Nghe không cắt focus ring', () => {
    expect(gia('.youtube-che-do', 'overflow')).toBeUndefined()
    expect(gia('.youtube-block .youtube-che-do button:first-child', 'border-radius')).toBeDefined()
  })

  it('lưới 200px | phần còn lại', () => {
    expect(gia(nghe, 'display')).toBe('grid')
    expect(gia(nghe, 'grid-template-columns')?.startsWith('200px')).toBe(true)
  })

  it('con khác trải hết hàng', () => {
    expect(gia(`${nghe} > :not(.youtube-cho, .youtube-bang-nghe)`, 'grid-column')).toBe('1 / -1')
  })

  it('cỡ chữ các dòng', () => {
    expect(gia('.youtube-nghe-viet', 'font-size')).toBe('1.5rem')
    expect(gia('.youtube-nghe-goc', 'color')).toBe('var(--text-secondary)')
  })

  // A media query adds no specificity: the reduce rule only wins if it repeats the animated selector.
  it('equalizer chỉ chạy khi data-chay, tắt dưới reduced motion bằng đúng selector đang animate', () => {
    const chay = ".youtube-eq[data-chay='true'] i"
    expect(gia(chay, 'animation')).toBeDefined()
    expect(giaTrongMedia('(prefers-reduced-motion: reduce)', chay, 'animation')).toBe('none')
  })

  // `.youtube-block button` (0,1,1) styles every block button and sits later in the file, so the
  // toggle rules must be scoped under `.youtube-block` to win the cascade.
  it('nhóm Xem | Nghe thắng `.youtube-block button` trong block thật', () => {
    const nut = '.youtube-block .youtube-che-do button'
    expect(gia(nut, 'border')).toBe('0')
    expect(gia(nut, 'color')).toBe('var(--text-secondary)')
    expect(gia(nut, 'font-size')).toBe('var(--text-small-size)')
    expect(gia(nut, 'padding')).toBe('var(--space-1) var(--space-3)')
    expect(gia(`${nut}[aria-pressed='true']`, 'background')).toBe('var(--bg-hover)')
    expect(gia(`${nut}:not([aria-pressed='true']):hover:not(:disabled)`, 'background')).toBe('transparent')
    expect(giaTrongMedia('(max-width: 767px)', nut, 'padding-inline')).toBe('var(--space-4)')
    expect(giaTrongMedia('(max-width: 767px)', nut, 'min-height')).toBe('44px')
  })

  it('mobile: một cột, video giữa', () => {
    expect(giaTrongMedia('(max-width: 767px)', nghe, 'grid-template-columns')).toBe('1fr')
    expect(giaTrongMedia('(max-width: 767px)', `${nghe} .youtube-cho`, 'justify-self')).toBe('center')
  })
})

// WHY: the float is anchored to the bottom, so any change in its height moves the video; the subtitle
// strip keeps one fixed height whatever the line length.
describe('youtube.css — dải phụ đề khung nổi cao cố định', () => {
  it.each([
    ['.youtube-noi-viet', '2', '2lh'],
    ['.youtube-noi-goc', '1', '1lh'],
  ])('%s: clamp %s dòng, cao %s', (sel, clamp, cao) => {
    expect(gia(sel, '-webkit-line-clamp')).toBe(clamp)
    expect(gia(sel, 'height')).toBe(cao)
    expect(gia(sel, 'overflow')).toBe('hidden')
  })

  it('góc dưới trái: neo trái; tay kéo cỡ và nút × đổi bên', () => {
    expect(gia(".youtube-hop[data-noi='true'][data-goc='duoi-trai']", 'left')).toBe('var(--space-4)')
    expect(gia(".youtube-hop[data-goc='duoi-trai'] .youtube-tay-keo-noi", 'right')).toBe('-4px')
    expect(gia(".youtube-hop[data-goc='duoi-trai'] .youtube-tay-keo-noi", 'left')).toBe('auto')
  })
})
