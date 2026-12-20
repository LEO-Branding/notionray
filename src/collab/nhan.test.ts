import { describe, expect, it } from 'vitest'
import {
  TRAN_NHAN_MANG, TRAN_NHAN_MUC, chuanHoaMotNhan, khoaNhan, kiemTraNhan, chuanHoaNhan,
  tatCaNhan, coNhan, locTrangTheoNhan,
} from './nhan'

describe('chuanHoaMotNhan + khoaNhan', () => {
  it('trim và gộp khoảng trắng, giữ hoa/thường và dấu', () => {
    expect(chuanHoaMotNhan('  Kế   hoạch\t2026 ')).toBe('Kế hoạch 2026')
    expect(khoaNhan('  Kế   Hoạch ')).toBe('kế hoạch')
  })
  it('không bỏ dấu: "ke hoach" là nhãn KHÁC "kế hoạch"', () => {
    expect(khoaNhan('ke hoach')).not.toBe(khoaNhan('kế hoạch'))
  })
})

describe('kiemTraNhan — trần ghim bằng số', () => {
  it('hằng trần đúng spec', () => {
    expect(TRAN_NHAN_MANG).toBe(20)
    expect(TRAN_NHAN_MUC).toBe(40)
  })
  it('hợp lệ → null', () => {
    expect(kiemTraNhan(['Kế hoạch', 'ý tưởng'])).toBeNull()
    expect(kiemTraNhan([])).toBeNull()
  })
  it('quá 20 nhãn → mã quaTranMang kèm trần', () => {
    const nhieu = Array.from({ length: TRAN_NHAN_MANG + 1 }, (_, i) => `n${i}`)
    expect(kiemTraNhan(nhieu)).toEqual({ ma: 'quaTranMang', tran: TRAN_NHAN_MANG })
    expect(kiemTraNhan(nhieu.slice(0, TRAN_NHAN_MANG))).toBeNull()
  })
  it('nhãn quá 40 ký tự → mã quaTranMuc kèm trần; đúng 40 hợp lệ', () => {
    expect(kiemTraNhan(['x'.repeat(TRAN_NHAN_MUC + 1)])).toEqual({ ma: 'quaTranMuc', tran: TRAN_NHAN_MUC })
    expect(kiemTraNhan(['x'.repeat(TRAN_NHAN_MUC)])).toBeNull()
  })
  it('nhãn rỗng (kể cả toàn khoảng trắng) → mã rong', () => {
    expect(kiemTraNhan(['a', '   '])).toEqual({ ma: 'rong' })
  })
  it('trùng không phân biệt hoa/thường → mã trung', () => {
    expect(kiemTraNhan(['Kế hoạch', 'kế  hoạch'])).toEqual({ ma: 'trung' })
  })
})

describe('chuanHoaNhan — đường đọc khoan dung', () => {
  it('không phải mảng / toàn hỏng → undefined', () => {
    expect(chuanHoaNhan('a')).toBeUndefined()
    expect(chuanHoaNhan(undefined)).toBeUndefined()
    expect(chuanHoaNhan([7, '', '   ', null])).toBeUndefined()
  })
  it('chuẩn hoá từng mục, bỏ mục hỏng, gộp trùng giữ dạng viết ĐẦU TIÊN', () => {
    expect(chuanHoaNhan([' Kế  hoạch ', 'kế hoạch', 9, 'Ý tưởng', ''])).toEqual(['Kế hoạch', 'Ý tưởng'])
  })
  it('mục quá 40 ký tự bị BỎ (không cắt — cắt là đổi tên nhãn)', () => {
    expect(chuanHoaNhan(['x'.repeat(41), 'ok'])).toEqual(['ok'])
  })
  it('cắt còn 20 mục', () => {
    const nhieu = Array.from({ length: 25 }, (_, i) => `n${i}`)
    expect(chuanHoaNhan(nhieu)).toHaveLength(TRAN_NHAN_MANG)
  })
  it('trả mảng MỚI — sửa kết quả không chạm mảng vào', () => {
    const vao = ['a']
    const ra = chuanHoaNhan(vao)!
    ra.push('b')
    expect(vao).toEqual(['a'])
  })
})

describe('tatCaNhan / coNhan / locTrangTheoNhan', () => {
  const pages = [
    { id: 'a', nhan: ['Kế hoạch', 'Ý tưởng'] },
    { id: 'b', nhan: ['kế hoạch'] },
    { id: 'c', nhan: ['Ý tưởng'], deletedAt: '2026-09-06T00:00:00.000Z' },
    { id: 'd' },
    { id: 'e', nhan: ['Blog'] },
  ]
  it('gộp theo khoá, đếm trang SỐNG, hiển thị dạng viết đầu tiên, sắp theo số trang rồi tên', () => {
    expect(tatCaNhan(pages)).toEqual([
      { nhan: 'Kế hoạch', soTrang: 2 },
      { nhan: 'Blog', soTrang: 1 },
      { nhan: 'Ý tưởng', soTrang: 1 },
    ])
  })
  it('kho không nhãn → []', () => {
    expect(tatCaNhan([{}])).toEqual([])
  })
  it('coNhan khớp không phân biệt hoa/thường', () => {
    expect(coNhan(pages[1], 'KẾ HOẠCH')).toBe(true)
    expect(coNhan(pages[3], 'Kế hoạch')).toBe(false)
  })
  it('locTrangTheoNhan bỏ trang xoá mềm, giữ thứ tự', () => {
    expect(locTrangTheoNhan(pages, 'ý tưởng').map((p) => p.id)).toEqual(['a'])
    expect(locTrangTheoNhan(pages, 'kế hoạch').map((p) => p.id)).toEqual(['a', 'b'])
  })
})
