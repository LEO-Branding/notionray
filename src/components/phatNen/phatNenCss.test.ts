import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import postcss, { type AtRule, type Declaration, type Rule } from 'postcss'
import { describe, expect, it } from 'vitest'

// WHY: the bar is always dark, also inside the light notes app, so its tokens are declared on
// `.phat-nen` itself; a drifting value breaks the dub palette without any other test noticing.
const dir = path.dirname(fileURLToPath(import.meta.url))
const root = postcss.parse(readFileSync(path.join(dir, 'phatNen.css'), 'utf8'))

function regla(selector: string): Rule[] {
  const ra: Rule[] = []
  root.walkRules((r) => {
    // Base rules only: the mobile overrides live in a media at-rule and are read by `movil` below.
    if (r.parent?.type !== 'atrule' && r.selectors.includes(selector)) ra.push(r)
  })
  return ra
}

function gia(selector: string, prop: string): string | undefined {
  let v: string | undefined
  for (const r of regla(selector))
    r.walkDecls(prop, (d: Declaration) => {
      v = d.value
    })
  return v
}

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

describe('phatNen.css', () => {
  it.each([
    ['--bg', '#10101a'],
    ['--text', '#f4f4f5'],
    ['--text-secondary', '#a1a1aa'],
    ['--border', 'rgba(255,255,255,.08)'],
    ['--focus-ring', '#7c7c88'],
    ['--dub-border-strong', 'rgba(255,255,255,.16)'],
    ['--dub-text-muted', '#7c7c88'],
    ['--dub-accent', '#e6c34a'],
    ['--dub-accent-ink', '#2a2000'],
    ['--dub-radius-md', '12px'],
    ['--dub-radius-pill', '999px'],
    ['--dub-shadow-card', '0 1px 0 rgba(255,255,255,.04) inset, 0 8px 32px rgba(0,0,0,.45)'],
    ['--dub-font-mono', 'ui-monospace, "SF Mono", Menlo, Consolas, monospace'],
  ])('.phat-nen declares %s = %s', (prop, value) => {
    expect(gia('.phat-nen', prop)).toBe(value)
  })

  it('text and secondary text reach 4.5 contrast on #10101a', () => {
    expect(contrast('#f4f4f5', '#10101a')).toBeGreaterThanOrEqual(4.5)
    expect(contrast('#a1a1aa', '#10101a')).toBeGreaterThanOrEqual(4.5)
  })

  it('the bar height is one custom property: 72px desktop, fixed, below the block mini player (85)', () => {
    expect(gia('.phat-nen', 'height')).toBe('var(--phat-nen-cao, 72px)')
    expect(gia(":root[data-phat-nen='bat']", '--phat-nen-cao')).toBe('72px')
    expect(gia('.phat-nen', 'position')).toBe('fixed')
    expect(Number(gia('.phat-nen', 'z-index'))).toBeLessThan(85)
  })

  it('the app shell leaves room for the bar plus the safe area', () => {
    const v = gia(":root[data-phat-nen='bat'] .app-shell", 'padding-bottom')
    expect(v).toContain('env(safe-area-inset-bottom)')
    expect(v).toContain('var(--phat-nen-cao')
  })

  it('the sidebar scroll area leaves room for the bar, so "Thùng rác" is never covered', () => {
    const v = gia(":root[data-phat-nen='bat'] .sidebar-scroll", 'padding-bottom')
    expect(v).toContain('env(safe-area-inset-bottom)')
    expect(v).toContain('var(--phat-nen-cao')
  })

  it('the collapse button sits in the subtitle strip, not over the video', () => {
    expect(gia('.phat-nen-thu-gon', 'position')).toBeUndefined()
    expect(gia('.phat-nen-video .phat-nen-thu-gon', 'position')).toBeUndefined()
    expect(gia('.phat-nen-chan', 'display')).toBe('flex')
  })

  it('the video tile is never smaller than 200x200', () => {
    const px = (p: string) => parseFloat(gia('.phat-nen-o', p) ?? '0')
    expect(px('min-width')).toBeGreaterThanOrEqual(200)
    expect(px('min-height')).toBeGreaterThanOrEqual(200)
  })

  it.each(['.toast-host', ".youtube-hop[data-noi='true']"])('%s is lifted above the tile, not only the bar', (sel) => {
    const v = gia(`:root[data-phat-nen='bat'] ${sel}`, 'bottom')
    expect(v).toContain('var(--phat-nen-o-cao)')
    expect(v).toContain('var(--phat-nen-cao)')
    expect(v).not.toContain('72px')
    expect(v).toContain('env(safe-area-inset-bottom)')
  })

  it('tile height derives from the shared width property', () => {
    expect(gia(":root[data-phat-nen='bat']", '--phat-nen-o-cao')).toContain('var(--phat-nen-o-rong)')
    expect(gia('.phat-nen-o', 'width')).toBe('var(--phat-nen-o-rong)')
  })

  it('no reduced-motion rule targets *', () => {
    root.walkAtRules('media', (a: AtRule) => {
      if (!a.params.includes('prefers-reduced-motion')) return
      a.walkRules((r) => {
        expect(r.selectors).not.toContain('*')
      })
    })
  })

  it('subtitle is clamped to 2 lines so the 56px allowance holds', () => {
    expect(gia('.phat-nen-phu-de', '-webkit-line-clamp')).toBe('2')
    expect(gia('.phat-nen-phu-de', 'overflow')).toBe('hidden')
  })

  it('the video box has a 200px floor and the tile height accounts for it', () => {
    expect(gia('.phat-nen-video', 'min-height')).toBe('200px')
    expect(gia(":root[data-phat-nen='bat']", '--phat-nen-o-cao')).toContain('max(200px')
  })

  describe('@media (max-width: 767px)', () => {
    const movil = (selector: string, prop: string): string | undefined => {
      let v: string | undefined
      root.walkAtRules('media', (a: AtRule) => {
        if (a.params.replace(/\s+/g, ' ') !== '(max-width: 767px)') return
        a.walkRules((r) => {
          if (r.selectors.includes(selector)) r.walkDecls(prop, (d: Declaration) => {
            v = d.value
          })
        })
      })
      return v
    }

    it('the bar is 64px via the shared property, shell padding and lifts follow it', () => {
      expect(movil(":root[data-phat-nen='bat']", '--phat-nen-cao')).toBe('64px')
    })

    it('buttons are 44x44 touch targets', () => {
      expect(movil('.phat-nen-nut', 'min-height')).toBe('44px')
      expect(movil('.phat-nen-nut', 'min-width')).toBe('44px')
    })

    it('the tile is min(360px, 100vw - 16px) wide: 360 at 390px, never under 200', () => {
      expect(movil(":root[data-phat-nen='bat']", '--phat-nen-o-rong-dt')).toBe('min(360px, calc(100vw - 16px))')
      expect(movil(":root[data-phat-nen='bat']", '--phat-nen-o-rong')).toBe('var(--phat-nen-o-rong-dt)')
      expect(movil('.phat-nen-o', 'max-width')).toBe('none')
    })

    it('the sheet keeps the safe area in its bottom padding', () => {
      expect(gia('.phat-nen-sheet', 'padding')).toContain('env(safe-area-inset-bottom)')
    })

    it('an open sheet lifts the tile and the floating layers', () => {
      expect(movil(":root[data-phat-nen-sheet='mo']", '--phat-nen-sheet-extra')).toContain('env(safe-area-inset-bottom)')
      expect(gia('.phat-nen-o', 'bottom')).toContain('var(--phat-nen-sheet-extra')
    })
  })
})

