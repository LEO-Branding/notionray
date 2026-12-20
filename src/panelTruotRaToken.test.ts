import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

// WHY: thời gian panel phải trượt ra sống ở HAI nơi phải khớp — hằng
// `THOI_GIAN_TRUOT_RA_MS` trong Main.tsx (timer gỡ panel khỏi cây) và token
// `--motion-base` trong index.css (độ dài keyframes `lich-su-panel-out`).
// Timer ngắn hơn token: panel bị gỡ giữa chừng hoạt ảnh, nhảy cụt. Timer dài
// hơn nhiều: panel đã khuất mà vẫn chiếm slot, bấm lại thành "mở lại" thay vì
// mở mới. Main không nghe `animationend` (jsdom/tab ẩn không bắn) nên không
// gì khác giữ hai số này với nhau.
const SRC_DIR = path.dirname(fileURLToPath(import.meta.url))
const doc = (f: string) => readFileSync(path.join(SRC_DIR, f), 'utf8')

describe('thời gian trượt ra của panel phải: hằng TS khớp token CSS', () => {
  it('THOI_GIAN_TRUOT_RA_MS = --motion-base + dư nhỏ (0–50ms)', () => {
    const ts = /const THOI_GIAN_TRUOT_RA_MS = (\d+)/.exec(doc('components/Main.tsx'))
    expect(ts, 'không tìm thấy THOI_GIAN_TRUOT_RA_MS trong Main.tsx').not.toBeNull()
    const css = /--motion-base:\s*(\d+)ms/.exec(doc('index.css'))
    expect(css, 'không tìm thấy --motion-base trong index.css').not.toBeNull()
    const timer = Number((ts as RegExpExecArray)[1])
    const token = Number((css as RegExpExecArray)[1])
    expect(timer).toBeGreaterThanOrEqual(token)
    expect(timer).toBeLessThanOrEqual(token + 50)
  })
})
