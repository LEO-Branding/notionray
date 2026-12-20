import { describe, it, expect } from 'vitest'
import { phanTichThamSo } from './thamSo'

describe('phanTichThamSo', () => {
  it('đọc nguồn và tên đợt', () => {
    expect(phanTichThamSo(['--nguon', 'E:/x', '--dot', 'notion-new', '--base-url', 'https://notes.example.com'])).toMatchObject({
      nguon: 'E:/x', dot: 'notion-new', thu: false, gioiHan: null, baseUrl: 'https://notes.example.com',
    })
  })

  it('bật chế độ thử', () => {
    expect(phanTichThamSo(['--nguon', 'E:/x', '--dot', 'd', '--thu', '--base-url', 'https://x']).thu).toBe(true)
  })

  it('đọc giới hạn số trang', () => {
    expect(phanTichThamSo(['--nguon', 'E:/x', '--dot', 'd', '--gioi-han', '5', '--base-url', 'https://x']).gioiHan).toBe(5)
  })

  it('thiếu --nguon thì ném lỗi tiếng Việt rõ ràng', () => {
    expect(() => phanTichThamSo(['--dot', 'd'])).toThrow('--nguon')
  })

  it('thiếu --base-url thì ném lỗi — không có URL server mặc định', () => {
    expect(() => phanTichThamSo(['--nguon', 'E:/x', '--dot', 'd'])).toThrow('--base-url')
  })

  it('thiếu --dot thì ném lỗi vì ledger cần tên đợt', () => {
    expect(() => phanTichThamSo(['--nguon', 'E:/x'])).toThrow('--dot')
  })

  // Minor — `Number('abc')` = NaN, và `mang.slice(0, NaN)` ra MẢNG RỖNG chứ
  // không ném lỗi: CLI chạy 0 trang rồi thoát với exit 0 như thể THÀNH CÔNG.
  // Đúng dạng "xanh rỗng ruột" nguy hiểm nhất khi chạy thật (không ai để ý
  // một đợt 0 trang là hỏng, vì không có gì báo lỗi).
  it('--gioi-han không phải số thì ném lỗi rõ ràng, không âm thầm ra NaN', () => {
    expect(() => phanTichThamSo(['--nguon', 'E:/x', '--dot', 'd', '--gioi-han', 'abc'])).toThrow('--gioi-han')
  })

  it('--gioi-han 0 hoặc âm thì ném lỗi — giới hạn phải là số nguyên dương', () => {
    expect(() => phanTichThamSo(['--nguon', 'E:/x', '--dot', 'd', '--gioi-han', '0'])).toThrow('--gioi-han')
    expect(() => phanTichThamSo(['--nguon', 'E:/x', '--dot', 'd', '--gioi-han', '-5'])).toThrow('--gioi-han')
  })

  it('--gioi-han không nguyên (vd 2.5) thì ném lỗi', () => {
    expect(() => phanTichThamSo(['--nguon', 'E:/x', '--dot', 'd', '--gioi-han', '2.5'])).toThrow('--gioi-han')
  })
})
