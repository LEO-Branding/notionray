import { afterEach, describe, expect, it, vi } from 'vitest'
import { MAU_CUM, MAU_TRUNG_TINH, SO_MAU_CUM, rgba, spritePhatSang } from './bangMauDoThi'

describe('bangMauDoThi', () => {
  afterEach(() => vi.restoreAllMocks())

  it('MAU_CUM đúng 8 màu theo thứ tự spec', () => {
    expect(MAU_CUM).toEqual([
      '#e6c34a', '#e8964a', '#d0694f', '#8fb38a', '#5fa3a0', '#d6c29a', '#b5a642', '#c98a7a',
    ])
    expect(SO_MAU_CUM).toBe(8)
  })

  it('rgba đổi hex sang rgba', () => {
    expect(rgba('#e6c34a', 0.5)).toBe('rgba(230,195,74,0.5)')
  })

  it('rgba mở rộng hex 3 chữ số, đầu vào sai rơi về MAU_TRUNG_TINH', () => {
    expect(rgba('#fc0', 1)).toBe('rgba(255,204,0,1)')
    const n = parseInt(MAU_TRUNG_TINH.slice(1), 16)
    const trungTinh = `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},1)`
    for (const sai of ['red', '', '#12', '#ggg', '#12345678']) expect(rgba(sai, 1), sai).toBe(trungTinh)
  })

  it('spritePhatSang trả cùng canvas khi gọi lại cùng tham số', () => {
    const goc = document.createElement.bind(document)
    const ctx = { createRadialGradient: () => ({ addColorStop: vi.fn() }), fillRect: vi.fn(), fillStyle: '' }
    vi.spyOn(document, 'createElement').mockImplementation((tag: string, o?: ElementCreationOptions) => {
      const el = goc(tag, o)
      if (tag === 'canvas') (el as HTMLCanvasElement).getContext = (() => ctx) as never
      return el
    })
    const a = spritePhatSang('#e6c34a', 24)
    expect(spritePhatSang('#e6c34a', 24)).toBe(a)
    expect(spritePhatSang('#e8964a', 24)).not.toBe(a)
  })

  it('spritePhatSang: getContext trả null → không nhớ sprite trống, lần sau vẽ lại', () => {
    const goc = document.createElement.bind(document)
    const ctx = { createRadialGradient: () => ({ addColorStop: vi.fn() }), fillRect: vi.fn(), fillStyle: '' }
    let coCtx = false
    vi.spyOn(document, 'createElement').mockImplementation((tag: string, o?: ElementCreationOptions) => {
      const el = goc(tag, o)
      if (tag === 'canvas') (el as HTMLCanvasElement).getContext = (() => (coCtx ? ctx : null)) as never
      return el
    })
    const trong = spritePhatSang('#5fa3a0', 24)
    coCtx = true
    expect(spritePhatSang('#5fa3a0', 24)).not.toBe(trong)
    expect(ctx.fillRect).toHaveBeenCalledTimes(1)
  })

  it('spritePhatSang: số canvas mỗi màu có trần dù bán kính đổi liên tục (thở, zoom)', () => {
    const goc = document.createElement.bind(document)
    const ctx = { createRadialGradient: () => ({ addColorStop: vi.fn() }), fillRect: vi.fn(), fillStyle: '' }
    let soCanvas = 0
    vi.spyOn(document, 'createElement').mockImplementation((tag: string, o?: ElementCreationOptions) => {
      const el = goc(tag, o)
      if (tag === 'canvas') {
        soCanvas++
        ;(el as HTMLCanvasElement).getContext = (() => ctx) as never
      }
      return el
    })
    for (let r = 0.3; r <= 600; r += 0.37) spritePhatSang('#8fb38a', r)
    expect(soCanvas).toBeLessThanOrEqual(3)
    expect(spritePhatSang('#8fb38a', 10)).toBe(spritePhatSang('#8fb38a', 12.6))
  })
})
