import { describe, it, expect } from 'vitest'
import { computeGrid } from '../formula/computeGrid'
import { cellKey } from '../formula/cellRef'
import type { Grid } from '../formula/types'
import { tinhMauO, chuTuongPhan } from './tinhMauO'
import type { CauHinhCot, LuatMau } from './cotModel'

const DO = '#d92d20'
const XANH = '#12b76a'

function luat(over: Partial<LuatMau>): LuatMau {
  return { cot: 'Hạn', phep: 'bang', giaTri: '', giaTri2: '', mau: DO, to: 'nen', ...over }
}

function cauHinh(...ds: LuatMau[]): CauHinhCot {
  return { luat: ds, luaChon: [] }
}

/** Ngày hôm qua / ngày mai dạng dd/mm/yyyy, tính từ đồng hồ thật của máy chạy test. */
function ngayLech(soNgay: number): string {
  const d = new Date()
  d.setDate(d.getDate() + soNgay)
  const hai = (n: number) => String(n).padStart(2, '0')
  return `${hai(d.getDate())}/${hai(d.getMonth() + 1)}/${d.getFullYear()}`
}

function tinh(grid: Grid, c: CauHinhCot) {
  expect(grid.length).toBeGreaterThan(1) // lưới rỗng làm mọi vòng lặp không chạy → test xanh rỗng ruột
  return tinhMauO(grid, computeGrid(grid), c)
}

describe('tinhMauO — khớp cột', () => {
  it('tô đúng ô của cột có tên khớp', () => {
    const grid: Grid = [
      ['Hạng mục', 'Hạn'],
      ['API', ngayLech(-1)],
    ]
    const mau = tinh(grid, cauHinh(luat({ phep: 'truocHomNay' })))
    expect(mau.get(cellKey({ row: 1, col: 1 }))?.nen).toBe(DO)
    expect(mau.has(cellKey({ row: 1, col: 0 }))).toBe(false)
  })

  it('bảng KHÔNG có cột tên đó → không tô ô nào', () => {
    const grid: Grid = [
      ['Hạng mục', 'Đơn giá'],
      ['API', '1000'],
    ]
    expect(tinh(grid, cauHinh(luat({ phep: 'khongRong' }))).size).toBe(0)
  })

  it('khớp tên bỏ qua hoa/thường và khoảng trắng thừa', () => {
    const grid: Grid = [
      ['  HẠN  '],
      [ngayLech(-1)],
    ]
    expect(tinh(grid, cauHinh(luat({ phep: 'truocHomNay' }))).size).toBe(1)
  })

  it('hai cột trùng tên → tô cả hai', () => {
    const grid: Grid = [
      ['Hạn', 'Hạn'],
      [ngayLech(-1), ngayLech(-1)],
    ]
    expect(tinh(grid, cauHinh(luat({ phep: 'truocHomNay' }))).size).toBe(2)
  })

  it('KHÔNG BAO GIỜ tô hàng tiêu đề', () => {
    const grid: Grid = [
      ['Hạn'],
      ['x'],
    ]
    const mau = tinh(grid, cauHinh(luat({ phep: 'khongRong' })))
    expect(mau.has(cellKey({ row: 0, col: 0 }))).toBe(false)
    expect(mau.has(cellKey({ row: 1, col: 0 }))).toBe(true)
  })

  it('luật chưa điền tên cột không tô ô nào, kể cả khi bảng có cột tiêu đề rỗng', () => {
    const grid: Grid = [['', 'Hạn'], ['x', 'y']]
    expect(tinh(grid, cauHinh(luat({ cot: '', phep: 'khongRong' }))).size).toBe(0)
    // Tên TOÀN KHOẢNG TRẮNG cũng vậy, và ca này giờ tới được thật: `docLuat`
    // không còn `.trim()` (nó nuốt dấu cách của ô nhập controlled), nên chuỗi
    // '   ' đi thẳng từ CRDT vào đây. Guard duy nhất còn lại là `.trim() === ''`
    // của chính hàm này.
    expect(tinh(grid, cauHinh(luat({ cot: '   ', phep: 'khongRong' }))).size).toBe(0)
  })

  it('tên cột NFD trong bảng vẫn khớp luật gõ bằng NFC', () => {
    const ten = 'Hạng mục'
    const grid = [[ten.normalize('NFD'), 'Khác'], ['API', 'x']]
    const mau = tinhMauO(grid, new Map(), {
      luat: [{ cot: ten, phep: 'khongRong', giaTri: '', giaTri2: '', mau: '#d92d20', to: 'nen' }],
      luaChon: [],
    })
    expect(mau.size).toBe(1)
    expect(mau.get('A2')).toBeDefined()
  })
})

