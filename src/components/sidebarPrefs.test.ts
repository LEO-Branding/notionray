import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  SIDEBAR_COLLAPSED_KEY,
  SIDEBAR_WIDTH_DEFAULT,
  SIDEBAR_WIDTH_KEY,
  SIDEBAR_WIDTH_MAX,
  SIDEBAR_WIDTH_MIN,
  clampSidebarWidth,
  effectiveSidebarMaxWidth,
  readSidebarCollapsed,
  readSidebarWidth,
  writeSidebarCollapsed,
  writeSidebarWidth,
  SIDEBAR_CATEGORY_KEY,
  readSidebarCategory,
  writeSidebarCategory,
} from './sidebarPrefs'

// WHY: giá trị đọc từ localStorage là input KHÔNG TIN ĐƯỢC (người dùng/extension
// sửa tay, bản cũ ghi format khác) — mọi đường đọc phải ra số hợp lệ trong
// [MIN, MAX], không bao giờ NaN lọt vào style width.
describe('sidebarPrefs', () => {
  beforeEach(() => {
    localStorage.removeItem(SIDEBAR_WIDTH_KEY)
    localStorage.removeItem(SIDEBAR_COLLAPSED_KEY)
  })

  it('clamp: kẹp trong [MIN, MAX], làm tròn, NaN/Infinity về default', () => {
    expect(clampSidebarWidth(100)).toBe(SIDEBAR_WIDTH_MIN)
    expect(clampSidebarWidth(9999)).toBe(SIDEBAR_WIDTH_MAX)
    expect(clampSidebarWidth(300.6)).toBe(301)
    expect(clampSidebarWidth(Number.NaN)).toBe(SIDEBAR_WIDTH_DEFAULT)
    expect(clampSidebarWidth(Number.POSITIVE_INFINITY)).toBe(SIDEBAR_WIDTH_DEFAULT)
  })

  it('clamp nhận trần tuỳ ý (trần hiệu dụng 45% viewport truyền từ ngoài)', () => {
    expect(clampSidebarWidth(500, 461)).toBe(461)
    expect(clampSidebarWidth(300, 461)).toBe(300)
  })

  it('effectiveSidebarMaxWidth: 45% viewport, kẹp [MIN, MAX], input rác về MAX', () => {
    expect(effectiveSidebarMaxWidth(1280)).toBe(576)
    expect(effectiveSidebarMaxWidth(1920)).toBe(864)
    // 45% của 2560 = 1152 > MAX ⇒ chạm trần tuyệt đối.
    expect(effectiveSidebarMaxWidth(2560)).toBe(SIDEBAR_WIDTH_MAX)
    // 45% của 500 = 225, vẫn trên sàn ⇒ KHÔNG bị kéo về MIN nữa (trước đây
    // 30% của 500 = 150 nên ca này từng trả MIN).
    expect(effectiveSidebarMaxWidth(500)).toBe(225)
    // Màn thật sự hẹp thì sàn mới thắng: 45% của 400 = 180 < MIN.
    expect(effectiveSidebarMaxWidth(400)).toBe(SIDEBAR_WIDTH_MIN)
    expect(effectiveSidebarMaxWidth(Number.NaN)).toBe(SIDEBAR_WIDTH_MAX)
  })

  it('read: thiếu key → default; giá trị rác → default; giá trị ngoài biên → kẹp', () => {
    expect(readSidebarWidth()).toBe(SIDEBAR_WIDTH_DEFAULT)
    localStorage.setItem(SIDEBAR_WIDTH_KEY, 'abc')
    expect(readSidebarWidth()).toBe(SIDEBAR_WIDTH_DEFAULT)
    localStorage.setItem(SIDEBAR_WIDTH_KEY, '50')
    expect(readSidebarWidth()).toBe(SIDEBAR_WIDTH_MIN)
  })

  it('write rồi read khứ hồi, có kẹp khi ghi', () => {
    writeSidebarWidth(333)
    expect(readSidebarWidth()).toBe(333)
    writeSidebarWidth(10_000)
    expect(readSidebarWidth()).toBe(SIDEBAR_WIDTH_MAX)
  })

  it('collapsed: mặc định false; write(true) → true; write(false) xoá key', () => {
    expect(readSidebarCollapsed()).toBe(false)
    writeSidebarCollapsed(true)
    expect(readSidebarCollapsed()).toBe(true)
    writeSidebarCollapsed(false)
    expect(readSidebarCollapsed()).toBe(false)
    expect(localStorage.getItem(SIDEBAR_COLLAPSED_KEY)).toBeNull()
  })
})

describe('sidebar category pref (tab đang chọn)', () => {
  beforeEach(() => localStorage.clear())

  it('mặc định null; write/read round-trip; write(null) gỡ key', () => {
    expect(readSidebarCategory()).toBeNull()
    writeSidebarCategory('cat-1')
    expect(localStorage.getItem(SIDEBAR_CATEGORY_KEY)).toBe('cat-1')
    expect(readSidebarCategory()).toBe('cat-1')
    writeSidebarCategory(null)
    expect(localStorage.getItem(SIDEBAR_CATEGORY_KEY)).toBeNull()
    expect(readSidebarCategory()).toBeNull()
  })

  it('localStorage ném → không vỡ, trả mặc định', () => {
    const spy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('bị chặn')
    })
    expect(readSidebarCategory()).toBeNull()
    spy.mockRestore()
    const spySet = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('đầy')
    })
    expect(() => writeSidebarCategory('x')).not.toThrow()
    spySet.mockRestore()
  })
})
