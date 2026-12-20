import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { caiIntersectionObserverGia, dangQuanSatGiaoCat, goIntersectionObserverGia, phatGiaoCat } from './intersectionObserverGia'

beforeEach(caiIntersectionObserverGia)
afterEach(goIntersectionObserverGia)

// Cùng lý do `resizeObserverGia.test.ts`: hạ tầng dùng chung phải có ca đối
// chứng, nếu không một `disconnect()` no-op sẽ không làm ca nào đỏ.
describe('IntersectionObserver giả', () => {
  it('observe rồi phát → callback nhận entry đúng phần tử và isIntersecting', () => {
    const goiLai = vi.fn()
    const el = document.createElement('div')
    new IntersectionObserver(goiLai).observe(el)
    phatGiaoCat(el, false)
    expect(goiLai).toHaveBeenCalledTimes(1)
    const [entries] = goiLai.mock.calls[0] as [IntersectionObserverEntry[]]
    expect(entries[0].target).toBe(el)
    expect(entries[0].isIntersecting).toBe(false)
  })

  it('phát vào phần tử không ai quan sát → ném (test tưởng mình đo mà không chạm gì)', () => {
    const el = document.createElement('div')
    expect(() => phatGiaoCat(el, true)).toThrow(/chưa được IntersectionObserver nào quan sát/)
  })

  it('disconnect → không còn quan sát, phát ném', () => {
    const goiLai = vi.fn()
    const el = document.createElement('div')
    const io = new IntersectionObserver(goiLai)
    io.observe(el)
    expect(dangQuanSatGiaoCat(el)).toBe(true)
    io.disconnect()
    expect(dangQuanSatGiaoCat(el)).toBe(false)
    expect(() => phatGiaoCat(el, true)).toThrow()
    expect(goiLai).not.toHaveBeenCalled()
  })

  it('unobserve → chỉ phần tử đó rời danh sách, phần tử khác của cùng observer vẫn nhận', () => {
    const goiLai = vi.fn()
    const a = document.createElement('div')
    const b = document.createElement('div')
    const io = new IntersectionObserver(goiLai)
    io.observe(a)
    io.observe(b)
    io.unobserve(a)
    expect(dangQuanSatGiaoCat(a)).toBe(false)
    phatGiaoCat(b, true)
    expect(goiLai).toHaveBeenCalledTimes(1)
  })

  it('observe cùng phần tử hai lần → callback vẫn chỉ một lần; hai observer khác nhau → mỗi bên một lần', () => {
    const goiLai1 = vi.fn()
    const goiLai2 = vi.fn()
    const el = document.createElement('div')
    const io1 = new IntersectionObserver(goiLai1)
    io1.observe(el)
    io1.observe(el)
    new IntersectionObserver(goiLai2).observe(el)
    phatGiaoCat(el, true)
    expect(goiLai1).toHaveBeenCalledTimes(1)
    expect(goiLai2).toHaveBeenCalledTimes(1)
  })

  it('phát cho phần tử này không chạm observer của phần tử khác', () => {
    const goiLai = vi.fn()
    const a = document.createElement('div')
    const b = document.createElement('div')
    new IntersectionObserver(goiLai).observe(a)
    new IntersectionObserver(vi.fn()).observe(b)
    phatGiaoCat(b, true)
    expect(goiLai).not.toHaveBeenCalled()
  })
})