describe('tinhMauO — mười phép', () => {
  const grid = (giaTriO: string): Grid => [['Hạn'], [giaTriO]]
  const o = cellKey({ row: 1, col: 0 })

  it('truocHomNay / sauHomNay', () => {
    expect(tinh(grid(ngayLech(-1)), cauHinh(luat({ phep: 'truocHomNay' }))).has(o)).toBe(true)
    expect(tinh(grid(ngayLech(1)), cauHinh(luat({ phep: 'truocHomNay' }))).has(o)).toBe(false)
    expect(tinh(grid(ngayLech(1)), cauHinh(luat({ phep: 'sauHomNay' }))).has(o)).toBe(true)
  })

  it('hôm nay không phải trước cũng không phải sau', () => {
    expect(tinh(grid(ngayLech(0)), cauHinh(luat({ phep: 'truocHomNay' }))).has(o)).toBe(false)
    expect(tinh(grid(ngayLech(0)), cauHinh(luat({ phep: 'sauHomNay' }))).has(o)).toBe(false)
  })

  it('lonHon / nhoHon đọc được số kiểu Việt', () => {
    expect(tinh(grid('1.500.000'), cauHinh(luat({ phep: 'lonHon', giaTri: '1000000' }))).has(o)).toBe(true)
    expect(tinh(grid('900'), cauHinh(luat({ phep: 'nhoHon', giaTri: '1000' }))).has(o)).toBe(true)
  })

  it('giua lấy cả hai đầu mút', () => {
    const l = luat({ phep: 'giua', giaTri: '10', giaTri2: '20' })
    expect(tinh(grid('10'), cauHinh(l)).has(o)).toBe(true)
    expect(tinh(grid('20'), cauHinh(l)).has(o)).toBe(true)
    expect(tinh(grid('21'), cauHinh(l)).has(o)).toBe(false)
  })

  it('giua vẫn đúng khi người dùng gõ ngược hai mốc', () => {
    expect(tinh(grid('15'), cauHinh(luat({ phep: 'giua', giaTri: '20', giaTri2: '10' }))).has(o)).toBe(true)
  })

  it('bang so không phân biệt hoa thường; chua là so chứa', () => {
    expect(tinh(grid('xong'), cauHinh(luat({ phep: 'bang', giaTri: 'Xong' }))).has(o)).toBe(true)
    expect(tinh(grid('Đã xong rồi'), cauHinh(luat({ phep: 'bang', giaTri: 'Xong' }))).has(o)).toBe(false)
    expect(tinh(grid('Đã xong rồi'), cauHinh(luat({ phep: 'chua', giaTri: 'Xong' }))).has(o)).toBe(true)
  })

  it('rong / khongRong; ô chỉ có khoảng trắng vẫn là rỗng', () => {
    expect(tinh(grid('   '), cauHinh(luat({ phep: 'rong' }))).has(o)).toBe(true)
    expect(tinh(grid('x'), cauHinh(luat({ phep: 'khongRong' }))).has(o)).toBe(true)
  })

  it('ô không đọc được thành số → luật số KHÔNG khớp (không coi như 0)', () => {
    expect(tinh(grid('chưa có'), cauHinh(luat({ phep: 'nhoHon', giaTri: '1000' }))).has(o)).toBe(false)
  })
})

describe('tinhMauO — công thức và lỗi', () => {
  it('ô công thức tô theo KẾT QUẢ chứ không theo chữ "="', () => {
    const grid: Grid = [
      ['Hạn', 'Tổng'],
      ['x', '=1+1'],
    ]
    const mau = tinh(grid, {
      luat: [luat({ cot: 'Tổng', phep: 'lonHon', giaTri: '1', mau: XANH })],
      luaChon: [],
    })
    expect(mau.get(cellKey({ row: 1, col: 1 }))?.nen).toBe(XANH)
  })

  it('oLoi khớp cả BỐN mã lỗi', () => {
    // Đo trực tiếp bằng computeGrid (npx vitest run + console.log tạm) trước khi
    // viết ca này — `=A2+A3` lan mã #REF của toán hạng chứ không ra #VÒNG, nên dữ
    // liệu ở đây dùng tự tham chiếu (`=A4`) để có #VÒNG THẬT. Bốn hàng đo được:
    //   A2 (=Z99)   → #REF  "Địa chỉ trỏ ra ngoài bảng"
    //   A3 (=1+)    → #CT   "Công thức kết thúc giữa chừng"
    //   A4 (=A4)    → #VÒNG "Công thức tham chiếu vòng"
    //   A5 ("x"*2)  → #SỐ   "Phép tính cần hai số"
    const grid: Grid = [
      ['Hạn'],
      ['=Z99'],
      ['=1+'],
      ['=A4'],
      ['="x"*2'],
    ]
    const ketQua = computeGrid(grid)
    expect(ketQua.get('A2')).toMatchObject({ code: '#REF' })
    expect(ketQua.get('A3')).toMatchObject({ code: '#CT' })
    expect(ketQua.get('A4')).toMatchObject({ code: '#VÒNG' })
    expect(ketQua.get('A5')).toMatchObject({ code: '#SỐ' })

    const mau = tinhMauO(grid, ketQua, cauHinh(luat({ phep: 'oLoi' })))
    expect(mau.size).toBe(4)
  })
})

