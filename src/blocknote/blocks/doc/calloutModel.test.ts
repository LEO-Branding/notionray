import { describe, expect, it } from 'vitest'
import { chuanHoaTone, TONES } from './calloutModel'

describe('chuanHoaTone', () => {
  it('giữ nguyên ba sắc thái hợp lệ', () => {
    expect(chuanHoaTone('info')).toBe('info')
    expect(chuanHoaTone('ok')).toBe('ok')
    expect(chuanHoaTone('warn')).toBe('warn')
  })

  it.each([undefined, null, '', 'INFO', 'error', 42, {}, []])(
    'giá trị hỏng %p về mặc định "info", KHÔNG ném',
    (input) => {
      expect(chuanHoaTone(input)).toBe('info')
    },
  )

  it('TONES liệt kê đủ ba sắc thái theo đúng thứ tự hiện ra trong block', () => {
    expect(TONES.map((t) => t.id)).toEqual(['info', 'ok', 'warn'])
  })

  it('mỗi sắc thái có một nhãn tiếng Việt RIÊNG', () => {
    // Hai sắc thái trùng nhãn thì ba nút trong block không phân biệt được bằng
    // accessible name — và đó là cách duy nhất người dùng bàn phím chọn chúng.
    expect(new Set(TONES.map((t) => t.nhan)).size).toBe(TONES.length)
  })

  it('mọi id trong TONES đều được chuanHoaTone công nhận', () => {
    // Chống trôi lệch giữa hai vế: thêm một sắc thái vào TONES mà quên nới
    // `chuanHoaTone` thì nút đó bấm vào không có tác dụng gì, im lặng.
    for (const t of TONES) expect(chuanHoaTone(t.id)).toBe(t.id)
  })
})