describe('phatNen.css — Nghe mode (mobile)', () => {
  const movil = (selector: string, prop: string): string | undefined => {
    let v: string | undefined
    root.walkAtRules('media', (a: AtRule) => {
      if (a.params.replace(/\s+/g, ' ') !== '(max-width: 767px)') return
      a.walkRules((r) => {
        if (r.selectors.includes(selector)) r.walkDecls(prop, (d: Declaration) => {
          v = d.value
        })
      })
    })
    return v
  }
  const raiz = ":root[data-phat-nen='bat'][data-phat-nen-che-do='nghe']"
  const nghe = (s: string) => `.phat-nen[data-che-do='nghe'] ${s}`

  it('the mobile root override beats the desktop one: same selector, later in source order', () => {
    expect(movil(raiz, '--phat-nen-o-rong')).toBe('var(--phat-nen-o-rong-dt)')
    expect(movil(raiz, '--phat-nen-o-cao')).toBe('calc(200px + 98px)')
    let desktop = -1
    let mobile = -1
    root.walkRules((r) => {
      if (!r.selectors.includes(raiz)) return
      const pos = r.source?.start?.offset ?? -1
      if (r.parent?.type === 'atrule') mobile = pos
      else desktop = pos
    })
    expect(desktop).toBeGreaterThan(-1)
    expect(mobile).toBeGreaterThan(desktop)
  })

  it('a collapsed tile gives its height back: same specificity as Nghe, later in source order', () => {
    const an = ":root[data-phat-nen='bat'][data-phat-nen-an='co']"
    expect(movil(an, '--phat-nen-o-cao')).toBe('0px')
    const pos = (sel: string) => {
      let v = -1
      root.walkRules((r) => {
        if (r.selectors.includes(sel)) v = r.source?.start?.offset ?? -1
      })
      return v
    }
    expect(pos(an)).toBeGreaterThan(pos(raiz))
  })

  it('the tile is centred and the video centred on top', () => {
    expect(movil(nghe('.phat-nen-o'), 'left')).toBe('0')
    expect(movil(nghe('.phat-nen-o'), 'right')).toBe('0')
    expect(movil(nghe('.phat-nen-o'), 'margin-inline')).toBe('auto')
    expect(movil(nghe('.phat-nen-video'), 'margin-inline')).toBe('auto')
  })

  it('the subtitle below is 18px, 3 lines, in a 96px strip', () => {
    expect(movil(nghe('.phat-nen-chan'), 'height')).toBe('96px')
    expect(movil(nghe('.phat-nen-phu-de'), 'font-size')).toBe('18px')
    expect(movil(nghe('.phat-nen-phu-de'), '-webkit-line-clamp')).toBe('3')
  })

  it('the sheet keeps its 148px height and the toggle buttons are 44px touch targets', () => {
    expect(gia('.phat-nen-sheet', 'height')).toBe('148px')
    expect(movil('.phat-nen-che-do button', 'min-height')).toBe('44px')
  })
})

