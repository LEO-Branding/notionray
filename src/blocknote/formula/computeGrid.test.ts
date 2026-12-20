import { describe, expect, it } from 'vitest'
import { computeGrid, isFormula } from './computeGrid'

describe('isFormula', () => {
  it('nhận ô bắt đầu bằng dấu bằng', () => {
    expect(isFormula('=SUM(A1:A2)')).toBe(true)
    expect(isFormula('  =SUM(A1:A2)')).toBe(true)
  })

  it('không nhận ô thường', () => {
    expect(isFormula('500000')).toBe(false)
    expect(isFormula('')).toBe(false)
    expect(isFormula('a=b')).toBe(false)
  })
})

describe('computeGrid', () => {
  it('chỉ trả về ô công thức, không trả ô dữ liệu', () => {
    const results = computeGrid([
      ['Hạng mục', 'Số giờ'],
      ['Thiết kế', '8'],
      ['Tổng', '=SUM(B2:B2)'],
    ])
    expect([...results.keys()]).toEqual(['B3'])
  })

  it('tính tổng một cột', () => {
    const results = computeGrid([['Số giờ'], ['8'], ['20'], ['=SUM(A2:A3)']])
    expect(results.get('A4')).toEqual({ kind: 'value', value: 28, text: '28' })
  })

  it('công thức trỏ tới ô công thức khác tính đúng thứ tự', () => {
    const results = computeGrid([['10'], ['20'], ['=SUM(A1:A2)'], ['=A3*2']])
    expect(results.get('A3')).toMatchObject({ value: 30 })
    expect(results.get('A4')).toMatchObject({ value: 60 })
  })

  it('chuỗi phụ thuộc ba tầng vẫn đúng', () => {
    const results = computeGrid([['2'], ['=A1*2'], ['=A2*2'], ['=A3*2']])
    expect(results.get('A4')).toMatchObject({ value: 16 })
  })

  it('tham chiếu vòng trực tiếp ra #VÒNG', () => {
    const results = computeGrid([['=A2'], ['=A1']])
    expect(results.get('A1')).toMatchObject({ kind: 'error', code: '#VÒNG' })
    expect(results.get('A2')).toMatchObject({ kind: 'error', code: '#VÒNG' })
  })

  it('ô tự trỏ chính nó ra #VÒNG', () => {
    const results = computeGrid([['=A1+1']])
    expect(results.get('A1')).toMatchObject({ kind: 'error', code: '#VÒNG' })
  })

  it('vòng gián tiếp qua ba ô ra #VÒNG', () => {
    const results = computeGrid([['=A2'], ['=A3'], ['=A1']])
    expect(results.get('A2')).toMatchObject({ kind: 'error', code: '#VÒNG' })
  })

  it('cú pháp sai ra #CT và KHÔNG làm hỏng ô khác', () => {
    const results = computeGrid([['8'], ['=SUM('], ['=A1*2']])
    expect(results.get('A2')).toMatchObject({ kind: 'error', code: '#CT' })
    expect(results.get('A3')).toMatchObject({ value: 16 })
  })

  it('ô đơn ngoài lưới ra #REF, không lặng lẽ ra 0', () => {
    // Ra 0 sẽ là sai: người dùng gõ nhầm địa chỉ và nhận một con
    // số trông như thật. Bảng của BlockNote hữu hạn, nên ngoài lưới là lỗi.
    const results = computeGrid([['1'], ['=Z9']])
    expect(results.get('A2')).toMatchObject({ kind: 'error', code: '#REF' })
  })

  it('dải ô hoàn toàn ngoài lưới ra #REF', () => {
    const results = computeGrid([['=SUM(Z1:Z9)']])
    expect(results.get('A1')).toMatchObject({ kind: 'error', code: '#REF' })
  })

  it('dải ô bị biên lưới cắt vẫn tính phần GIAO', () => {
    // `A1:A9` trên bảng 2 hàng: lấy các hàng có thật, không lỗi — chừa chỗ thêm
    // hàng là cách viết bình thường. Công thức đặt ở CỘT KHÁC, không nằm trong
    // dải nó cộng: để trong dải thì ô tự trỏ mình và ra #VÒNG, tức ca này đo
    // nhầm sang bẫy vòng lặp.
    const results = computeGrid([['10', ''], ['20', '=SUM(A1:A9)']])
    expect(results.get('B2')).toMatchObject({ value: 30 })
  })

  it('hàng lệch số cột vẫn tính như cũ — ô thiếu là rỗng, không phải lỗi', () => {
    // B2 không tồn tại trong hàng 2 nhưng nằm trong lưới 3 cột, nên nó là ô
    // rỗng giá trị 0.
    const results = computeGrid([['1', '2', '3'], ['4'], ['=SUM(A1:C2)']])
    expect(results.get('A3')).toMatchObject({ value: 10 })
  })

  it('ô đơn thiếu ở hàng ngắn nhưng TRONG lưới vẫn là ô rỗng, không phải #REF', () => {
    // Bảng dán từ nơi khác hay lệch số ô giữa các hàng. B2 không có trong hàng
    // 2 nhưng nằm trong bề rộng chung, nên nó là ô RỖNG — `SUM` của nó ra 0.
    // Dùng SUM chứ không dùng `+`: ô rỗng đi vào phép cộng vốn đã ra #SỐ từ
    // trước (hành vi riêng, không phải chuyện của biên lưới).
    const results = computeGrid([['1', '2'], ['4'], ['=SUM(B2)']])
    expect(results.get('A3')).toMatchObject({ value: 0 })
  })

  it('bề rộng lưới lấy theo hàng DÀI NHẤT, không phải hàng đầu', () => {
    // Hàng đầu chỉ 1 ô nhưng hàng 2 có 2 ô: B2 là ô có thật, không được báo
    // #REF. Đo bằng cột B chứ không phải cột A vì chỉ cột B mới phân biệt được
    // "bề rộng theo hàng đầu" với "bề rộng theo hàng dài nhất".
    const results = computeGrid([['1'], ['2', '3'], ['=B2*2']])
    expect(results.get('A3')).toMatchObject({ value: 6 })
  })

  it('ô rỗng TRONG lưới vẫn là 0, không phải #REF', () => {
    const results = computeGrid([['', ''], ['=SUM(A1:B1)']])
    expect(results.get('A2')).toMatchObject({ value: 0 })
  })

  it('ô lỗi bị ô khác trỏ tới thì ô kia cũng lỗi', () => {
    const results = computeGrid([['=1/0'], ['=A1+1']])
    expect(results.get('A1')).toMatchObject({ kind: 'error', code: '#SỐ' })
    expect(results.get('A2')).toMatchObject({ kind: 'error' })
  })

  it('hàng lệch số cột không làm sập', () => {
    const results = computeGrid([['1', '2', '3'], ['4'], ['=SUM(A1:C2)']])
    expect(results.get('A3')).toMatchObject({ value: 10 })
  })
})

