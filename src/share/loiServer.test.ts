import { afterEach, describe, expect, it } from 'vitest'
import { khangDinhKhongConViet } from '../test/khangDinhEn'
import { dungNgonNgu } from '../test/ngonNgu'
import { thongDiepLoiServer } from './loiServer'

const duPhong = () => 'DU-PHONG'

afterEach(() => dungNgonNgu('vi'))

describe('thongDiepLoiServer — en', () => {
  it('quota-exceeded theo loai link: số ít và số nhiều', async () => {
    await dungNgonNgu('en')
    const mot = thongDiepLoiServer({ error: 'quota-exceeded', loai: 'link', tran: 1 }, duPhong)
    const nhieu = thongDiepLoiServer({ error: 'quota-exceeded', loai: 'link', tran: 20 }, duPhong)
    expect(mot).toBe('You have reached the limit of 1 public link — remove an old link first.')
    expect(nhieu).toBe('You have reached the limit of 20 public links — remove an old link first.')
    khangDinhKhongConViet(mot)
    khangDinhKhongConViet(nhieu)
  })
  it('quota-exceeded tai_khoan và he_thong dùng mb', async () => {
    await dungNgonNgu('en')
    expect(thongDiepLoiServer({ error: 'quota-exceeded', loai: 'tai_khoan', mb: 500 }, duPhong)).toBe(
      'Storage is full (500 MB per account) — delete some old files.',
    )
    expect(thongDiepLoiServer({ error: 'quota-exceeded', loai: 'he_thong', mb: 2 }, duPhong)).toBe(
      'The system file storage is full (2 MB) — clear out old audio.',
    )
  })
  it('qua-tran-key: số ít và số nhiều', async () => {
    await dungNgonNgu('en')
    expect(thongDiepLoiServer({ error: 'qua-tran-key', tran: 5 }, duPhong)).toBe(
      'Each account can have at most 5 keys. Revoke an old key first.',
    )
    expect(thongDiepLoiServer({ error: 'qua-tran-key', tran: 1 }, duPhong)).toBe(
      'Each account can have at most 1 key. Revoke an old key first.',
    )
  })
  it('too-large, slug-conflict, forbidden, nhan-tu-dong không còn chữ Việt dù message của server là tiếng Việt', async () => {
    await dungNgonNgu('en')
    for (const error of ['too-large', 'slug-conflict', 'forbidden', 'nhan-tu-dong']) {
      const cau = thongDiepLoiServer({ error, message: 'Nhãn trùng khuôn "Máy YYYY-MM-DD"' }, duPhong)
      khangDinhKhongConViet(cau)
      expect(cau).not.toBe('Nhãn trùng khuôn "Máy YYYY-MM-DD"')
    }
  })
  it('mã đăng nhập SSO: dựng từ catalog, không lộ message của server', async () => {
    await dungNgonNgu('en')
    expect(thongDiepLoiServer({ error: 'sso-khong-lien-lac-duoc', message: '<x>' }, duPhong)).toBe(
      'Could not reach the sign-in server — try again in a few minutes.',
    )
    expect(thongDiepLoiServer({ error: 'sso-tu-choi', message: '<x>' }, duPhong)).toBe(
      'The sign-in is invalid or has expired — sign in again.',
    )
    expect(thongDiepLoiServer({ error: 'sso-tu-choi', lyDo: 'da-dung', message: '<x>' }, duPhong)).toBe(
      'This sign-in was already used — sign in again.',
    )
  })
  it('mã lạ → message của server; thiếu loai → message; thân rỗng → duPhong', async () => {
    await dungNgonNgu('en')
    expect(thongDiepLoiServer({ error: 'la', message: 'X' }, duPhong)).toBe('X')
    expect(thongDiepLoiServer({ error: 'quota-exceeded', message: 'Y' }, duPhong)).toBe('Y')
    expect(thongDiepLoiServer({ error: 'quota-exceeded', loai: 'tai_khoan', mb: 'nhieu', message: 'Z' }, duPhong)).toBe('Z')
    expect(thongDiepLoiServer({ error: 'quota-exceeded', loai: 'khong-biet', mb: 5, message: 'W' }, duPhong)).toBe('W')
    expect(thongDiepLoiServer({}, duPhong)).toBe('DU-PHONG')
    expect(thongDiepLoiServer({ message: '' }, duPhong)).toBe('DU-PHONG')
    expect(thongDiepLoiServer(null, duPhong)).toBe('DU-PHONG')
    expect(thongDiepLoiServer('chuoi', duPhong)).toBe('DU-PHONG')
  })
  it('mã trùng tên thuộc tính của Object ("constructor") không tra ra rác', async () => {
    await dungNgonNgu('en')
    expect(thongDiepLoiServer({ error: 'constructor', message: 'M' }, duPhong)).toBe('M')
  })
})

describe('thongDiepLoiServer — vi', () => {
  it('đúng từng byte câu của server', async () => {
    await dungNgonNgu('vi')
    expect(thongDiepLoiServer({ error: 'quota-exceeded', loai: 'tai_khoan', mb: 500 }, duPhong)).toBe(
      'Hết dung lượng lưu trữ (500 MB mỗi tài khoản) — hãy xoá bớt tệp cũ.',
    )
    expect(thongDiepLoiServer({ error: 'quota-exceeded', loai: 'he_thong', mb: 1 }, duPhong)).toBe(
      'Kho tệp của hệ thống đã đầy (1 MB) — hãy dọn audio cũ.',
    )
    expect(thongDiepLoiServer({ error: 'quota-exceeded', loai: 'link', tran: 1 }, duPhong)).toBe(
      'Đã chạm trần 1 link công khai — hãy gỡ bớt link cũ.',
    )
    expect(thongDiepLoiServer({ error: 'qua-tran-key', tran: 20 }, duPhong)).toBe(
      'Mỗi tài khoản tối đa 20 key. Hãy thu hồi key cũ trước.',
    )
    expect(thongDiepLoiServer({ error: 'too-large' }, duPhong)).toBe('Tệp vượt quá 10 MB.')
  })
  it('mã đăng nhập SSO đúng từng byte câu server cũ', async () => {
    await dungNgonNgu('vi')
    expect(thongDiepLoiServer({ error: 'sso-khong-lien-lac-duoc', message: '<en>' }, () => 'x')).toBe(
      'Không liên lạc được với máy chủ đăng nhập — hãy thử lại sau ít phút.',
    )
    expect(thongDiepLoiServer({ error: 'sso-tu-choi', message: '<en>' }, () => 'x')).toBe(
      'Đăng nhập không hợp lệ hoặc đã hết hạn, hãy đăng nhập lại.',
    )
    expect(thongDiepLoiServer({ error: 'sso-tu-choi', lyDo: 'da-dung', message: '<en>' }, () => 'x')).toBe(
      'Phiên đăng nhập này đã được dùng lại, hãy đăng nhập lại.',
    )
  })
})
