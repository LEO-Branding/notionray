/**
 * "This editor has a `promptluoi` block mounted" — the flag every prompt card
 * reads to know the grid is already drawing it, so the card itself renders a
 * collapsed marker instead of a second copy (see `.prompt-the-an` in
 * prompt.css).
 *
 * WHY a module singleton and not a scan: a card could look for a `promptluoi`
 * block in `editor.document` itself, but that is one full document scan PER
 * CARD on every change. `FormSummary`'s measurement (see its docblock) puts a
 * scan at ~0.24 ms on a 400-block document; on the merged Kho prompt page
 * (528 cards) that is ~130 ms per keystroke. The grid scans once and
 * publishes the answer here.
 *
 * Keyed by editor instance, NOT a global boolean: the version-history panel
 * mounts a SECOND, read-only editor next to the live one, and a
 * grid in one document must not blank the cards of the other.
 *
 * Counted, not a Set of editors: two grid blocks on the same page are legal,
 * and unmounting one must not un-hide the cards the other still draws.
 */
type KhoaEditor = object

// Weak: a grid that never unregisters (a missed cleanup) must not pin the editor.
const soLuoi = new WeakMap<KhoaEditor, number>()

const nguoiNghe = new Set<() => void>()

function bao(): void {
  for (const l of [...nguoiNghe]) l()
}

/** Registers a mounted grid; the returned function unregisters it. */
export function dangKyLuoi(editor: KhoaEditor): () => void {
  soLuoi.set(editor, (soLuoi.get(editor) ?? 0) + 1)
  bao()
  let daHuy = false
  return () => {
    if (daHuy) return
    daHuy = true
    const con = (soLuoi.get(editor) ?? 1) - 1
    if (con <= 0) soLuoi.delete(editor)
    else soLuoi.set(editor, con)
    bao()
  }
}

export function coLuoi(editor: KhoaEditor): boolean {
  return soLuoi.has(editor)
}

/** Register a change listener; returns the unsubscribe function. For `useSyncExternalStore`. */
export function onLuoiDoi(fn: () => void): () => void {
  nguoiNghe.add(fn)
  return () => {
    nguoiNghe.delete(fn)
  }
}
