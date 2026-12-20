import { describe, expect, it } from 'vitest'
import { chonDangNhap, chonPluginBat, locDangNhap } from './chonPluginBat'
import type { CachDangNhap } from './kieu'

const dn = (u: string): CachDangNhap => ({ kieu: 'chuyen-huong', ten: 'x.example', url: () => u })

describe('chonPluginBat', () => {
  it('chỉ lấy plugin có thư mục nằm trong danh sách bật, giữ thứ tự glob', () => {
    const mods = { './a/index.ts': { plugin: { id: 'a' } }, './b/index.ts': { plugin: { id: 'b' } } }
    expect(chonPluginBat(mods, ['b']).map((p) => p.id)).toEqual(['b'])
    expect(chonPluginBat(mods, []).map((p) => p.id)).toEqual([])
  })

  it('module thiếu export plugin mà KHÔNG bật → bỏ qua, không sập', () => {
    const mods = { './hong/index.ts': {}, './a/index.ts': { plugin: { id: 'a' } } }
    expect(chonPluginBat(mods, ['a']).map((p) => p.id)).toEqual(['a'])
  })

  it('module thiếu export plugin mà được bật → ném, nêu id và file', () => {
    expect(() => chonPluginBat({ './hong/index.ts': {} }, ['hong'])).toThrow(/"hong".*src\/plugins\/hong\/index\.ts.*export/)
  })

  it('id khai báo lệch tên thư mục mà được bật → ném, nêu cả hai id', () => {
    expect(() => chonPluginBat({ './a/index.ts': { plugin: { id: 'b' } } }, ['a'])).toThrow(/"a".*"b"/)
  })
})

describe('locDangNhap', () => {
  it('cùng origin → giữ nguyên', () => {
    const c = dn('u')
    expect(locDangNhap(c, false)).toBe(c)
  })

  it('khác origin → bỏ kiểu chuyển hướng', () => {
    expect(locDangNhap(dn('u'), true)).toBeNull()
  })

  it('không có cách đăng nhập → null', () => {
    expect(locDangNhap(null, true)).toBeNull()
  })
})

describe('chonDangNhap', () => {
  it('không plugin nào có dangNhap → null', () => {
    expect(chonDangNhap([{ id: 'a' }])).toBeNull()
  })

  it('một plugin → cách đăng nhập của nó', () => {
    const c = dn('x')
    expect(chonDangNhap([{ id: 'a' }, { id: 'b', dangNhap: c }])).toBe(c)
  })

  it('hai plugin cùng cung cấp đăng nhập → ném như server, nêu cả hai id', () => {
    expect(() => chonDangNhap([{ id: 'a', dangNhap: dn('1') }, { id: 'b', dangNhap: dn('2') }])).toThrow(/a.*b/)
  })
})
