import { describe, expect, it } from 'vitest'
import { trang429Html } from './trang429.js'

describe('trang 429', () => {
  it('là HTML đủ khung, có tiếng Việt đúng dấu', () => {
    const html = trang429Html(45)
    expect(html).toContain('<!doctype html>')
    expect(html).toContain('lang="vi"')
    expect(html).toContain('Đang có quá nhiều lượt xem')
  })

  it('nói rõ chờ bao lâu', () => {
    expect(trang429Html(45)).toContain('45')
  })

  it('không nhúng tài nguyên ngoài — trang này phải sống cả khi CDN chết', () => {
    const html = trang429Html(10)
    expect(html).not.toMatch(/<script/i)
    expect(html).not.toMatch(/https?:\/\//i)
  })

  it('số giây không hữu hạn rơi về mốc mặc định thay vì in ra NaN', () => {
    const html = trang429Html(Number.NaN)
    expect(html).not.toContain('NaN')
    expect(html).toContain('60')
  })

  it('làm tròn LÊN và không bao giờ nhỏ hơn 1 giây', () => {
    expect(trang429Html(0.2)).toContain('1 giây')
    expect(trang429Html(12.1)).toContain('13 giây')
  })

  it('không cho robot lập chỉ mục trang lỗi tạm thời', () => {
    expect(trang429Html(30)).toContain('name="robots"')
  })

  it('en: lang, tiêu đề, câu tiếng Anh', () => {
    const html = trang429Html(45, 'en')
    expect(html).toContain('lang="en"')
    expect(html).toContain('<title>Too many visitors right now</title>')
    expect(html).toContain('Try again in about 45 seconds.')
    expect(html).not.toMatch(/[ăâđêôơưáàạảãéèẹẻẽíìịỉĩóòọỏõúùụủũýỳỵỷỹ]/i)
  })

  it('en: số ít cho 1 giây', () => {
    expect(trang429Html(0.2, 'en')).toContain('about 1 second.')
  })

  it('en: số không hữu hạn rơi về 60', () => {
    expect(trang429Html(Number.NaN, 'en')).toContain('60 seconds')
  })
})
