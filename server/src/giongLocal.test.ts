import { describe, expect, it } from 'vitest'
import { kiemDanhSachGiongLocal, laIdGiongLocal } from './giongLocal.js'

describe('laIdGiongLocal', () => {
  it('nhận id hợp lệ', () => {
    expect(laIdGiongLocal('local:mai-anh-7f3k')).toBe(true)
    expect(laIdGiongLocal('local:a')).toBe(true)
  })
  it('từ chối id sai hình dạng', () => {
    for (const id of ['local:', 'local:Mai', 'local:mai anh', 'mai-anh', 'local:' + 'a'.repeat(49)]) {
      expect(laIdGiongLocal(id)).toBe(false)
    }
  })
})

describe('kiemDanhSachGiongLocal', () => {
  const g = (o: object = {}) => ({ id: 'local:mai', ten: 'Mai', ...o })
  it('danh sách rỗng hợp lệ', () => {
    expect(kiemDanhSachGiongLocal({ giong: [] })).toEqual([])
  })
  it('moTa mặc định rỗng, ten được trim', () => {
    expect(kiemDanhSachGiongLocal({ giong: [g()] })).toEqual([{ id: 'local:mai', ten: 'Mai', moTa: '' }])
    expect(kiemDanhSachGiongLocal({ giong: [g({ ten: '  Mai  ' })] })?.[0].ten).toBe('Mai')
  })
  it('null khi vi phạm', () => {
    const xau = [
      null,
      {},
      { giong: 'x' },
      { giong: [g(), g()] },
      { giong: [g({ ten: '' })] },
      { giong: [g({ ten: 'a'.repeat(65) })] },
      { giong: [g({ moTa: 'a'.repeat(201) })] },
      { giong: Array.from({ length: 101 }, (_, i) => g({ id: `local:v${i}` })) },
    ]
    for (const b of xau) expect(kiemDanhSachGiongLocal(b)).toBeNull()
  })
})
