import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import postcss, { type AtRule, type Declaration, type Rule } from 'postcss'
import { describe, expect, it } from 'vitest'

// WHY: the phone shell is a fixed tab bar plus a background bar lifted above it; a drifting value
// silently hides the bar under the tab bar or leaves a tap target under 44px.
const dir = path.dirname(fileURLToPath(import.meta.url))
const css = readFileSync(path.join(dir, 'appDub.css'), 'utf8')
const root = postcss.parse(css)

const esMovil = (a: AtRule) => a.params.replace(/\s+/g, ' ') === '(max-width: 767px)'

function leer(selector: string, prop: string, movil: boolean): string | undefined {
  let v: string | undefined
  root.walkRules((r: Rule) => {
    if (!r.selectors.includes(selector)) return
    const enMedia = r.parent?.type === 'atrule' && esMovil(r.parent as AtRule)
    if (r.parent?.type === 'atrule' && !enMedia) return
    if (enMedia !== movil) return
    r.walkDecls(prop, (d: Declaration) => {
      v = d.value
    })
  })
  return v
}
const base = (s: string, p: string) => leer(s, p, false)
const movil = (s: string, p: string) => leer(s, p, true)

describe('appDub.css — phone shell', () => {
  it('the tab bar is fixed to the bottom with the safe-area inset, only on phones', () => {
    expect(base('.app-dub .dub-tab', 'position')).toBeUndefined()
    expect(movil('.app-dub .dub-tab', 'position')).toBe('fixed')
    expect(movil('.app-dub .dub-tab', 'bottom')).toBe('0')
    expect(movil('.app-dub .dub-tab', 'padding-bottom')).toContain('env(safe-area-inset-bottom)')
  })

  it('tab buttons are 44px touch targets', () => {
    expect(movil('.app-dub .dub-tab-muc', 'min-height')).toBe('44px')
  })

  it('the phone header is one 56px row', () => {
    expect(movil('.app-dub .dub-thanh-dt', 'height')).toBe('56px')
    expect(movil('.app-dub .dub-thanh-dt', 'flex-wrap')).toBe('nowrap')
  })

  it('subtitle: 24px base, 20px on phones', () => {
    expect(base('.dub-phu-de-viet', 'font-size')).toBe('24px')
    expect(movil('.dub-phu-de-viet', 'font-size')).toBe('20px')
  })

  it('video: 960px max on desktop, 16:9, full-bleed on phones', () => {
    expect(base('.dub-xem', 'max-width')).toBe('960px')
    expect(movil('.dub-xem', 'max-width')).toBe('none')
    expect(base('.dub-xem-video', 'aspect-ratio')).toBe('16 / 9')
  })

  it('video screen fills its column: in the guest shell it is a flex item whose auto margins would shrink it to the subtitle width', () => {
    expect(base('.dub-xem', 'width')).toBe('100%')
    expect(base('.dub-xem', 'box-sizing')).toBe('border-box')
  })

  it('Listen mode: the video box sizes to the 200px player row instead of a 16:9 block', () => {
    expect(base(".dub-xem-video[data-nghe='true']", 'aspect-ratio')).toBe('auto')
  })

  it('video: the block card chrome is stripped under the video screen so nothing overflows', () => {
    const sel = '.dub-xem-video .youtube-block'
    expect(base(sel, 'padding')).toBe('0')
    expect(base(sel, 'border')).toBe('0')
    expect(base(sel, 'border-radius')).toBe('0')
    expect(base(sel, 'background')).toBe('none')
    expect(base(sel, 'box-sizing')).toBe('border-box')
    expect(base(sel, 'max-width')).toBe('100%')
  })

  it('the tab bar height plus inset is published as --phat-nen-day, on phones in dub mode', () => {
    const v = movil(":root[data-che-do='dub']", '--phat-nen-day')
    expect(v).toContain('56px')
    expect(v).toContain('env(safe-area-inset-bottom)')
    expect(base(":root[data-che-do='dub']", '--phat-nen-day')).toBeUndefined()
  })

  it('the lifted bar owns no safe-area padding, and no rule here competes for its bottom', () => {
    expect(movil(":root[data-che-do='dub'] .phat-nen", 'padding-bottom')).toBe('0')
    expect(movil(":root[data-che-do='dub']", '--phat-nen-pad')).toBe('0px')
    root.walkRules((r) => {
      if (r.selector.includes('.phat-nen') && !r.selector.includes('.phat-nen-'))
        r.walkDecls('bottom', () => {
          throw new Error(`${r.selector} sets bottom; use --phat-nen-day`)
        })
    })
  })

  it('content scrolls clear of the tab bar and, while playing, of the bar too', () => {
    expect(movil(".app-dub[data-tab='bat'] .app-dub-main", 'padding-bottom')).toContain('56px')
    const v = movil(":root[data-phat-nen='bat'] .app-dub[data-tab='bat'] .app-dub-main", 'padding-bottom')
    expect(v).toContain('var(--phat-nen-cao')
    expect(v).toContain('56px')
  })

  it('every :focus-visible rule is the grey 1px ring', () => {
    let n = 0
    root.walkRules((r) => {
      if (!r.selector.includes(':focus-visible')) return
      n++
      let outline: string | undefined
      r.walkDecls('outline', (d) => {
        outline = d.value
      })
      expect(outline, r.selector).toBe('1px solid var(--focus-ring)')
    })
    expect(n).toBeGreaterThan(0)
  })

  it('has no hex colour', () => {
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/)
  })

  it('no reduced-motion rule selects a bare *', () => {
    root.walkAtRules('media', (a: AtRule) => {
      if (!a.params.includes('prefers-reduced-motion')) return
      a.walkRules((r) => {
        expect(r.selectors).not.toContain('*')
      })
    })
  })
})
