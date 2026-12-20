// server/src/bangHash.ts
//
// Fingerprint of a dub's subtitle table — the key of the shared dub store
// A dubtrack manifest's `segments[].i / playStart / playDur` are
// derived from the table, so a dubbing is reusable on another page only when
// both tables hash the same. Only what the dub is built from goes in, in row
// order: start and end ms as parsed, and the text the worker speaks — the
// trimmed Vietnamese cell, or the source cell when the Vietnamese one is blank
// (dub-worker `longTieng/tts.ts`). The source cell of a translated row is never
// spoken, so it is left out.
//
// The only implementation — task creation and /xong both call this one, over
// rows the agent bundle read (`docDuLieuLongTieng`). The `bang-v1` prefix lets a
// future formula coexist with stored hashes instead of matching them by accident.
import { createHash } from 'node:crypto'
import type { HangLongTieng } from './agentApi.js'

/** `null` = nothing to share: no table, or a table with no valid row. */
export function bamBang(bang: readonly HangLongTieng[] | null): string | null {
  if (bang === null || bang.length === 0) return null
  const rows = bang.map((h) => [h.batDauMs, h.ketThucMs, h.viet !== '' ? h.viet : h.goc])
  return createHash('sha256').update('bang-v1\n' + JSON.stringify(rows), 'utf8').digest('hex')
}
