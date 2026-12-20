import { describe, expect, it } from 'vitest'
import { docKhoang, docThoiGianMs } from './thoiGian'

describe('thoiGian', () => {
  it.each([
    ['00:04.2', 4200], ['00:04', 4000], ['1:02:03.5', 3723500], ['12:59', 779000],
    ['4.2', null], ['aa:bb', null], ['00:60', null], ['', null],
  ])('docThoiGianMs(%s) = %s', (s, ms) => expect(docThoiGianMs(s)).toBe(ms))
  it('docKhoang nhận – lẫn -, từ chối kết thúc ≤ bắt đầu', () => {
    expect(docKhoang('00:00.0–00:04.2')).toEqual({ batDauMs: 0, ketThucMs: 4200 })
    expect(docKhoang('00:00 - 00:04')).toEqual({ batDauMs: 0, ketThucMs: 4000 })
    expect(docKhoang('00:05–00:04')).toBeNull()
    expect(docKhoang('00:05')).toBeNull()
  })
})
