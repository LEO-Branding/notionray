import { describe, expect, it } from 'vitest'
import type { CauHoiSnapshot } from '../db.js'
import { kiemTraLoi } from '../formCauHoi.js'
import { PHAN_HOI_SEED, TRANG_FORM } from './fixture.js'

// Same strip as chaySeed.ts / the submit route: a stored snapshot never carries answer/note.
const cauHoi: CauHoiSnapshot[] = TRANG_FORM.cauHoi.map(({ blockId, data: { answer: _a, note: _n, ...snap } }) => {
  void _a; void _n
  return { blockId, ...snap }
})

describe('PHAN_HOI_SEED validates against TRANG_FORM.cauHoi (kiemTraLoi) — no Postgres needed', () => {
  it.each(PHAN_HOI_SEED)('$id: kiemTraLoi accepts the seeded traLoi', (p) => {
    expect(kiemTraLoi(cauHoi, p.traLoi)).toEqual({ ok: true, traLoi: p.traLoi })
  })

  // `traLoi` is `Partial<Record<CauHoiBlockId, string[]>>` — a
  // response may leave an optional question (batBuoc: false) out entirely.
  // seed-ph-02 does this for seed-q2; assert the fixture actually exercises it
  // so a future edit that fills the key back in loses this coverage loudly.
  it('at least one seeded response omits a non-batBuoc question entirely', () => {
    const naoBoTrong = PHAN_HOI_SEED.some((p) =>
      cauHoi.some((c) => !c.batBuoc && !Object.hasOwn(p.traLoi, c.blockId)),
    )
    expect(naoBoTrong).toBe(true)
  })
})
