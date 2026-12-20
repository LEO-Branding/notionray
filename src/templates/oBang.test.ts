import { describe, expect, it } from 'vitest'
import { o, hang } from './oBang'

describe('ô bảng của mẫu', () => {
  it('ô rỗng là MẢNG RỖNG, không phải node text chuỗi rỗng', () => {
    // Node rỗng làm `blocksPlainText` sinh một dòng trắng thừa và làm ca "không
    // ô nào điền sẵn" khó viết hơn hẳn.
    expect(o('')).toEqual([])
  })

  it('ô có chữ ra đúng một node text không style', () => {
    expect(o('Tạm tính')).toEqual([{ type: 'text', text: 'Tạm tính', styles: {} }])
  })

  it('hàng gom các ô theo đúng thứ tự', () => {
    expect(hang('A', '', 'C')).toEqual({
      cells: [
        [{ type: 'text', text: 'A', styles: {} }],
        [],
        [{ type: 'text', text: 'C', styles: {} }],
      ],
    })
  })

  it('hàng KHÔNG bị tham số thứ hai của Array.map cắn', () => {
    // `texts.map(o)` đẩy cả index lẫn mảng gốc vào `o`. Hôm nay `o` chỉ nhận
    // một tham số nên vô hại — nhưng thêm tham số thứ hai (kiểu chữ, style)
    // mà quên bọc lambda thì index lặng lẽ trở thành giá trị của nó. Ca này
    // đứng canh đúng chỗ đó: hai ô cùng chữ ở hai vị trí phải cho hai kết quả
    // GIỐNG HỆT nhau.
    const r = hang('X', 'X', 'X')
    expect(r.cells[0]).toEqual(r.cells[1])
    expect(r.cells[1]).toEqual(r.cells[2])
  })

  it('hai lần gọi cho hai mảng độc lập — mẫu chèn hai lần không dùng chung ô', () => {
    expect(o('A')).not.toBe(o('A'))
    expect(hang('A').cells[0]).not.toBe(hang('A').cells[0])
  })
})
