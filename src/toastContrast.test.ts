import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

// WHY test tính contrast từ TOKEN chứ không regex chuỗi CSS: repo đã bỏ lối
// test CSS bằng regex ở P0 (xóa appCssLiveStyles.test.ts) vì nó khoá hình thức
// mà không khoá tính chất. Ở đây tính chất là con số WCAG, tính được.
const SRC_DIR = path.dirname(fileURLToPath(import.meta.url))
const indexCss = readFileSync(path.join(SRC_DIR, 'index.css'), 'utf8')
const appCss = readFileSync(path.join(SRC_DIR, 'App.css'), 'utf8')

/** Giá trị hex của một token trong khối `:root` (khai báo ĐẦU TIÊN). */
function token(name: string): string {
  const match = new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`).exec(indexCss)
  if (!match) throw new Error(`Không tìm thấy token --${name} trong index.css`)
  return match[1]
}

/** Giá trị hex của token TRONG khối @media dark; token không bị override thì rơi về bản :root. */
function tokenDark(name: string): string {
  const mediaBlock = /@media \(prefers-color-scheme: dark\) \{[\s\S]*?\n\}/.exec(indexCss)?.[0] ?? ''
  const match = new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`).exec(mediaBlock)
  return match ? match[1] : token(name)
}

function hexToRgb(hex: string): [number, number, number] {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number]
}

function rgbLuminance([r, g, b]: [number, number, number]): number {
  const kenh = [r, g, b]
    .map((v) => v / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * kenh[0] + 0.7152 * kenh[1] + 0.0722 * kenh[2]
}

function luminance(hex: string): number {
  return rgbLuminance(hexToRgb(hex))
}

function contrastFromLuminance(lA: number, lB: number): number {
  const [sang, toi] = [lA, lB].sort((x, y) => y - x)
  return (sang + 0.05) / (toi + 0.05)
}

function contrast(a: string, b: string): number {
  return contrastFromLuminance(luminance(a), luminance(b))
}

/**
 * Trộn màu chữ (alpha) lên trên nền đặc — công thức "over" chuẩn theo từng
 * kênh RGB. Dùng để đo tương phản THẬT của chữ có `opacity`, vì `opacity`
 * làm tương phản tụt so với con số danh nghĩa của token màu.
 */
function composite(fgHex: string, bgHex: string, alpha: number): [number, number, number] {
  const fg = hexToRgb(fgHex)
  const bg = hexToRgb(bgHex)
  return fg.map((c, i) => alpha * c + (1 - alpha) * bg[i]) as [number, number, number]
}

describe('a11y — contrast của nút trong toast', () => {
  // `.toast button` tách thành hai class riêng
  // (`.toast-undo`, `.toast-close`) để gắn được `className` cho gate
  // legacyEditorRemoval.test.ts. Phép đo: nút trong toast
  // vẫn phải dùng token dành riêng cho nền tối, không phải --accent.
  it('.toast-undo/.toast-close dùng token dành riêng cho nền tối, không phải --accent', () => {
    // Không ép newline giữa hai selector: một lần đổi cách ngắt dòng của
    // formatter không được phép làm gate đỏ oan với thông báo "rule biến mất".
    const rule = /\.toast-undo\s*,\s*\.toast-close\s*\{([^}]*)\}/.exec(appCss)
    if (!rule) throw new Error('Không tìm thấy rule .toast-undo, .toast-close trong App.css')
    expect(rule[1]).toContain('var(--accent-on-dark)')
  })

  // `.toast-close` mờ đi ở trạng thái nghỉ (không hover) để không tranh chú ý
  // với message — nhưng opacity trộn màu chữ với nền nên tương phản THẬT thấp
  // hơn con số danh nghĩa của token. Test dưới đo đúng con số thật đó, không
  // chỉ đo token: nếu ai hạ opacity xuống một giá trị làm mờ quá ngưỡng, gate
  // này phải đỏ — khác với gate token thuần phía trên, vốn không biết gì về
  // opacity khai ở App.css.
  it('.toast-close ở trạng thái NGHỈ vẫn đạt WCAG AA (≥ 4,5:1) — tính cả opacity, không chỉ token', () => {
    const rule = /\.toast-close \{\s*opacity:\s*([\d.]+);?\s*\}/.exec(appCss)
    if (!rule) throw new Error('Không tìm thấy rule .toast-close { opacity: ... } trong App.css')
    const opacity = Number(rule[1])
    const nen = token('bg-chrome-dark')
    const composed = composite(token('accent-on-dark'), nen, opacity)
    const tiSo = contrastFromLuminance(rgbLuminance(composed), luminance(nen))
    expect(tiSo).toBeGreaterThanOrEqual(4.5)
  })

  // Nền toast là --bg-chrome-dark, CỐ ĐỊNH ở cả hai theme (xem comment "Chrome
  // sidebar cố định" trong index.css), nên chỉ cần một phép đo cho cả hai.
  it('màu chữ nút đạt WCAG AA (≥ 4,5:1) trên nền toast', () => {
    const tiSo = contrast(token('accent-on-dark'), token('bg-chrome-dark'))
    expect(tiSo).toBeGreaterThanOrEqual(4.5)
  })

  it('token --accent GIÁ TRỊ LIGHT không đạt trên nền đó (lý do tồn tại của token riêng — chỉ đúng ở light)', () => {
    expect(contrast(token('accent'), token('bg-chrome-dark'))).toBeLessThan(4.5)
  })

  // P4b: hai phép đo dưới đứng trên tiền đề "nền toast là --bg-chrome-dark" nhưng
  // KHÔNG ai khác assert tiền đề đó — đổi .toast{background} sang var(--bg)
  // làm contrast thật tụt ~2,5:1 mà suite vẫn xanh. Khóa tiền đề lại ở đây.
  it('nền .toast đúng là var(--bg-chrome-dark) — tiền đề của hai phép đo contrast', () => {
    const rule = /\.toast \{([^}]*)\}/.exec(appCss)
    if (!rule) throw new Error('Không tìm thấy rule .toast trong App.css')
    expect(rule[1]).toContain('background: var(--bg-chrome-dark)')
  })

  it('ở theme DARK, --accent (đã override) cũng đạt AA trên nền toast — nên không cần token thứ ba', () => {
    // Canary chống regex cắt sớm: nếu `tokenDark` âm thầm rơi về giá trị light
    // (khối @media không bắt được — vd formatter đưa dấu `}` lồng về cột 0),
    // phép đo dưới sẽ đo nhầm cặp light và test thành xanh giả. Hai giá trị
    // --accent light/dark hiện KHÁC nhau (#8a6d00 vs #e6c34a) nên bắt được.
    expect(tokenDark('accent')).not.toBe(token('accent'))
    expect(contrast(tokenDark('accent'), token('bg-chrome-dark'))).toBeGreaterThanOrEqual(4.5)
  })

  // Icon toast là glyph màu nền-tối trên đĩa tròn màu tone — cặp
  // (tone, nền chữ glyph) phải đạt AA cho text nhỏ. Màu #e5534b chỉ
  // 4,40:1 trên #202020 — dưới ngưỡng, nên tone error phải sáng hơn.
  it.each(['accent-on-dark', 'toast-tone-success', 'toast-tone-warn', 'toast-tone-error'])(
    'icon toast tone dùng --%s đạt ≥ 4,5:1 trên nền chữ glyph (--bg-chrome-dark)',
    (tone) => {
      expect(contrast(token(tone), token('bg-chrome-dark'))).toBeGreaterThanOrEqual(4.5)
    },
  )
})
