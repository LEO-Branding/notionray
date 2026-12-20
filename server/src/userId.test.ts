import { describe, expect, it } from 'vitest'
import { USER_ID_PHAN, USER_ID_RE, kiemTraUserId } from './userId.js'
// Import xuyên dự án server → app, cùng lý do và cùng giá phải trả như
// contract.test.ts (hai moduleResolution khác nhau, xem khối comment ở đó).
// @ts-expect-error — xem contract.test.ts
import { CHU_SO_HUU_KEY_RE } from '../../src/collab/connection'

describe('USER_ID_RE', () => {
  it('nhận id better-auth 32 ký tự chữ-số, cả hoa lẫn thường', () => {
    expect(kiemTraUserId('Ab3xYz9Qw8Er7Ty6Ui5Op4As3Df2Gh1J')).toBe(true)
  })
  it('nhận username cũ dạng email đã làm sạch', () => {
    expect(kiemTraUserId('pentakill.pum-gmail.com')).toBe(true)
  })
  it('từ chối dấu /, khoảng trắng, rỗng, 65 ký tự', () => {
    expect(kiemTraUserId('a/b')).toBe(false)
    expect(kiemTraUserId('a b')).toBe(false)
    expect(kiemTraUserId('')).toBe(false)
    expect(kiemTraUserId('a'.repeat(65))).toBe(false)
    expect(kiemTraUserId('a'.repeat(64))).toBe(true)
  })
  // Bảng chữ `[A-Za-z0-9._-]` cho cả '.' và '..' đi qua
  // regex (mỗi ký tự đều hợp lệ riêng lẻ), nhưng '.'/'..' NGUYÊN VĂN là hai
  // tên đặc biệt của mọi hệ thống file (thư mục hiện tại/thư mục cha) — id
  // này còn được dùng làm phần đường dẫn (tiền tố tên Y.Doc, cột owner), một
  // username đúng bằng '.' hoặc '..' mở khả năng đụng độ/escape ngoài ý muốn.
  it('từ chối "." và ".." dù khớp bảng chữ ký tự', () => {
    expect(kiemTraUserId('.')).toBe(false)
    expect(kiemTraUserId('..')).toBe(false)
    // '...' hay '.a' vẫn là id hợp lệ bình thường — chỉ chặn ĐÚNG hai giá trị đặc biệt.
    expect(kiemTraUserId('...')).toBe(true)
    expect(kiemTraUserId('.a')).toBe(true)
  })
  it('USER_ID_RE dựng từ USER_ID_PHAN, neo hai đầu', () => {
    expect(USER_ID_RE.source).toBe(`^${USER_ID_PHAN}$`)
  })
  it('regex chủ khoá phía client khớp phần user id của server (so source, không so identity)', () => {
    expect((CHU_SO_HUU_KEY_RE as RegExp).source).toBe(`^nk:(${USER_ID_PHAN}):`)
    expect((CHU_SO_HUU_KEY_RE as RegExp).flags).toBe('')
  })
})
