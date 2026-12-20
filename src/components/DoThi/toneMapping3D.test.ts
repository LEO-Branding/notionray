import { describe, expect, it } from 'vitest'
import { Color } from 'three'
import { MAU_MO_COI } from './bangMauDoThi'
import { mauCanhMoTruocToneMapping, NEN, OPACITY_CANH, tronMau } from './toneMapping3D'

// Reference NeutralToneMapping (three's shader), below the compression knee.
function neutral(c: number[]): number[] {
  const x = Math.min(...c)
  const offset = x < 0.08 ? x - 6.25 * x * x : 0.04
  return c.map((a) => a - offset)
}
const lin = (hex: string) => {
  const c = new Color(hex)
  return [c.r, c.g, c.b]
}
const sRGB8 = (l: number[]) => new Color().setRGB(l[0], l[1], l[2]).getHex() // linear in, sRGB out
const kenh = (hex: number) => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255]

// What the screen shows for a link of colour `hex`: the line is blended over the
// (pre-compensated) background in linear space, then tone-mapped by the output pass.
function tren(hex: string): number[] {
  const bg = new Color(NEN)
  const m = Math.min(bg.r, bg.g, bg.b)
  const them = Math.sqrt(m / 6.25) - m
  const nen = [bg.r + them, bg.g + them, bg.b + them]
  const mau = lin(hex)
  return kenh(sRGB8(neutral(mau.map((a, i) => OPACITY_CANH * a + (1 - OPACITY_CANH) * nen[i]))))
}

describe('mauCanhMoTruocToneMapping', () => {
  it('the uncompensated muted colour is darkened by tone mapping (the bug)', () => {
    // 0.4 blend of #57534c over #0d0c0b is sRGB ~57 without tone mapping; it lands near 40 with it.
    expect(tren(MAU_MO_COI)[0]).toBeLessThan(45)
  })
  it('lands on the intended on-screen value after tone mapping', () => {
    const bg = lin(NEN)
    const mau = lin(MAU_MO_COI)
    const muc = kenh(sRGB8(mau.map((a, i) => OPACITY_CANH * a + (1 - OPACITY_CANH) * bg[i])))
    const thuc = tren(mauCanhMoTruocToneMapping())
    for (let i = 0; i < 3; i++) expect(Math.abs(thuc[i] - muc[i])).toBeLessThanOrEqual(2)
    expect(muc[0]).toBeGreaterThanOrEqual(56)
  })
})

describe('tronMau', () => {
  it('returns the ends at 0 and 1 and a colour between them in the middle', () => {
    expect(tronMau('#000000', '#ffffff', 0)).toBe('#000000')
    expect(tronMau('#000000', '#ffffff', 1)).toBe('#ffffff')
    expect(tronMau('#102030', '#102030', 0.5)).toBe('#102030')
    const giua = new Color(tronMau('#000000', '#ffffff', 0.5))
    expect(giua.r).toBeGreaterThan(0.1)
    expect(giua.r).toBeLessThan(0.9)
  })
})
