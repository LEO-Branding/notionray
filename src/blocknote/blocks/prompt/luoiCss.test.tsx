import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import postcss, { type AtRule, type Rule } from 'postcss'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, waitFor } from '@testing-library/react'
import * as Y from 'yjs'
import { blocksIntoFragment } from '../../../collab/conversion'
import { createPage } from '../../../models/factory'
import type { Page } from '../../../models/types'
import { installBlocknotePolyfills } from '../../../test/blocknoteJsdomPolyfills'
import { ThemeProvider } from '../../../theme/ThemeProvider'
import { ghiLuoi } from './luoiModel'
import { ghiPrompt } from './promptModel'

// The two rules below carry the whole grid layout and jsdom evaluates
// neither (`:has` and `columns` are ignored by its style engine), so the test
// reads the rule text and checks the DOM chain the `:has` rule walks.
installBlocknotePolyfills()

const DIR = path.dirname(fileURLToPath(import.meta.url))
const QUAN = '.bn-block-outer:has(> .bn-block > .react-renderer > .bn-block-content > .prompt-the-an)'

function khaiBao(file: string, selector: string): Record<string, string> {
  const ra: Record<string, string> = {}
  postcss.parse(readFileSync(path.join(DIR, file), 'utf8')).walkRules((r: Rule) => {
    if (r.selector.trim() !== selector) return
    r.walkDecls((d) => { ra[d.prop] = d.value })
  })
  return ra
}

afterEach(() => { vi.unstubAllGlobals() })

describe('grid CSS', () => {
  it('prompt.css collapses the BlockNote row of a card the grid drew', () => {
    expect(khaiBao('prompt.css', QUAN).display).toBe('none')
  })

  it('luoi.css sizes the masonry by the editor width (at most 5 columns), with no viewport media query', () => {
    expect(khaiBao('luoi.css', '.prompt-luoi-o-ds').columns).toBe('220px 5')
    const trongMedia: string[] = []
    postcss.parse(readFileSync(path.join(DIR, 'luoi.css'), 'utf8')).walkAtRules('media', (a: AtRule) => {
      a.walkRules((r) => { if (r.selector.includes('prompt-luoi-o-ds')) trongMedia.push(r.selector) })
    })
    expect(trongMedia).toEqual([])
  })

  it('the thumbnail clips its own scaled blur layer, so no blur bleeds out as a shadow', () => {
    expect(khaiBao('luoi.css', '.prompt-anh-lop').overflow).toBe('hidden')
  })

  it('the grid block can shrink below the masonry intrinsic width (it is a flex item of `.bn-block-content`)', () => {
    const k = khaiBao('luoi.css', '.prompt-luoi')
    expect(k['min-width']).toBe('0')
    expect(k.flex).toBe('1 1 auto')
  })

  it('the real BlockNote DOM still has the chain the `:has` rule walks', async () => {
    vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({
      matches: false, media: '', onchange: null,
      addEventListener: () => {}, removeEventListener: () => {},
      addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
    } as unknown as MediaQueryList))
    const page = createPage('Kho prompt')
    page.blocks = [
      { id: 'luoi', type: 'promptluoi', props: { source: ghiLuoi({ tieuDe: 'Kho' }) }, children: [] },
      {
        id: 'the-1',
        type: 'prompt',
        props: { source: ghiPrompt({ tieuDe: 'A', loai: 'anh', prompt: 'p', anh: '', anhMo: '', the: [], nguon: '', moHinh: '' }) },
        children: [],
      },
    ] as unknown as Page['blocks']
    const { default: Editor } = await import('../../../components/Editor')
    const fragment = new Y.Doc().getXmlFragment('document-store')
    blocksIntoFragment(page.blocks, fragment)
    // Read-only = the /p/ page, where the grid is always on.
    const { container, unmount } = render(
      <Editor fragment={fragment} provider={null} userName="t" userColor="#000" editable={false} />,
      { wrapper: ThemeProvider },
    )
    const dauAn = await waitFor(() => {
      const el = container.querySelector('.prompt-the-an')
      expect(el, 'the card must collapse to its marker under a read-only grid').toBeTruthy()
      return el as Element
      // The prompt blocks are lazy-loaded (`prompt-loading` first): under the
      // full suite's load that took longer than waitFor's 1 s default.
    }, { timeout: 15000 })
    // The chain is read FROM the selector, so the rule and the DOM cannot drift
    // apart unnoticed: one missing step and the rule matches nothing.
    const bac = ['bn-block-outer', ...QUAN.slice(QUAN.indexOf('(') + 1, -1).split('>').map((s) => s.trim().replace(/^\./, '')).filter((s) => s !== '')]
    const thucTe: string[] = []
    for (let e: Element | null = dauAn; e !== null && thucTe.length < bac.length; e = e.parentElement) {
      thucTe.unshift(bac.find((c) => e?.classList.contains(c)) ?? e.className)
    }
    expect(thucTe).toEqual(bac)
    unmount()
  })
})
