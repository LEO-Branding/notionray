// Collecting the prompt cards of a document for the `promptluoi` grid.
// Pure (no React, no editor API beyond the plain block shape) so the grid's
// hardest rule — which cards belong to which tab, in which order — is unit
// tested without mounting BlockNote.
import { docPromptAnToan, type PromptModel } from './promptModel'

/** The part of a BlockNote block this module needs; `editor.document` fits it. */
export interface BlockNhu {
  id?: string
  type?: string
  props?: Record<string, unknown>
  children?: readonly BlockNhu[]
}

export interface TheTrenTrang {
  /** Block id — the handle the detail dialog commits and deletes through. */
  id: string
  model: PromptModel
}

/**
 * Every `prompt` block of the document, in document order, nested ones
 * included (a card inside a column layout or a list item is still a card of
 * this page).
 *
 * A card whose `source` does not parse is SKIPPED, not shown as an empty
 * cell: its own block keeps rendering the rescue view (`nguonHong` in
 * PromptBlockUI.tsx) — and `.prompt-the-an` only hides cards the grid drew,
 * which is exactly the ones returned here.
 */
export function quetThe(blocks: readonly BlockNhu[]): TheTrenTrang[] {
  return quetVoi(blocks, (source) => {
    const { model, hopLe } = docPromptAnToan(source)
    return hopLe ? model : null
  })
}

/**
 * `quetThe` with a per-grid cache keyed by the card's `source` string. The
 * grid re-scans on EVERY `editor.onChange`; parsing 528 cards (JSON.parse +
 * `isSafeBlockUrl` over each blur data URI) measured ~18 ms per keystroke.
 * Keeping the previous scan's models also keeps their identity, which is what
 * lets the memoised grid cell skip unchanged cards.
 *
 * Only the previous scan is kept, so the cache never outgrows the page.
 */
export function taoBoQuet(): (blocks: readonly BlockNhu[]) => TheTrenTrang[] {
  let truoc = new Map<string, PromptModel | null>()
  return (blocks) => {
    const nay = new Map<string, PromptModel | null>()
    const ra = quetVoi(blocks, (source) => {
      // `has`, not `??`: a cached `null` (unparsable card) is a hit too.
      const cache = nay.has(source) ? nay : truoc.has(source) ? truoc : null
      let model: PromptModel | null
      if (cache !== null) {
        model = cache.get(source) ?? null
      } else {
        const kq = docPromptAnToan(source)
        model = kq.hopLe ? kq.model : null
      }
      nay.set(source, model)
      return model
    })
    truoc = nay
    return ra
  }
}

function quetVoi(blocks: readonly BlockNhu[], doc: (source: string) => PromptModel | null): TheTrenTrang[] {
  const ra: TheTrenTrang[] = []
  const di = (ds: readonly BlockNhu[]): void => {
    for (const b of ds) {
      if (b.type === 'prompt' && typeof b.id === 'string') {
        const source = b.props?.source
        const model = doc(typeof source === 'string' ? source : '')
        if (model !== null) ra.push({ id: b.id, model })
      }
      if (b.children !== undefined) di(b.children)
    }
  }
  di(blocks)
  return ra
}
