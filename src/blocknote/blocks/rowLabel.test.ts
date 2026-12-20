import { describe, expect, it } from 'vitest'
import { rowLabel } from './rowLabel'

describe('rowLabel', () => {
  it('có tên thì dùng chính tên đó, không thêm thắt', () => {
    expect(rowLabel('Thi công phần thô', 2)).toBe('Thi công phần thô')
  })

  // Đây là lý do hàm tồn tại: hai hàng mới chưa đặt tên PHẢI ra hai nhãn khác
  // nhau, kẻo mọi nút xoá trong bảng trùng nhau với người đọc màn hình.
  it('tên rỗng thì lùi về vị trí — hai hàng chưa đặt tên không được trùng nhãn', () => {
    expect(rowLabel('', 1)).not.toBe(rowLabel('', 2))
  })

  it('tên chỉ toàn khoảng trắng cũng tính là rỗng', () => {
    expect(rowLabel('   ', 3)).toBe(rowLabel('', 3))
  })
})
