import { describe, expect, it } from 'vitest'
import { horizontalWheelDelta, type ScrollMetrics, type WheelLike } from './horizontalWheel'

// WHY: hàm này quyết định KHI NÀO được nuốt sự kiện lăn chuột. Nuốt sai một ca
// là hàng tab hoá cái bẫy giữa sidebar cuộn dọc — lỗi người dùng gặp ngay
// nhưng không test nào khác chạm tới, vì phần cuộn thật nằm trong effect DOM.
function wheel(over: Partial<WheelLike> = {}): WheelLike {
  return { deltaX: 0, deltaY: 100, deltaMode: 0, ctrlKey: false, ...over }
}

// Dải rộng 500, khung 200 → maxScrollLeft = 300.
function box(over: Partial<ScrollMetrics> = {}): ScrollMetrics {
  return { scrollLeft: 100, clientWidth: 200, scrollWidth: 500, ...over }
}

describe('horizontalWheelDelta', () => {
  it('lăn xuống ở giữa dải → cuộn sang phải đúng số px', () => {
    expect(horizontalWheelDelta(wheel({ deltaY: 100 }), box())).toBe(100)
  })

  it('lăn lên ở giữa dải → cuộn sang trái', () => {
    expect(horizontalWheelDelta(wheel({ deltaY: -100 }), box())).toBe(-100)
  })

  it('deltaMode = line (Firefox) quy đổi ra px, không cuộn 3px', () => {
    expect(horizontalWheelDelta(wheel({ deltaY: 3, deltaMode: 1 }), box())).toBe(48)
  })

  it('deltaMode = page quy đổi theo bề rộng khung', () => {
    expect(horizontalWheelDelta(wheel({ deltaY: 1, deltaMode: 2 }), box())).toBe(200)
  })

  it('Ctrl+lăn (zoom trình duyệt) → nhường', () => {
    expect(horizontalWheelDelta(wheel({ ctrlKey: true }), box())).toBeNull()
  })

  it('dải vừa khít (không cuộn ngang được) → nhường cho sidebar cuộn dọc', () => {
    expect(horizontalWheelDelta(wheel(), box({ scrollWidth: 200, scrollLeft: 0 }))).toBeNull()
  })

  it('trackpad cuộn ngang thật (|deltaX| > |deltaY|) → nhường cho trình duyệt', () => {
    expect(horizontalWheelDelta(wheel({ deltaX: 120, deltaY: 10 }), box())).toBeNull()
  })

  it('đã ở đầu dải mà lăn lên → nhường', () => {
    expect(horizontalWheelDelta(wheel({ deltaY: -100 }), box({ scrollLeft: 0 }))).toBeNull()
  })

  it('đã ở cuối dải mà lăn xuống → nhường', () => {
    expect(horizontalWheelDelta(wheel({ deltaY: 100 }), box({ scrollLeft: 300 }))).toBeNull()
  })

  it('ở đầu dải nhưng lăn xuống → vẫn cuộn (chỉ chặn đúng hướng đã hết đường)', () => {
    expect(horizontalWheelDelta(wheel({ deltaY: 100 }), box({ scrollLeft: 0 }))).toBe(100)
  })

  it('ở cuối dải nhưng lăn lên → vẫn cuộn', () => {
    expect(horizontalWheelDelta(wheel({ deltaY: -100 }), box({ scrollLeft: 300 }))).toBe(-100)
  })

  it('delta bằng 0 → nhường (không nuốt sự kiện rỗng)', () => {
    expect(horizontalWheelDelta(wheel({ deltaY: 0 }), box())).toBeNull()
  })
})
