// ResizeObserver giả cho jsdom. jsdom không có ResizeObserver và
// cũng không layout, nên một stub có `observe(){}` RỖNG không bao giờ chạy callback:
// mọi test dựa vào resize chỉ chứng minh được nhánh "đo một lần lúc mount". Xoá hẳn
// `ro.observe(el)` trong code sản phẩm mà không gate nào kêu — đúng lớp "test trông-như-phủ".
//
// Lớp này giữ danh sách phần tử đang quan sát và để test CHỦ ĐỘNG phát một lần
// đổi cỡ bằng `phatResize`.

interface BanGhi {
  el: Element
  goiLai: ResizeObserverCallback
  observer: ResizeObserver
}

const banGhi = new Set<BanGhi>()

export interface KichThuocGia {
  width: number
  height: number
}

class ResizeObserverGia implements ResizeObserver {
  private readonly goiLai: ResizeObserverCallback
  constructor(goiLai: ResizeObserverCallback) {
    this.goiLai = goiLai
  }
  observe(el: Element) {
    // Trùng phần tử thì ResizeObserver thật thay bản ghi cũ, không nhân đôi.
    for (const b of banGhi) if (b.observer === this && b.el === el) return
    banGhi.add({ el, goiLai: this.goiLai, observer: this })
  }
  unobserve(el: Element) {
    for (const b of [...banGhi]) if (b.observer === this && b.el === el) banGhi.delete(b)
  }
  disconnect() {
    for (const b of [...banGhi]) if (b.observer === this) banGhi.delete(b)
  }
}

/** Cài vô điều kiện, KHÔNG `if (typeof ResizeObserver === 'undefined')`: một
 *  môi trường bỗng có ResizeObserver "thật" (vẫn không layout được trong
 *  jsdom) sẽ nuốt mọi `phatResize` im lặng và đưa ta về đúng chỗ cũ. */
export function caiResizeObserverGia() {
  globalThis.ResizeObserver = ResizeObserverGia as unknown as typeof ResizeObserver
}

/** Quên gỡ giữa các test là bản ghi của component đã unmount còn sống và nhận
 *  `phatResize` của test sau. setup.ts gọi sau mỗi test. */
export function donResizeObserverGia() {
  banGhi.clear()
}

/** Phát một lần đổi cỡ cho `el`: đặt luôn `clientWidth`/`clientHeight` (jsdom
 *  không layout nên hai thuộc tính này luôn 0, mà code sản phẩm thường đọc
 *  thẳng chúng trong callback) rồi gọi mọi observer đang quan sát `el`.
 *  Bọc trong `act()` ở phía test: callback thường gọi setState. */
export function phatResize(el: Element, kichThuoc: KichThuocGia) {
  Object.defineProperty(el, 'clientWidth', { configurable: true, value: kichThuoc.width })
  Object.defineProperty(el, 'clientHeight', { configurable: true, value: kichThuoc.height })
  const contentRect = {
    x: 0,
    y: 0,
    top: 0,
    left: 0,
    right: kichThuoc.width,
    bottom: kichThuoc.height,
    width: kichThuoc.width,
    height: kichThuoc.height,
    toJSON: () => ({}),
  } satisfies DOMRectReadOnly
  const kichThuocHop = [{ inlineSize: kichThuoc.width, blockSize: kichThuoc.height }]
  // Không im lặng khi không ai quan sát `el`: helper này tồn tại để test resize
  // CÓ THỂ fail, mà "phát vào chỗ trống" lại đúng là cách một ca test tưởng
  // mình đo resize trong khi không chạm gì.
  if (![...banGhi].some((b) => b.el === el))
    throw new Error('phatResize: phần tử chưa được ResizeObserver nào quan sát — kiểm lại phần tử truyền vào hoặc thời điểm gọi.')
  for (const b of [...banGhi]) {
    if (b.el !== el) continue
    const entry: ResizeObserverEntry = {
      target: el,
      contentRect,
      borderBoxSize: kichThuocHop,
      contentBoxSize: kichThuocHop,
      devicePixelContentBoxSize: kichThuocHop,
    }
    b.goiLai([entry], b.observer)
  }
}