describe('phatNen.css — Xem | Nghe group and tablet widths', () => {
  const enMedia = (query: string, selector: string, prop: string): string | undefined => {
    let v: string | undefined
    root.walkAtRules('media', (a: AtRule) => {
      if (a.params.replace(/\s+/g, ' ') !== query) return
      a.walkRules((r) => {
        if (r.selectors.includes(selector)) r.walkDecls(prop, (d: Declaration) => {
          v = d.value
        })
      })
    })
    return v
  }

  it('unpressed toggle button has a hover distinct from pressed', () => {
    const sel = ".phat-nen-che-do button:not([aria-pressed='true']):hover"
    expect(gia(sel, 'background')).toBe('rgba(255, 255, 255, .07)')
    expect(gia(sel, 'background')).not.toBe(gia(".phat-nen-che-do button[aria-pressed='true']", 'background'))
  })

  it('phone: the group is exactly 44px, its frame is an inset outline instead of a border', () => {
    expect(enMedia('(max-width: 767px)', '.phat-nen-che-do', 'border')).toBe('0')
    expect(enMedia('(max-width: 767px)', '.phat-nen-che-do', 'outline')).toBe('1px solid var(--dub-border-strong)')
    expect(enMedia('(max-width: 767px)', '.phat-nen-che-do', 'outline-offset')).toBe('-1px')
  })

  // The toggle adds ~120px to a row that cannot shrink: 768-1023px (iPad portrait) overlapped the
  // time text. The label text stays in the DOM (sr-only) so the slider keeps its accessible name.
  it('768-1023px: the original-volume label text is screen-reader-only, never display:none', () => {
    const q = '(min-width: 768px) and (max-width: 1023px)'
    const sel = '.phat-nen-am-luong-ten'
    expect(enMedia(q, sel, 'position')).toBe('absolute')
    expect(enMedia(q, sel, 'clip')).toBe('rect(0 0 0 0)')
    expect(enMedia(q, sel, 'overflow')).toBe('hidden')
    expect(enMedia(q, sel, 'display')).toBeUndefined()
  })

  it('768-1023px: the seek slider gives up its 80px floor so the row fits at 768px', () => {
    expect(enMedia('(min-width: 768px) and (max-width: 1023px)', '.phat-nen-tien-do', 'min-width')).toBe('24px')
  })
})

describe('phatNen.css — --phat-nen-day (tab bar clearance)', () => {
  const DIA = 'var(--phat-nen-day, 0px)'

  it('the bar sits on top of the day offset', () => {
    expect(gia('.phat-nen', 'bottom')).toBe(DIA)
  })

  it('the tile adds the day offset to its bottom', () => {
    expect(gia('.phat-nen-o', 'bottom')).toContain(DIA)
  })

  const PAD = 'var(--phat-nen-pad, env(safe-area-inset-bottom))'

  it('the tile counts the bar padding through --phat-nen-pad, falling back to the inset', () => {
    expect(gia('.phat-nen-o', 'bottom')).toContain(PAD)
  })

  it.each(['.toast-host', ".youtube-hop[data-noi='true']"])('%s lift counts the bar padding through --phat-nen-pad', (sel) => {
    expect(gia(`:root[data-phat-nen='bat'] ${sel}`, 'bottom')).toContain(PAD)
  })

  it.each(['.toast-host', ".youtube-hop[data-noi='true']"])('%s lift adds the day offset', (sel) => {
    expect(gia(`:root[data-phat-nen='bat'] ${sel}`, 'bottom')).toContain(DIA)
  })
})

describe('phatNen.css — Nghe mode (desktop)', () => {
  it('root attribute narrows the tile to 200px', () => {
    expect(gia(":root[data-phat-nen='bat'][data-phat-nen-che-do='nghe']", '--phat-nen-o-rong')).toBe('200px')
  })

  it('the video becomes a 200px square', () => {
    const sel = ".phat-nen[data-che-do='nghe'] .phat-nen-video"
    expect(gia(sel, 'aspect-ratio')).toBe('1 / 1')
    expect(gia(sel, 'width')).toBe('200px')
    expect(gia(sel, 'min-height')).toBe('200px')
  })

  it('the subtitle in the info column is one ellipsised line', () => {
    expect(gia('.phat-nen-phu-de-thanh', 'white-space')).toBe('nowrap')
    expect(gia('.phat-nen-phu-de-thanh', 'text-overflow')).toBe('ellipsis')
  })
})