/**
 * Dựng chuỗi phụ thuộc NGƯỢC chiều dài `formulaCount` ô: ô i trỏ ô i+1
 * (`A(i) = A(i+1)+1`), ô cuối cùng là literal `'0'`. Đây là hướng duy nhất
 * khiến `resultOf` đệ quy thật sâu — xem comment tại `MAX_DEPTH` trong
 * computeGrid.ts.
 */
function buildReverseChain(formulaCount: number): string[][] {
  const grid: string[][] = []
  for (let i = 0; i < formulaCount; i += 1) {
    grid.push([`=A${i + 2}+1`])
  }
  grid.push(['0'])
  return grid
}

describe('chuỗi phụ thuộc quá sâu', () => {
  it('chuỗi ngược chiều vượt trần ra #REF, không ném lỗi thô ra ngoài computeGrid', () => {
    const grid = buildReverseChain(201)
    let results: ReturnType<typeof computeGrid> | undefined
    expect(() => {
      results = computeGrid(grid)
    }).not.toThrow()
    expect(results?.get('A1')).toMatchObject({ kind: 'error', code: '#REF' })
    // Ô NGAY TẠI điểm chặn cũng phải báo lỗi — không phải giá trị. Đây là ca
    // bắt được bug vòng sửa 1: nếu ô này không được cache trước khi ném/trả
    // lỗi, vòng quét cuối hàm sẽ gặp lại nó với `depth` đã về 0 và tính trót
    // lọt thành một giá trị bình thường, mâu thuẫn với thông báo "quá sâu"
    // ngay cạnh nó.
    expect(results?.get('A201')).toMatchObject({ kind: 'error', code: '#REF' })
  })

  it('chuỗi ngược chiều NGAY DƯỚI trần vẫn tính đúng, không bị chặn oan', () => {
    const grid = buildReverseChain(200)
    const results = computeGrid(grid)
    expect(results.get('A1')).toMatchObject({ value: 200 })
  })
})

