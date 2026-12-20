import { describe, expect, it } from 'vitest'
import { docSlugFromPath, duongDanCongKhai } from './publicSlug'

describe('docSlugFromPath', () => {
  it('lấy slug từ /p/<slug>', () => {
    expect(docSlugFromPath('/p/ghi-chu-hop')).toEqual({ slug: 'ghi-chu-hop', pageId: null })
  })
  it('chấp nhận dấu / ở cuối', () => {
    expect(docSlugFromPath('/p/ghi-chu/')).toEqual({ slug: 'ghi-chu', pageId: null })
  })
  it('giải mã percent-encoding', () => {
    expect(docSlugFromPath('/p/ghi%2Dchu')).toEqual({ slug: 'ghi-chu', pageId: null })
  })
  // ĐẢO hành vi cũ: trước đây '/p/a/b' trả null vì một link chỉ trỏ đúng một
  // trang. Từ khi công khai theo cây, segment thứ hai là id trang con.
  it('lấy cả pageId từ /p/<slug>/<pageId>', () => {
    expect(docSlugFromPath('/p/so-tay/con-1')).toEqual({ slug: 'so-tay', pageId: 'con-1' })
  })
  it('chấp nhận dấu / ở cuối dạng hai segment', () => {
    expect(docSlugFromPath('/p/so-tay/con-1/')).toEqual({ slug: 'so-tay', pageId: 'con-1' })
  })
  it('đường dẫn khác trả null', () => {
    expect(docSlugFromPath('/')).toBeNull()
    expect(docSlugFromPath('/p/')).toBeNull()
    expect(docSlugFromPath('/p/a/b/c')).toBeNull()
  })
})

describe('duongDanCongKhai', () => {
  it('trang gắn slug đi thẳng /p/<slug>', () => {
    expect(duongDanCongKhai('ghi-chu-hop')).toBe('/p/ghi-chu-hop')
  })
  it('trang con đi qua /p/<slug>/<pageId>', () => {
    expect(duongDanCongKhai('so-tay', 'con-1')).toBe('/p/so-tay/con-1')
  })
  // Đây là lý do hai chiều phải ở chung một file: nối chuỗi tại chỗ thì một ký
  // tự `/` trong id đủ đẻ ra segment thứ ba, và `docSlugFromPath` trả null —
  // link chết mà không ai báo.
  it('encode để mọi giá trị đi thẳng về được qua docSlugFromPath', () => {
    for (const [slug, pageId] of [
      ['ghi chú', 'con/1'],
      ['a?b', 'c#d'],
      ['sổ-tay', 'trang mới'],
    ]) {
      expect(docSlugFromPath(duongDanCongKhai(slug, pageId))).toEqual({ slug, pageId })
    }
  })
})
