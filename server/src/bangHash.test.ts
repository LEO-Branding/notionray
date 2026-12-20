import { describe, expect, it } from 'vitest'
import { bamBang } from './bangHash.js'

const BANG = [
  { batDauMs: 0, ketThucMs: 4200, viet: 'Xin chào', goc: 'Hello' },
  { batDauMs: 4200, ketThucMs: 6000, viet: 'Tạm biệt', goc: 'Bye' },
]

describe('bamBang', () => {
  // Pinned: changing the formula silently stops every stored hash from matching.
  it('golden hash of a two-row table', () => {
    expect(bamBang(BANG)).toBe('e424227b7be94da8d2c71966284847e706a6694760d9705ecc2769cd6ef4f119')
  })
  it('deterministic; the source cell does not count while the Vietnamese one is filled', () => {
    expect(bamBang(BANG.map((h) => ({ ...h, goc: 'khác' })))).toBe(bamBang(BANG))
  })
  it('changes with a start time, an end time, a Vietnamese cell, row order or an extra row', () => {
    const goc = bamBang(BANG)
    expect(bamBang([{ ...BANG[0], batDauMs: 1 }, BANG[1]])).not.toBe(goc)
    expect(bamBang([{ ...BANG[0], ketThucMs: 4300 }, BANG[1]])).not.toBe(goc)
    expect(bamBang([{ ...BANG[0], viet: 'Xin chào!' }, BANG[1]])).not.toBe(goc)
    expect(bamBang([BANG[1], BANG[0]])).not.toBe(goc)
    expect(bamBang([...BANG, { batDauMs: 6000, ketThucMs: 7000, viet: '', goc: '' }])).not.toBe(goc)
  })
  // The worker speaks the source cell when the Vietnamese one is blank
  // (dub-worker `longTieng/tts.ts`), so the hash follows the spoken text.
  it('blank Vietnamese cell: hashes the source cell, so a different source text changes the hash', () => {
    const trong = (goc: string) => [{ ...BANG[0], viet: '', goc }, BANG[1]]
    expect(bamBang(trong('Hello'))).toBe('ad236420064600539a35ac3817339b6b4c2a02c16dcab29e515c0a4082a4d7f4')
    expect(bamBang(trong('Goodbye'))).not.toBe(bamBang(trong('Hello')))
    expect(bamBang(trong(''))).not.toBe(bamBang(trong('Hello')))
  })
  it('no table or no valid row → null (not shareable)', () => {
    expect(bamBang(null)).toBeNull()
    expect(bamBang([])).toBeNull()
  })
})
