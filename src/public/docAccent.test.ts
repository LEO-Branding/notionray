import { describe, expect, it } from 'vitest'
import { laMauHopLe } from './docAccent'

// `chuanHoaAccent` KHÔNG còn ở đây: nó đã tách sang `docAccentChuanHoa.ts` để
// khỏi lọt vào chunk tải-ngay của trang công khai, và test của nó đi theo sang
// `docAccentChuanHoa.test.ts`.

describe('laMauHopLe', () => {
  it('nhận đúng dạng #rrggbb, kể cả chữ hoa', () => {
    expect(laMauHopLe('#002471')).toBe(true)
    expect(laMauHopLe('#00AB3F')).toBe(true)
  })

  it('từ chối dạng rút gọn, thiếu #, ký tự lạ, và chuỗi rỗng', () => {
    // Giá trị này đi thẳng vào thuộc tính style của trang công khai — chỉ nhận
    // đúng một dạng, không đoán ý.
    expect(laMauHopLe('#fff')).toBe(false)
    expect(laMauHopLe('002471')).toBe(false)
    expect(laMauHopLe('#00247g')).toBe(false)
    expect(laMauHopLe('')).toBe(false)
    expect(laMauHopLe('red; background:url(x)')).toBe(false)
  })
})
