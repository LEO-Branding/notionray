import { describe, expect, it } from 'vitest'
import { luaChonTheoCot } from './luaChonCot'
import type { CauHinhCot } from './cotModel'

const GRID = [
  ['Hạng mục', 'Trạng thái', 'Ghi chú'],
  ['API', 'Trễ', ''],
  ['UI', 'Xong', ''],
]

function cauHinh(luaChon: CauHinhCot['luaChon']): CauHinhCot {
  return { luat: [], luaChon }
}

describe('luaChonTheoCot', () => {
  it('khớp cột theo tên, trả đúng chỉ số cột', () => {
    const m = luaChonTheoCot(GRID, cauHinh([{ cot: 'Trạng thái', luaChon: ['Xong', 'Trễ'] }]))
    expect([...m.keys()]).toEqual([1])
    expect(m.get(1)).toEqual(['Xong', 'Trễ'])
  })

  it('so tên bỏ qua hoa/thường, khoảng trắng và dạng Unicode', () => {
    const m = luaChonTheoCot(
      GRID,
      cauHinh([{ cot: '  hạng mục  '.normalize('NFD'), luaChon: ['A'] }]),
    )
    expect(m.get(0)).toEqual(['A'])
  })

  it('hai cột TRÙNG TÊN → áp cho cả hai', () => {
    const grid = [['Trạng thái', 'Trạng thái'], ['a', 'b']]
    const m = luaChonTheoCot(grid, cauHinh([{ cot: 'Trạng thái', luaChon: ['X'] }]))
    expect([...m.keys()].sort()).toEqual([0, 1])
  })

  it('cột không có trong bảng → không mục nào', () => {
    expect(luaChonTheoCot(GRID, cauHinh([{ cot: 'Không có', luaChon: ['A'] }])).size).toBe(0)
  })

  it('tên cột rỗng (đang soạn) → bỏ qua, KHÔNG khớp cột tiêu đề rỗng', () => {
    const grid = [['', 'Trạng thái'], ['a', 'b']]
    expect(luaChonTheoCot(grid, cauHinh([{ cot: '   ', luaChon: ['A'] }])).size).toBe(0)
  })

  it('mục rỗng bị bỏ khi dựng menu — một mục không có nhãn thì không bấm được', () => {
    const m = luaChonTheoCot(GRID, cauHinh([{ cot: 'Trạng thái', luaChon: ['Xong', '', '  ', 'Trễ'] }]))
    expect(m.get(1)).toEqual(['Xong', 'Trễ'])
  })

  it('cột khai lựa chọn nhưng mục TOÀN rỗng → không có dropdown ở cột đó', () => {
    expect(luaChonTheoCot(GRID, cauHinh([{ cot: 'Trạng thái', luaChon: ['', ' '] }])).size).toBe(0)
  })

  // Lọc bằng chuỗi ĐÃ trim nhưng trả về chuỗi CHƯA trim thì mục có
  // khoảng trắng thừa lọt nguyên vẹn vào menu, khiến `apDungLuaChon` chèn
  // khoảng trắng thừa vào ô VÀ khiến `chonMenu.ts` không bao giờ đánh dấu
  // đúng mục đang chọn (nó so `giaTri === giaTriHienTai().trim()`).
  it('mục có khoảng trắng thừa hai đầu → trả về ĐÃ TRIM, không giữ nguyên', () => {
    const m = luaChonTheoCot(GRID, cauHinh([{ cot: 'Trạng thái', luaChon: [' Xong ', 'Trễ'] }]))
    expect(m.get(1)).toEqual(['Xong', 'Trễ'])
  })

  // Trim (ca trên) GỘP các mục vốn khác nhau thành y hệt nhau — không khử trùng
  // thì menu hiện nhiều dòng giống hệt không phân biệt được, TẤT CẢ cùng mang
  // `aria-selected="true"` khi ô đang giữ giá trị đó (chonMenu so từng mục độc
  // lập), và mỗi bản sao ăn một slot của trần MAX_LUA_CHON.
  it('mục trùng nhau sau khi trim → chỉ giữ MỘT, theo thứ tự xuất hiện đầu', () => {
    const m = luaChonTheoCot(
      GRID,
      cauHinh([{ cot: 'Trạng thái', luaChon: ['Xong', ' Xong', 'Xong ', 'Trễ'] }]),
    )
    expect(m.get(1)).toEqual(['Xong', 'Trễ'])
  })

  it('khai SAU đè khai trước cho cùng một cột — cùng luật "sau cùng thắng" của luật màu', () => {
    const m = luaChonTheoCot(
      GRID,
      cauHinh([
        { cot: 'Trạng thái', luaChon: ['Cũ'] },
        { cot: 'trạng thái', luaChon: ['Mới'] },
      ]),
    )
    expect(m.get(1)).toEqual(['Mới'])
  })

  it('bảng KHÔNG có hàng nào → map rỗng, không ném', () => {
    expect(() => luaChonTheoCot([], cauHinh([{ cot: 'A', luaChon: ['x'] }]))).not.toThrow()
    expect(luaChonTheoCot([], cauHinh([{ cot: 'A', luaChon: ['x'] }])).size).toBe(0)
  })

  it('cấu hình không khai lựa chọn nào → map rỗng', () => {
    expect(luaChonTheoCot(GRID, cauHinh([])).size).toBe(0)
  })
})