describe('tinhMauO — thứ tự và màu chữ', () => {
  it('luật khớp SAU CÙNG thắng', () => {
    const grid: Grid = [['Hạn'], ['x']]
    const mau = tinh(grid, cauHinh(
      luat({ phep: 'khongRong', mau: DO }),
      luat({ phep: 'khongRong', mau: XANH }),
    ))
    expect(mau.get(cellKey({ row: 1, col: 0 }))?.nen).toBe(XANH)
  })

  it("to: 'chu' đặt màu chữ và KHÔNG đụng nền", () => {
    const grid: Grid = [['Hạn'], ['x']]
    const mau = tinh(grid, cauHinh(luat({ phep: 'khongRong', to: 'chu', mau: DO })))
    expect(mau.get(cellKey({ row: 1, col: 0 }))).toEqual({ nen: null, chu: DO })
  })

  it("luật to:'chu' khớp SAU luật to:'nen' TRƯỚC vẫn tắt nền (không giữ nền luật trước)", () => {
    const grid: Grid = [['Hạn'], ['x']]
    const mau = tinh(grid, cauHinh(
      luat({ phep: 'khongRong', to: 'nen', mau: DO }),
      luat({ phep: 'khongRong', to: 'chu', mau: XANH }),
    ))
    expect(mau.get(cellKey({ row: 1, col: 0 }))).toEqual({ nen: null, chu: XANH })
  })

  it('tô nền thì chữ tự đảo theo độ sáng nền', () => {
    expect(chuTuongPhan('#000000')).toBe('#ffffff')
    expect(chuTuongPhan('#ffffff')).toBe('#111827')
    // Vàng rất sáng phải ra chữ tối, đỏ đậm phải ra chữ trắng.
    expect(chuTuongPhan('#fde047')).toBe('#111827')
    expect(chuTuongPhan('#7f1d1d')).toBe('#ffffff')
  })

  it('ngưỡng tương phản tính theo CHU_TOI THẬT (#111827, L≈0,00919), không phải đen tuyền', () => {
    // Đã đo bằng node: L(#767676) ≈ 0,18116. Ngưỡng "đen tuyền" 0,179 chọn
    // nhầm CHU_TOI ở đây (tương phản chỉ 3,906:1, trượt AA 4,5:1); ngưỡng
    // đúng theo CHU_TOI thật (≈0,1993) phải chọn CHU_SANG (4,542:1, đạt AA).
    expect(chuTuongPhan('#767676')).toBe('#ffffff')
  })

  it('hex hỏng không được đọc lệch byte rồi trả kết quả trông hợp lệ — phải về CHU_TOI an toàn', () => {
    // 'ff0000' thiếu dấu '#': không có guard, kenh() đọc lệch một byte và vẫn
    // ra một màu "hợp lệ" trông như đã tính đúng — sai âm thầm.
    expect(chuTuongPhan('ff0000')).toBe('#111827')
    expect(chuTuongPhan('')).toBe('#111827')
  })
})

