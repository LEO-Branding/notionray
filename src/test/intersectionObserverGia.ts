// IntersectionObserver giả cho jsdom, cùng lý do và cùng khuôn `resizeObserverGia.ts`:
// jsdom không có API này và không layout, nên một stub `observe(){}` rỗng sẽ để
// mọi hành vi "ra khỏi màn hình" trong code sản phẩm bị xoá mà không gate nào
// kêu. Bản giả giữ danh sách phần tử đang quan sát; test CHỦ ĐỘNG phát một lần
// giao cắt bằng `phatGiaoCat(el, thay)`.

interface BanGhi {
  el: Element
  goiLai: IntersectionObserverCallback
  observer: IntersectionObserver
}

const banGhi = new Set<BanGhi>()

class IntersectionObserverGia implements IntersectionObserver {
  readonly root: Element | Document | null = null
  readonly rootMargin = '0px'
  readonly scrollMargin = '0px'
  readonly thresholds: ReadonlyArray<number> = [0]
  private readonly goiLai: IntersectionObserverCallback
  constructor(goiLai: IntersectionObserverCallback) {
    this.goiLai = goiLai
  }
  observe(el: Element) {
    for (const b of banGhi) if (b.observer === this && b.el === el) return
    banGhi.add({ el, goiLai: this.goiLai, observer: this })
  }
  unobserve(el: Element) {
    for (const b of banGhi) if (b.observer === this && b.el === el) banGhi.delete(b)
  }
  disconnect() {
    for (const b of banGhi) if (b.observer === this) banGhi.delete(b)
  }
  takeRecords(): IntersectionObserverEntry[] {
    return []
  }
}

/**
 * Cài lên `globalThis`. KHÔNG gọi từ `setup.ts`: `PublicToc.test.tsx` khẳng định
 * jsdom vắng API này để chạy nhánh phòng thủ. Mỗi file test cần thì gọi trong
 * `beforeEach` và `goIntersectionObserverGia` trong `afterEach`.
 */
export function caiIntersectionObserverGia(): void {
  globalThis.IntersectionObserver = IntersectionObserverGia as unknown as typeof IntersectionObserver
}

export function goIntersectionObserverGia(): void {
  banGhi.clear()
  delete (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver
}

/** Phần tử `el` có đang được quan sát bởi observer nào không. */
export function dangQuanSatGiaoCat(el: Element): boolean {
  for (const b of banGhi) if (b.el === el) return true
  return false
}

/** Phát một lần giao cắt cho mọi observer đang quan sát `el`. */
export function phatGiaoCat(el: Element, thay: boolean): void {
  // Không im lặng khi không ai quan sát `el` — cùng lý do `phatResize`: "phát
  // vào chỗ trống" là đúng cách một ca test tưởng mình đo trong khi không chạm gì.
  if (!dangQuanSatGiaoCat(el))
    throw new Error('phatGiaoCat: phần tử chưa được IntersectionObserver nào quan sát — kiểm lại phần tử truyền vào hoặc thời điểm gọi.')
  for (const b of banGhi) {
    if (b.el !== el) continue
    const entry = {
      target: el,
      isIntersecting: thay,
      intersectionRatio: thay ? 1 : 0,
      boundingClientRect: el.getBoundingClientRect(),
      intersectionRect: el.getBoundingClientRect(),
      rootBounds: null,
      time: 0,
    } as IntersectionObserverEntry
    b.goiLai([entry], b.observer)
  }
}
