import { MAU_MO_COI } from './bangMauDoThi'

// No `three` import on purpose: this module is shared with the eager bundle's tests and the
// chunk-isolation gate allows the library only in DoThiCanvas3D.tsx.
export type Rgb = readonly [number, number, number]

export const NEN = '#0d0c0b'
// Matches the `linkOpacity` prop of the 3D graph.
export const OPACITY_CANH = 0.4

const sangTuyenTinh = (c: number): number => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4))
const tuyenTinhSangMa = (c: number): number => (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055)
const kep = (c: number): number => Math.min(1, Math.max(0, c))

/** Hex (#rrggbb) to linear-sRGB channels, the space three blends and tone-maps in. */
export function hexSangTuyenTinh(hex: string): Rgb {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => sangTuyenTinh(c / 255)) as unknown as Rgb
}

export function tuyenTinhSangHex(c: Rgb): string {
  const n = c.reduce((acc, v) => (acc << 8) | Math.round(255 * tuyenTinhSangMa(kep(v))), 0)
  return `#${n.toString(16).padStart(6, '0')}`
}

// NeutralToneMapping lowers every channel by `x - 6.25·x²` (x = the smallest channel) below
// x = 0.08, else by 0.04. Given the colour wanted on screen, this returns what to feed the
// scene so the output pass lands on it. Assumes the result stays under the compression knee.
function truocToneMapping(dich: Rgb): Rgb {
  const m = Math.min(...dich)
  const x = m < 0.04 ? Math.sqrt(m / 6.25) : m + 0.04
  return dich.map((a) => a + (x - m)) as unknown as Rgb
}

// The background is stored raised so it leaves the OutputPass as exactly NEN (linear values).
export function nenTruocToneMapping(): Rgb {
  return truocToneMapping(hexSangTuyenTinh(NEN))
}

// Dimmed links are semi-transparent lines blended over the raised background before tone
// mapping, which took the intended ~sRGB 57 down to ~40. This colour is solved so that blend
// leaves the output pass at the value an untone-mapped blend of MAU_MO_COI would have.
export function mauCanhMoTruocToneMapping(): string {
  const nen = hexSangTuyenTinh(NEN)
  const mau = hexSangTuyenTinh(MAU_MO_COI)
  const dich = mau.map((a, i) => OPACITY_CANH * a + (1 - OPACITY_CANH) * nen[i]) as unknown as Rgb
  const nenCao = nenTruocToneMapping()
  const hon = truocToneMapping(dich)
  return tuyenTinhSangHex(hon.map((h, i) => (h - (1 - OPACITY_CANH) * nenCao[i]) / OPACITY_CANH) as unknown as Rgb)
}

export function tronMau(a: string, b: string, t: number): string {
  const k = kep(t)
  const [x, y] = [hexSangTuyenTinh(a), hexSangTuyenTinh(b)]
  return tuyenTinhSangHex(x.map((v, i) => v + (y[i] - v) * k) as unknown as Rgb)
}