describe('tinhMauO — ngưỡng số và ô mang dấu phần trăm', () => {
  // `parseCellNumber` CHIA 100 khi chuỗi kết thúc bằng '%' (vế đọc ngược của
  // `formatPercent`). Ô của cột `%` mang dấu, ô ngưỡng trong panel thì không —
  // nên nếu không quy về cùng thang, luật lệch đúng 100 lần: mẫu Tiến độ ships
  // cột `%` với ô '0%'/'80%'/'100%', và "nhỏ hơn 50" tô CẢ hàng đã xong 100%.
  const luoiTienDo: Grid = [
    ['Việc', '%'],
    ['A', '100%'],
    ['B', '80%'],
    ['C', '0%'],
  ]
  const oCuaCotPhanTram = (c: CauHinhCot) =>
    [...tinh(luoiTienDo, c).keys()].sort()

  it('ô mang % còn ngưỡng thì không → quy ngưỡng về cùng thang phần trăm', () => {
    expect(oCuaCotPhanTram(cauHinh(luat({ cot: '%', phep: 'nhoHon', giaTri: '50' }))))
      .toEqual([cellKey({ row: 3, col: 1 })])
    expect(oCuaCotPhanTram(cauHinh(luat({ cot: '%', phep: 'lonHon', giaTri: '50' }))))
      .toEqual([cellKey({ row: 1, col: 1 }), cellKey({ row: 2, col: 1 })])
  })

  it('người dùng tự gõ ngưỡng kèm % thì kết quả KHÔNG đổi', () => {
    expect(oCuaCotPhanTram(cauHinh(luat({ cot: '%', phep: 'nhoHon', giaTri: '50%' }))))
      .toEqual([cellKey({ row: 3, col: 1 })])
    expect(oCuaCotPhanTram(cauHinh(luat({ cot: '%', phep: 'lonHon', giaTri: '50%' }))))
      .toEqual([cellKey({ row: 1, col: 1 }), cellKey({ row: 2, col: 1 })])
  })

  it('phép giữa cũng quy cả hai mốc về thang của ô', () => {
    expect(oCuaCotPhanTram(cauHinh(luat({ cot: '%', phep: 'giua', giaTri: '70', giaTri2: '90' }))))
      .toEqual([cellKey({ row: 2, col: 1 })])
  })

  // Chiều ngược lại KHÔNG được tự đoán: ô là số thuần, ngưỡng mang % — ý định
  // mơ hồ, giữ nguyên phép so thô của `parseCellNumber`.
  it('ô KHÔNG mang % thì ngưỡng có % vẫn đọc như cũ (0,5)', () => {
    const grid: Grid = [['Tỉ lệ'], ['0,8'], ['0,2']]
    const mau = tinh(grid, cauHinh(luat({ cot: 'Tỉ lệ', phep: 'lonHon', giaTri: '50%' })))
    expect([...mau.keys()]).toEqual([cellKey({ row: 1, col: 0 })])
  })

  it('so sánh số đọc GIÁ TRỊ THẬT của ô công thức, không đọc chuỗi đã làm tròn 2 chữ số', () => {
    // `formatValue` dùng maximumFractionDigits: 2 → `=1/3` hiện '0,33' trong khi
    // giá trị thật là 0,3333… Đọc lại từ chuỗi hiển thị làm luật "lớn hơn 0,332"
    // trượt, dù đúng ra phải khớp.
    const grid: Grid = [['Tỉ lệ'], ['=1/3']]
    const mau = tinh(grid, cauHinh(luat({ cot: 'Tỉ lệ', phep: 'lonHon', giaTri: '0,332' })))
    expect([...mau.keys()]).toEqual([cellKey({ row: 1, col: 0 })])
  })
})

describe('tinhMauO — giá trị so sánh chỉ có khoảng trắng', () => {
  const grid: Grid = [['Tên'], ['Alpha'], ['Beta'], ['']]

  // Guard cũ đo `luat.giaTri !== ''` trên chuỗi THÔ còn phép so lại chuẩn hoá
  // (trim): một dấu cách lọt qua guard rồi `''.includes` luôn đúng → tô nguyên
  // cột, kể cả ô rỗng. Gõ nhầm một space là bảng nhìn như hỏng.
  it('chứa " " → KHÔNG tô ô nào', () => {
    expect(tinh(grid, cauHinh(luat({ cot: 'Tên', phep: 'chua', giaTri: ' ' }))).size).toBe(0)
  })

  // `bang` với giá trị rỗng trùng chức năng với phép `rong` vốn đã có, nên để nó
  // khớp ô rỗng chỉ tạo nhiễu: đổi điều kiện sang "bằng" là màu nhảy ra ở mọi ô
  // trống trước khi người dùng kịp gõ giá trị.
  it('bằng " " hoặc bằng rỗng → KHÔNG tô ô nào', () => {
    expect(tinh(grid, cauHinh(luat({ cot: 'Tên', phep: 'bang', giaTri: ' ' }))).size).toBe(0)
    expect(tinh(grid, cauHinh(luat({ cot: 'Tên', phep: 'bang', giaTri: '' }))).size).toBe(0)
  })

  it('vẫn khớp bình thường khi giá trị có nội dung thật', () => {
    expect(tinh(grid, cauHinh(luat({ cot: 'Tên', phep: 'chua', giaTri: ' al ' }))).size).toBe(1)
    expect(tinh(grid, cauHinh(luat({ cot: 'Tên', phep: 'bang', giaTri: ' beta ' }))).size).toBe(1)
  })
})
