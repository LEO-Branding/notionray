// Warm palette of the premium graph. Single source for the renderer,
// the legend and the filter.

export const MAU_CUM: readonly string[] = [
  '#e6c34a', '#e8964a', '#d0694f', '#8fb38a', '#5fa3a0', '#d6c29a', '#b5a642', '#c98a7a',
]
export const SO_MAU_CUM = MAU_CUM.length
export const MAU_TRUNG_TINH = '#8a8478'
export const MAU_MO_COI = '#57534c'
export const NEN_TAM = '#1c1a17'
export const NEN_VIEN = '#0a0a0a'
export const MAU_NHAN = 'rgba(245,238,222,0.92)'
export const MAU_HAT = '#fff6dc'

// Draw callbacks must never throw, and parseInt on junk would silently yield black.
export function rgba(hex: string, alpha: number): string {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex)
  const dayDu = m ? (m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1]) : MAU_TRUNG_TINH.slice(1)
  const n = parseInt(dayDu, 16)
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`
}

const boNhoSprite = new Map<string, HTMLCanvasElement>()
// Sprite resolutions (radius px). The caller scales the sprite in drawImage; a soft
// radial gradient upscales cleanly, and a fixed set keeps the cache bounded while
// breathing and zoom vary the drawn radius every frame.
const MUC_SPRITE = [16, 64, 256]

/** Memoised: thousands of nodes are redrawn every frame, and a fresh canvas per node
 *  would cause GC stutter; one sprite is shared per (colour, size tier). `banKinhPx` is
 *  the on-screen radius, used only to pick the tier. */
export function spritePhatSang(mau: string, banKinhPx: number): HTMLCanvasElement {
  const muc = MUC_SPRITE.find((m) => m >= banKinhPx) ?? MUC_SPRITE[MUC_SPRITE.length - 1]
  const khoa = `${mau}|${muc}`
  const co = boNhoSprite.get(khoa)
  if (co) return co
  const canvas = document.createElement('canvas')
  const canh = muc * 2
  canvas.width = canh
  canvas.height = canh
  const ctx = canvas.getContext('2d')
  // No context (memory pressure, lost context): hand back the blank canvas this frame
  // but keep trying, a cached blank would leave the glow off for the session.
  if (!ctx) return canvas
  const g = ctx.createRadialGradient(canh / 2, canh / 2, 0, canh / 2, canh / 2, canh / 2)
  g.addColorStop(0, rgba(mau, 0.55))
  g.addColorStop(0.5, rgba(mau, 0.18))
  g.addColorStop(1, rgba(mau, 0))
  ctx.fillStyle = g
  ctx.fillRect(0, 0, canh, canh)
  boNhoSprite.set(khoa, canvas)
  return canvas
}
