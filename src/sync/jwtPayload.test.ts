import { describe, expect, it } from 'vitest'
import { decodeJwtPayload } from './jwtPayload'

// Hàm THUẦN tách riêng để test không cần dựng cả
// SyncSection: chỉ giải mã (KHÔNG verify chữ ký) phần payload của JWT, dùng
// để đọc `sub` mà quyết định có cần đổi token SSO lấy key hay không. Chuỗi
// base64url + JSON gốc dưới đây tính sẵn bằng Node (base64 chuẩn của JSON
// chứa cả '+' và '/', đổi sang base64url ra cả '-' và '_') — khoá bài test
// "base64url đúng" phải thật sự đi qua nhánh thay '-'/'_' → '+'/'/'', không
// chỉ tình cờ đúng với input không có hai ký tự đó.
const JSON_GOC = { sub: 'chu-so-huu_test?123', role: 'admin', extra: '>>>???+++///' }
const PAYLOAD_B64URL = 'eyJzdWIiOiJjaHUtc28taHV1X3Rlc3Q_MTIzIiwicm9sZSI6ImFkbWluIiwiZXh0cmEiOiI-Pj4_Pz8rKysvLy8ifQ'

describe('decodeJwtPayload', () => {
  it('base64url đúng (có cả "-" và "_") → giải mã ra đúng object JSON gốc', () => {
    expect(PAYLOAD_B64URL).toContain('-')
    expect(PAYLOAD_B64URL).toContain('_')
    const token = `eyHeaderGia.${PAYLOAD_B64URL}.chuKyGiaKhongDuocVerifyO`
    expect(decodeJwtPayload(token)).toEqual(JSON_GOC)
  })

  it('thiếu dấu "." (không phải JWT compact 3 phần) → null', () => {
    expect(decodeJwtPayload('mot-chuoi-khong-co-dau-cham')).toBeNull()
  })

  it('payload rỗng giữa hai dấu "." → null', () => {
    expect(decodeJwtPayload('header..chuKy')).toBeNull()
  })

  it('payload giải base64 ra được nhưng KHÔNG phải JSON hợp lệ → null', () => {
    // btoa('khong phai json') = 'a2hvbmcgcGhhaSBqc29u' — giải base64 ra đúng
    // chuỗi đó, nhưng JSON.parse trên nó phải ném.
    const token = `header.${btoa('khong phai json')}.chuKy`
    expect(decodeJwtPayload(token)).toBeNull()
  })

  it('payload JSON hợp lệ nhưng không phải object (vd mảng, số) → null', () => {
    const token = `header.${btoa(JSON.stringify([1, 2, 3]))}.chuKy`
    expect(decodeJwtPayload(token)).toBeNull()
  })

  it('chuỗi base64 hỏng (không giải mã được) → null, không ném', () => {
    expect(decodeJwtPayload('header.***khong-phai-base64***.chuKy')).toBeNull()
  })
})
