// src/agent/matMatMarkdown.test.ts
import { describe, expect, it } from 'vitest'
import { KHOA_BANG_CONG_THUC, timLoaiMatMat } from './matMatMarkdown'

/** Bảng tối thiểu đúng hình dạng `tableContent` mà schema BlockNote sinh ra. */
function bang(oCuoi: string) {
  return {
    type: 'table',
    content: {
      type: 'tableContent',
      rows: [
        { cells: [[{ type: 'text', text: '10', styles: {} }]] },
        { cells: [[{ type: 'text', text: oCuoi, styles: {} }]] },
      ],
    },
  }
}

describe('timLoaiMatMat', () => {
  it('trang chỉ có block markdown giữ được → rỗng', () => {
    expect(timLoaiMatMat([
      { type: 'paragraph', content: [] },
      { type: 'heading', content: [] },
      { type: 'bulletListItem', content: [] },
      { type: 'mermaid' },
      { type: 'chart' },
      bang('20'),
    ])).toEqual([])
  })

  it('a prompt block is not reported as lost: it round-trips through its fence', () => {
    const blocks = [{ type: 'prompt', props: { source: '{"prompt":"x"}' }, children: [] }]
    expect(timLoaiMatMat(blocks)).toEqual([])
  })

  it('a promptluoi block round-trips through its fence too', () => {
    const blocks = [{ type: 'promptluoi', props: { source: '{"tieuDe":"Kho prompt"}' }, children: [] }]
    expect(timLoaiMatMat(blocks)).toEqual([])
  })

  it('gom mọi loại block không sống sót, sắp xếp và không trùng', () => {
    expect(timLoaiMatMat([
      { type: 'docHero' },
      { type: 'docTag' },
      { type: 'formQuestion' },
      { type: 'formSummary' },
      { type: 'quoteTable' },
      { type: 'progressTable' },
    ])).toEqual([
      'docHero', 'docTag',
      'formQuestion', 'formSummary', 'progressTable', 'quoteTable',
    ])
  })

  it('callout, columnList, column sống sót qua directive ::: nên KHÔNG còn bị báo', () => {
    expect(timLoaiMatMat([
      { type: 'callout', content: [] },
      { type: 'columnList', children: [{ type: 'column', children: [] }] },
      { type: 'toggleListItem', content: [], children: [] },
    ])).toEqual([])
  })

  it('bảng có ô công thức được báo riêng', () => {
    expect(timLoaiMatMat([bang('=SUM(A1:A2)')])).toEqual([KHOA_BANG_CONG_THUC])
  })

  it('công thức viết hoa/thường và có khoảng trắng đầu ô vẫn bị bắt', () => {
    expect(timLoaiMatMat([bang('  =a1*2')])).toEqual([KHOA_BANG_CONG_THUC])
  })

  it('ô công thức nằm trong link vẫn bị bắt — đọc text đệ quy như đường tính thật', () => {
    const oLink = {
      type: 'table',
      content: {
        type: 'tableContent',
        rows: [{ cells: [[{ type: 'link', href: 'https://x', content: [{ type: 'text', text: '=A1', styles: {} }] }]] }],
      },
    }
    expect(timLoaiMatMat([oLink])).toEqual([KHOA_BANG_CONG_THUC])
  })

  it('quét ĐỆ QUY vào children — block lồng sâu vẫn bị bắt', () => {
    expect(timLoaiMatMat([
      { type: 'paragraph', children: [{ type: 'bulletListItem', children: [{ type: 'docHero' }] }] },
    ])).toEqual(['docHero'])
  })

  it('bảng công thức lồng trong children cũng bị bắt', () => {
    expect(timLoaiMatMat([
      { type: 'paragraph', children: [{ type: 'bulletListItem', children: [bang('=A1+1')] }] },
    ])).toEqual([KHOA_BANG_CONG_THUC])
  })

  it('không ném với block dị dạng (thiếu type, content sai kiểu, children không phải mảng)', () => {
    expect(timLoaiMatMat([
      null, undefined, 'chuoi', 42,
      { content: 'không phải mảng' },
      { type: 'table', content: { type: 'tableContent', rows: 'hỏng' } },
      { type: 'paragraph', children: 'hỏng' },
    ] as unknown[])).toEqual([])
  })
})
