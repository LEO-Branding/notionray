import { describe, expect, it } from 'vitest'
import { tenMatMat } from './matMatVungChon'

describe('tenMatMat', () => {
  it('vùng sạch → mảng rỗng', () => {
    expect(tenMatMat([{ type: 'paragraph', content: [] }])).toEqual([])
  })

  it('dịch khoá kỹ thuật sang tên tiếng Việt, khử trùng lặp', () => {
    const blocks = [
      { type: 'callout', content: [] },
      { type: 'callout', content: [] },
      { type: 'columnList', children: [{ type: 'column', children: [] }] },
    ]
    expect(tenMatMat(blocks)).toEqual(['bố cục cột', 'khối nhấn mạnh'])
  })

  it('bảng có ô công thức ra tên "công thức bảng"', () => {
    const bang = {
      type: 'table',
      content: { rows: [{ cells: [[{ type: 'text', text: '=SUM(A1:A2)', styles: {} }]] }] },
    }
    expect(tenMatMat([bang])).toContain('công thức bảng')
  })

  it('callout/cột vẫn bị gate AI chặn dù matMat của API đã cho qua — đường AI chưa đi qua directive', () => {
    expect(tenMatMat([{ type: 'callout', content: [] }])).toEqual(['khối nhấn mạnh'])
    expect(tenMatMat([{ type: 'columnList', children: [{ type: 'column', children: [] }] }])).toEqual(['bố cục cột'])
  })

  // Khối gập là loại thứ TƯ đi qua directive ở đường API nhưng KHÔNG ở đường AI: đã đo
  // `blocksToMarkdownLossy([toggleListItem])` ra `"* Nhãn\n\n  x\n"`, nhập lại là
  // `bulletListItem` — mất kiểu y như callout/cột, nên phải được nêu tên y như thế.
  it('khối gập cũng bị gate AI chặn — đường AI biến toggle thành gạch đầu dòng', () => {
    expect(tenMatMat([{ type: 'toggleListItem', content: [], children: [] }])).toEqual(['khối gập'])
  })

  it('quét đệ quy: khối gập lồng sâu trong children vẫn được nêu tên', () => {
    expect(tenMatMat([
      { type: 'paragraph', children: [{ type: 'bulletListItem', children: [{ type: 'toggleListItem', content: [] }] }] },
    ])).toEqual(['khối gập'])
  })
})