describe('chuỗi công thức giữ nguyên độ chính xác', () => {
  it('phép chia rồi nhân lại ra đúng số ban đầu, không mất ở hai chữ số thập phân', () => {
    // Ô đích đọc lại ô nguồn qua text. Nếu text đó là chuỗi HIỂN THỊ (đã làm
    // tròn 2 số lẻ) thì 10/3 tới ô sau chỉ còn `3,33` và nhân 3 ra `9,99` —
    // sai lặng lẽ, không mã lỗi nào, và theo cả vào file xuất.
    const results = computeGrid([
      ['10', '3'],
      ['=A1/B1', '=A2*3'],
    ])
    expect(results.get('B2')).toEqual({ kind: 'value', value: 10, text: '10' })
  })

  it('tỉ lệ nhỏ nhân lên triệu vẫn đúng tới từng đơn vị', () => {
    // Ca này khuếch đại sai số làm tròn lên 3.400 trên 623.400 (0,55%) — đủ để
    // một bảng báo giá lệch tiền thật mà không có dấu hiệu gì.
    const results = computeGrid([
      ['6234', '10000'],
      ['=A1/B1', '=A2*1000000'],
    ])
    expect(results.get('B2')).toEqual({ kind: 'value', value: 623400, text: '623.400' })
  })

  it('RÀNG BUỘC: kết quả trung gian có ĐÚNG ba chữ số thập phân không bị đọc thành nhóm nghìn', () => {
    // Biên thứ hai của cách chuyển số → chuỗi, và là biên KHÔNG ca nào ở trên
    // chạm tới: nếu ai đó viết chuỗi trung gian bằng `en-US` (dấu chấm thập
    // phân) thì `0.125` khớp đúng mẫu nhóm nghìn kiểu Việt và `parseCellNumber`
    // đọc ngược ra 125 — ô cuối ra 1.000 thay vì 1, lệch 1000 lần mà bốn ca kia
    // vẫn xanh.
    const results = computeGrid([['1'], ['=A1/8'], ['=A2*8']])
    expect(results.get('A2')).toMatchObject({ value: 0.125 })
    expect(results.get('A3')).toMatchObject({ value: 1 })
  })

  it('RÀNG BUỘC: số rất lớn đi qua chuỗi vẫn là số, không thành lỗi', () => {
    // LƯỚI AN TOÀN cho chính cách chuyển số → chuỗi ở `ctx.readCell`. Cách viết
    // "hiển nhiên" nhất — `String(value)` — cho ra `"1e+21"` mà `parseCellNumber`
    // TỪ CHỐI (regex hình dạng cuối hàm không có chỗ cho `e`), nên ô B/C sẽ đổ
    // thành `#SỐ`. Ca này đỏ ngay nếu ai đó "đơn giản hoá" về `String()`.
    const results = computeGrid([['=10^20'], ['=A1*10'], ['=A2+1']])
    expect(results.get('A2')).toMatchObject({ kind: 'value', value: 1e21 })
    expect(results.get('A3')).toMatchObject({ kind: 'value', value: 1e21 })
  })

  it('kết quả CHUỖI (VND) vẫn đi qua chuỗi hiển thị như cũ', () => {
    // `VND`/`USD`/`PCT` trả về CHUỖI đã định dạng, không phải số — đường đi của
    // chúng không được đổi: ô sau đọc `4.000.000 ₫` và `parseCellNumber` gỡ ký
    // hiệu tiền tệ ra đúng 4000000.
    const results = computeGrid([['=VND(4000000)'], ['=A1*2']])
    expect(results.get('A2')).toMatchObject({ kind: 'value', value: 8000000, text: '8.000.000' })
  })

  it('kết quả PCT được ô sau đọc lại đúng TỈ LỆ, không phải con số đứng trước %', () => {
    // Cùng lời hứa với ca `VND` ngay trên — nhưng `%` KHÔNG nằm trong danh sách
    // ký hiệu được gỡ, nên trước bản vá `parseCellNumber('62%')` trả `null` và
    // `SUM` lặng lẽ quy ô đó về 0: một cột "% hoàn thành" cộng lại ra 0% mà
    // không mã lỗi nào hiện lên.
    //
    // BẪY khi sửa: chỉ gỡ dấu `%` là SAI 100 LẦN. `formatPercent` nhân 100
    // trước khi gắn `%`, nên đọc ngược phải chia 100 — `62%` là 0,62 chứ không
    // phải 62. Ca này khoá đúng con số đó lại.
    const results = computeGrid([['0,62'], ['=PCT(A1)'], ['=SUM(A2)']])
    expect(results.get('A2')).toMatchObject({ kind: 'value', value: '62%' })
    expect(results.get('A3')).toMatchObject({ kind: 'value', value: 0.62 })
  })

  it('kết quả ĐÚNG/SAI được ô sau tính như 1/0 chứ không rơi khỏi phép tính', () => {
    // `numberOf` có sẵn nhánh quy boolean về 1/0, nhưng nhánh đó KHÔNG BAO GIỜ
    // chạy tới khi giá trị đến từ ô KHÁC: `readCell` đã ép nó thành chuỗi hiển
    // thị 'ĐÚNG' trước đó, và chuỗi ấy không đọc ra số nào nên `SUM`/`COUNT`
    // lặng lẽ bỏ ô đi. Đếm số điều kiện đạt bằng `=SUM(C1:C9)` là cách dùng
    // hiển nhiên của một cột so sánh, và nó ra 0.
    const results = computeGrid([['=1>0'], ['=1>5'], ['=SUM(A1:A2)'], ['=COUNT(A1:A2)']])
    expect(results.get('A3')).toMatchObject({ kind: 'value', value: 1 })
    expect(results.get('A4')).toMatchObject({ kind: 'value', value: 2 })
  })
})

describe('#REF nằm sẵn trong text công thức', () => {
  it('=#REF+B1 ra #REF chứ không phải #CT', () => {
    // `shiftFormulaRows` ghi literal `#REF` vào chính text công thức khi hàng bị
    // trỏ đã bị xoá. Không bắt trước khi parse thì tokenizer vấp ký tự `#` và ô
    // hiện `#CT` kèm "Ký tự không hiểu được: #" — người dùng xoá một hàng rồi bị
    // chỉ đi tìm một ký tự họ không hề gõ.
    const results = computeGrid([['=#REF+B1', '5']])
    expect(results.get('A1')).toMatchObject({ kind: 'error', code: '#REF' })
  })

  it('#REF nằm trong lời gọi hàm cũng ra #REF', () => {
    const results = computeGrid([['=SUM(#REF)']])
    expect(results.get('A1')).toMatchObject({ kind: 'error', code: '#REF' })
  })
})
