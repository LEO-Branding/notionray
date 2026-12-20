import { describe, expect, it } from 'vitest'
import { ACCENT_MAC_DINH } from './docAccent'
import { chuanHoaAccent } from './docAccentChuanHoa'

/** Tương phản WCAG giữa một màu và nền trắng — chép công thức để test không
 *  dùng chung implementation với thứ nó đang kiểm. */
function tuongPhanVoiTrang(hex: string): number {
  const kenh = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })
  const L = 0.2126 * kenh[0] + 0.7152 * kenh[1] + 0.0722 * kenh[2]
  return 1.05 / (L + 0.05)
}

describe('chuanHoaAccent', () => {
  it('màu mặc định đã đạt tương phản → giữ nguyên, không báo đã chỉnh', () => {
    expect(chuanHoaAccent(ACCENT_MAC_DINH)).toEqual({ mau: ACCENT_MAC_DINH, daChinh: false })
  })

  it('chấp nhận chữ hoa và trả về dạng thường để so sánh nhất quán', () => {
    // Màu phải CÓ chữ cái trong mã. `#002471` toàn chữ số nên `.toUpperCase()`
    // trên nó là no-op — ca kiểm sẽ xanh kể cả khi hàm quên hạ chữ.
    expect(chuanHoaAccent('#b42318'.toUpperCase())).toEqual({ mau: '#b42318', daChinh: false })
  })

  it('màu quá sáng bị làm sẫm tới khi đạt 4.5:1 với nền trắng', () => {
    const kq = chuanHoaAccent('#ffee00')
    expect(kq).not.toBeNull()
    expect(kq?.daChinh).toBe(true)
    expect(tuongPhanVoiTrang(kq?.mau ?? '#ffffff')).toBeGreaterThanOrEqual(4.5)
  })

  it('trắng tinh vẫn ra một màu đọc được chứ không rơi vào vòng lặp vô tận', () => {
    const kq = chuanHoaAccent('#ffffff')
    expect(kq).not.toBeNull()
    expect(tuongPhanVoiTrang(kq?.mau ?? '#ffffff')).toBeGreaterThanOrEqual(4.5)
  })

  it('đầu vào không hợp lệ → null', () => {
    expect(chuanHoaAccent('xanh dương')).toBeNull()
    expect(chuanHoaAccent('#fff')).toBeNull()
  })
})
