import { describe, expect, it } from 'vitest'
import { blocksTruocConTro } from './nguCanh'

/** Block tối giản đúng hình dạng BlockNote cần cho phép duyệt này. */
interface B {
  id: string
  children?: B[]
}
const b = (id: string, children?: B[]): B => (children === undefined ? { id } : { id, children })

describe('blocksTruocConTro', () => {
  it('tài liệu phẳng: lấy các block đứng trước, không gồm block hiện tại', () => {
    const doc = [b('1'), b('2'), b('3')]
    expect(blocksTruocConTro(doc, '3').map((x) => x.id)).toEqual(['1', '2'])
  })

  it('con trỏ ở block đầu tiên → không có gì phía trước', () => {
    expect(blocksTruocConTro([b('1'), b('2')], '1')).toEqual([])
  })

  // CA HỒI QUY. Bản cũ dùng `document.findIndex(b => b.id === id)` trên MẢNG
  // CẤP 1: con trỏ nằm trong danh sách lồng hoặc trong ô bảng thì id không có
  // ở cấp đó, `findIndex` trả -1, và ngữ cảnh thành RỖNG mà không báo gì. Kết
  // quả người dùng thấy: AI viết lạc đề, không manh mối nào giải thích vì sao.
  it('con trỏ trong block LỒNG → vẫn thu được ngữ cảnh, không rỗng', () => {
    const doc = [b('1'), b('2', [b('2a'), b('2b')]), b('3')]
    const ra = blocksTruocConTro(doc, '2b').map((x) => x.id)
    expect(ra).not.toEqual([])
    // Cả block cha lẫn anh liền trước đều là ngữ cảnh có ích: cha thường là
    // tiêu đề/mục chứa con trỏ.
    expect(ra).toEqual(['1', '2', '2a'])
  })

  it('lồng nhiều tầng: giữ đúng thứ tự đọc của tài liệu', () => {
    const doc = [b('1', [b('1a', [b('1a-i'), b('1a-ii')])]), b('2')]
    expect(blocksTruocConTro(doc, '1a-ii').map((x) => x.id)).toEqual(['1', '1a', '1a-i'])
  })

  it('dừng đúng chỗ: không nuốt phần sau con trỏ', () => {
    const doc = [b('1'), b('2', [b('2a')]), b('3', [b('3a')])]
    expect(blocksTruocConTro(doc, '2a').map((x) => x.id)).toEqual(['1', '2'])
  })

  // Không tìm thấy id là bất thường (id luôn lấy từ `getTextCursorPosition`).
  // Trả TOÀN BỘ tài liệu chứ không trả rỗng: ngữ cảnh hơi rộng thì AI vẫn viết
  // được, còn rỗng thì lặp lại đúng lỗi đang sửa.
  it('id không có trong cây → trả toàn bộ, không trả rỗng', () => {
    const doc = [b('1'), b('2', [b('2a')])]
    expect(blocksTruocConTro(doc, 'khong-ton-tai').map((x) => x.id)).toEqual(['1', '2', '2a'])
  })

  it('tài liệu rỗng → rỗng', () => {
    expect(blocksTruocConTro([], 'x')).toEqual([])
  })
})
