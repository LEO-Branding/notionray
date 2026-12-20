import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

// Lớp 3: sidebar đổi theo theme nên gate này mở rộng — 4 trạng thái phải phân
// biệt NHAU ở cả hai theme, VÀ chấm phải đọc được TRÊN NỀN sidebar của từng
// theme (WCAG 1.4.11 non-text ≥ 3:1). Kèm nợ L2: khoá kiểu vẽ 'no-key'.
const SRC_DIR = path.dirname(fileURLToPath(import.meta.url))
const indexCss = readFileSync(path.join(SRC_DIR, 'index.css'), 'utf8')
const appCss = readFileSync(path.join(SRC_DIR, 'App.css'), 'utf8')

/** Hex của token ở khối `:root` (bản LIGHT — khai báo đầu tiên). */
function tokenLight(name: string): string {
  const match = new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`).exec(indexCss)
  if (!match) throw new Error(`Không tìm thấy token --${name} trong index.css`)
  return match[1]
}
/** Hex của token trong khối @media dark; không bị override thì rơi về bản light. */
function tokenDark(name: string): string {
  const mediaBlock = /@media \(prefers-color-scheme: dark\) \{[\s\S]*?\n\}/.exec(indexCss)?.[0] ?? ''
  const match = new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`).exec(mediaBlock)
  return match ? match[1] : tokenLight(name)
}

function hexToRgb(hex: string): [number, number, number] {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number]
}
function luminance(hex: string): number {
  const kenh = hexToRgb(hex)
    .map((v) => v / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * kenh[0] + 0.7152 * kenh[1] + 0.0722 * kenh[2]
}
function contrast(a: string, b: string): number {
  const [sang, toi] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (sang + 0.05) / (toi + 0.05)
}

/** Tên token trong `background: var(--xxx);` của một rule CSS đơn. */
function backgroundToken(css: string, selector: string): string {
  const escaped = selector.replace(/[.[\]'*]/g, (c) => `\\${c}`)
  const rule = new RegExp(`${escaped}\\s*\\{([^}]*)\\}`).exec(css)
  if (!rule) throw new Error(`Không tìm thấy rule ${selector} trong CSS`)
  const bg = /background:\s*var\(--([\w-]+)\)/.exec(rule[1])
  if (!bg) throw new Error(`Rule ${selector} không có background: var(--...)`)
  return bg[1]
}
/** Thân rule (dùng cho assertion box-shadow của no-key). */
function ruleBody(css: string, selector: string): string {
  const escaped = selector.replace(/[.[\]'*:]/g, (c) => `\\${c}`)
  const rule = new RegExp(`${escaped}\\s*\\{([^}]*)\\}`).exec(css)
  if (!rule) throw new Error(`Không tìm thấy rule ${selector} trong CSS`)
  return rule[1]
}

const THEMES: Array<[string, (n: string) => string]> = [
  ['light', tokenLight],
  ['dark', tokenDark],
]
// Ngưỡng phân biệt giữa hai trạng thái — giữ từ bản gate cũ (lỗi thật đo 1,14).
const NGUONG_PHAN_BIET = 1.6
// WCAG 1.4.11 non-text: đối tượng đồ hoạ (chấm) trên nền liền kề.
const NGUONG_TREN_NEN = 3

describe('sync — connecting và disconnected phân biệt được, CẢ HAI theme', () => {
  it.each([
    ['.sync-dot', "[data-status='connecting']", "[data-status='disconnected']"],
    ['.sync-status', "[data-status='connecting']::before", "[data-status='disconnected']::before"],
  ])('%s', (base, cSuffix, dSuffix) => {
    const tokenConnecting = backgroundToken(appCss, `${base}${cSuffix}`)
    const tokenDisconnected = backgroundToken(appCss, `${base}${dSuffix}`)
    expect(tokenDisconnected).not.toBe(tokenConnecting)
    for (const [ten, t] of THEMES) {
      expect(
        contrast(t(tokenConnecting), t(tokenDisconnected)),
        `theme ${ten}: ${tokenConnecting} vs ${tokenDisconnected}`,
      ).toBeGreaterThanOrEqual(NGUONG_PHAN_BIET)
    }
  })
})

describe('sync — chấm đọc được TRÊN NỀN sidebar của từng theme', () => {
  // Đọc TÊN TOKEN thật từ App.css cho từng trạng thái dot thay vì hardcode
  // danh sách rời ('status-ok', 'status-err', 'accent') — danh sách cũ tách
  // khỏi CSS nên đổi token của 'connected' (vd sang --border) không gate nào
  // đỏ. Nay danh sách tự bám CSS: đổi token của BẤT KỲ trạng thái nào cũng
  // kéo theo tên token được đo đổi theo. no-key là viền, đo riêng bên dưới.
  it.each(['connected', 'connecting', 'disconnected', 'unauthorized'])(
    "[data-status='%s'] vs --bg-sidebar ≥ 3:1 cả hai theme",
    (trangThai) => {
      const tenToken = backgroundToken(appCss, `.sync-dot[data-status='${trangThai}']`)
      for (const [ten, t] of THEMES) {
        expect(contrast(t(tenToken), t('bg-sidebar')), `theme ${ten}: --${tenToken}`).toBeGreaterThanOrEqual(
          NGUONG_TREN_NEN,
        )
      }
    },
  )
})

describe("sync — 'no-key' vẽ viền rỗng bằng MÀU CHỮ (nợ gate L2, đã regress thật ở ac9ce94)", () => {
  it.each([".sync-dot[data-status='no-key']", ".sync-status[data-status='no-key']::before"])(
    '%s dùng inset shadow với --text-sidebar-secondary',
    (selector) => {
      const body = ruleBody(appCss, selector)
      expect(body).toMatch(/box-shadow:\s*inset[^;]*var\(--text-sidebar-secondary\)/)
      expect(body).toContain('background: transparent')
    },
  )
})
