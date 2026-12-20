import { afterEach, describe, expect, it, vi } from 'vitest'
import { chonNgonNgu, luuNgonNgu, urlVoiNgonNgu } from './ngonNgu'

afterEach(() => vi.restoreAllMocks())

describe('chonNgonNgu', () => {
  it('trình duyệt chỉ có en → en', () => {
    expect(chonNgonNgu({ luu: null, search: '', languages: ['en-US'] })).toBe('en')
  })
  it('mục vi ở vị trí bất kỳ trong navigator.languages → vi', () => {
    expect(chonNgonNgu({ luu: null, search: '', languages: ['en-US', 'vi'] })).toBe('vi')
  })
  it('?lang=vi thắng trình duyệt', () => {
    expect(chonNgonNgu({ luu: null, search: '?lang=vi', languages: ['en-US'] })).toBe('vi')
  })
  it('localStorage thắng ?lang= và trình duyệt', () => {
    expect(chonNgonNgu({ luu: 'en', search: '?lang=vi', languages: ['vi-VN'] })).toBe('en')
  })
  it('giá trị lạ ở mọi nguồn bị bỏ qua → en', () => {
    expect(chonNgonNgu({ luu: 'xx', search: '?lang=fr', languages: [] })).toBe('en')
  })
  it('localStorage lạ rơi xuống nguồn kế', () => {
    expect(chonNgonNgu({ luu: 'xx', search: '?lang=vi', languages: [] })).toBe('vi')
  })
  it('getItem ném (Safari private) → không ném, chọn theo trình duyệt', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['vi-VN'])
    expect(() => chonNgonNgu()).not.toThrow()
    expect(chonNgonNgu()).toBe('vi')
  })
  it('luuNgonNgu nuốt lỗi khi setItem ném', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    expect(() => luuNgonNgu('vi')).not.toThrow()
    expect(luuNgonNgu('vi')).toBe(false)
  })
  it('setItem ném vì storage đầy mà getItem vẫn đọc được → gỡ giá trị cũ để ?lang= thắng', () => {
    localStorage.setItem('notion-test:lang', 'vi')
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError')
    })
    expect(luuNgonNgu('en')).toBe(false)
    expect(chonNgonNgu({ search: '?lang=en', languages: ['vi-VN'] })).toBe('en')
    localStorage.removeItem('notion-test:lang')
  })
  it('urlVoiNgonNgu đặt lang, giữ tham số khác và hash, thay lang cũ', () => {
    expect(urlVoiNgonNgu('http://x.test/a?b=1&lang=vi#h', 'en')).toBe('http://x.test/a?b=1&lang=en#h')
  })
  it('luuNgonNgu ghi đúng khoá', () => {
    expect(luuNgonNgu('vi')).toBe(true)
    expect(localStorage.getItem('notion-test:lang')).toBe('vi')
    localStorage.removeItem('notion-test:lang')
  })
})
