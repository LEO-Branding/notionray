import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  SIDEBAR_MAX_VIEWPORT_RATIO,
  SIDEBAR_WIDTH_MAX,
} from './components/sidebarPrefs'

// WHY: trần sidebar sống ở HAI nơi phải khớp — hằng số TS (dùng cho clamp và
// aria-valuemax của tay kéo) và hàng rào `Nvw` viết tay trong rule `.sidebar`
// của App.css. Lệch nhau thì JS cho kéo tới 864px còn CSS kẹp ở 576px: tay kéo
// báo một đằng, khung hiện một nẻo, và không test nào khác chạm tới cặp này.
const cssPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), './App.css')
const css = readFileSync(cssPath, 'utf8')

describe('trần bề rộng sidebar: CSS khớp hằng số TS', () => {
  it('hàng rào vw trong rule .sidebar khớp SIDEBAR_MAX_VIEWPORT_RATIO', () => {
    const m = /min\(var\(--sidebar-width[^)]*\),\s*(\d+(?:\.\d+)?)vw\)/.exec(css)
    expect(m, 'không tìm thấy min(var(--sidebar-width…), Nvw) trong App.css').not.toBeNull()
    expect(Number((m as RegExpExecArray)[1]) / 100).toBe(SIDEBAR_MAX_VIEWPORT_RATIO)
  })

  it('trần tuyệt đối là 900px', () => {
    expect(SIDEBAR_WIDTH_MAX).toBe(900)
  })
})
