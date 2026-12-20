import { describe, expect, it, vi } from 'vitest'
import { donResizeObserverGia, phatResize } from './resizeObserverGia'

// WHY: bản giả này sinh ra ĐÚNG VÌ stub cũ rỗng làm mọi test resize toàn repo
// không thể fail. Nó là hạ tầng dùng chung, nên bản thân nó phải có ca đối
// chứng — nếu không lại rơi vào chính cái bẫy nó đi vá (nếp rút ra ở gate
// regex của đồ thị). Đã đo trước khi viết file này: biến `disconnect()` thành
// no-op không làm ca nào đỏ.
// setup.ts đã cài lớp giả lên globalThis, nên ở đây dùng `new ResizeObserver`
// đúng như code sản phẩm.

const phanTu = () => document.createElement('div')

describe('ResizeObserver giả', () => {
  it('observe rồi phát → callback chạy một lần với đúng kích thước', () => {
    const goiLai = vi.fn()
    const el = phanTu()
    new ResizeObserver(goiLai).observe(el)
    phatResize(el, { width: 800, height: 600 })
    expect(goiLai).toHaveBeenCalledTimes(1)
    const [entries] = goiLai.mock.calls[0] as [ResizeObserverEntry[]]
    expect(entries[0].target).toBe(el)
    expect(entries[0].contentRect.width).toBe(800)
    // clientWidth/clientHeight là thứ code sản phẩm đọc trong callback (jsdom
    // không layout nên mặc định luôn 0).
    expect(el.clientWidth).toBe(800)
    expect(el.clientHeight).toBe(600)
  })
  it('observe hai lần cùng phần tử → vẫn chỉ một lần gọi (không nhân đôi như ResizeObserver thật)', () => {
    const goiLai = vi.fn()
    const el = phanTu()
    const ro = new ResizeObserver(goiLai)
    ro.observe(el)
    ro.observe(el)
    phatResize(el, { width: 10, height: 10 })
    expect(goiLai).toHaveBeenCalledTimes(1)
  })
  it('hai observer khác nhau trên cùng phần tử → cả hai đều nhận', () => {
    const a = vi.fn()
    const b = vi.fn()
    const el = phanTu()
    new ResizeObserver(a).observe(el)
    new ResizeObserver(b).observe(el)
    phatResize(el, { width: 10, height: 10 })
    expect(a).toHaveBeenCalledTimes(1)
    expect(b).toHaveBeenCalledTimes(1)
  })
  it('unobserve và disconnect đều gỡ hẳn — phát sau đó không gọi ai', () => {
    const daGo = vi.fn()
    const daNgat = vi.fn()
    const el = phanTu()
    const ro1 = new ResizeObserver(daGo)
    const ro2 = new ResizeObserver(daNgat)
    ro1.observe(el)
    ro2.observe(el)
    ro1.unobserve(el)
    ro2.disconnect()
    expect(() => phatResize(el, { width: 10, height: 10 })).toThrow()
    expect(daGo).not.toHaveBeenCalled()
    expect(daNgat).not.toHaveBeenCalled()
  })
  it('phát cho phần tử KHÔNG được quan sát → NÉM lỗi, không im lặng chạy tiếp', () => {
    const goiLai = vi.fn()
    new ResizeObserver(goiLai).observe(phanTu())
    expect(() => phatResize(phanTu(), { width: 10, height: 10 })).toThrow(/chưa được ResizeObserver nào quan sát/)
    expect(goiLai).not.toHaveBeenCalled()
  })
  it('donResizeObserverGia gỡ mọi bản ghi — component của test trước không nhận phát của test sau', () => {
    const goiLai = vi.fn()
    const el = phanTu()
    new ResizeObserver(goiLai).observe(el)
    donResizeObserverGia()
    expect(() => phatResize(el, { width: 10, height: 10 })).toThrow()
    expect(goiLai).not.toHaveBeenCalled()
  })
})
