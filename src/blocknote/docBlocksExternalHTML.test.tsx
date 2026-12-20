import { describe, expect, it } from 'vitest'
import { exportBlocksToMarkdown } from './markdownExport'
import type { PartialBlock } from './schema'

// `toExternalHTML` là chỗ thứ năm trong "năm chỗ bắt buộc" của một block type
// mới, và là chỗ KHÔNG typecheck nào bắt: quên khai thì `createReactBlockSpec`
// im lặng rơi về dùng lại `render`, tức component TƯƠNG TÁC bị convert thẳng
// sang markdown. File này là gate duy nhất cho nhánh đó.

describe('callout trên đường xuất markdown', () => {
  it('GIỮ ĐƯỢC nội dung thật, không rơi về chỗ giữ chỗ', () => {
    // Khác bốn block template (dữ liệu là JSON hình cây, không chữ nào biểu diễn
    // nổi): callout CÓ dạng markdown giữ được nội dung — một đoạn văn bọc trong
    // directive `:::callout{...}` (xem `directiveExport.ts`).
    const md = exportBlocksToMarkdown([
      { type: 'callout', props: { tone: 'ok' }, content: 'Đã đo trên production' },
    ] as unknown as PartialBlock[])

    expect(md).toContain('Đã đo trên production')
  })

  it('ra đúng dạng directive :::callout{tone=…}, không còn blockquote', () => {
    const md = exportBlocksToMarkdown([
      { type: 'callout', props: { tone: 'info' }, content: 'Một ghi chú' },
    ] as unknown as PartialBlock[])

    expect(md).toBe(':::callout{tone=info}\n\nMột ghi chú\n\n:::\n')
  })

  it('KHÔNG kéo theo nhãn ba nút đổi sắc thái', () => {
    // Đây là lớp lỗi đã trả giá một lần ở bốn block template: nhãn nút ("Xoá
    // câu", "+ Lựa chọn") và text của <option> lọt thẳng vào file .md mà người
    // dùng gửi cho khách.
    const md = exportBlocksToMarkdown([
      { type: 'callout', props: { tone: 'warn' }, content: 'Nội dung thật' },
    ] as unknown as PartialBlock[])

    for (const nhan of ['Thông tin', 'Kết quả', 'Lưu ý']) {
      expect(md, `nhãn nút "${nhan}" lọt vào bản xuất markdown`).not.toContain(nhan)
    }
  })

  it('sắc thái callout xuất ra tường minh trong {tone=…} của directive, không còn dạng blockquote', () => {
    // Markdown thuần không có khái niệm callout màu, nên `tone` PHẢI
    // xuất hiện tường minh trong dòng mở `:::callout{tone=…}` — so chuỗi TUYỆT
    // ĐỐI (không `toContain`) vì đây là hợp đồng byte-exact với blog.
    const mdInfo = exportBlocksToMarkdown([
      { type: 'callout', props: { tone: 'info' }, content: 'Chỉ mình câu này' },
    ] as unknown as PartialBlock[])
    const mdWarn = exportBlocksToMarkdown([
      { type: 'callout', props: { tone: 'warn' }, content: 'Chỉ mình câu này' },
    ] as unknown as PartialBlock[])

    expect(mdInfo).toBe(':::callout{tone=info}\n\nChỉ mình câu này\n\n:::\n')
    expect(mdWarn).toBe(':::callout{tone=warn}\n\nChỉ mình câu này\n\n:::\n')
  })
})

describe('docHero trên đường xuất markdown', () => {
  it('giữ mô tả và nối badge bằng dấu ·', () => {
    const md = exportBlocksToMarkdown([
      {
        type: 'docHero',
        props: { data: JSON.stringify({ description: 'Bản đặc tả v1', badges: ['Web', 'API'] }) },
      },
    ] as unknown as PartialBlock[])

    expect(md).toContain('Bản đặc tả v1')
    expect(md).toContain('Web · API')
  })

  it('KHÔNG kéo theo nhãn nút "+ Nhãn" hay dấu × xoá badge', () => {
    const md = exportBlocksToMarkdown([
      { type: 'docHero', props: { data: JSON.stringify({ description: 'x', badges: ['A'] }) } },
    ] as unknown as PartialBlock[])

    expect(md).not.toContain('+ Nhãn')
    expect(md).not.toContain('×')
  })

  it('data hỏng → không ném, không sinh chữ rác', () => {
    const md = exportBlocksToMarkdown([
      { type: 'docHero', props: { data: 'khong-phai-json' } },
    ] as unknown as PartialBlock[])

    expect(md.trim()).toBe('')
  })
})

describe('docTag trên đường xuất markdown', () => {
  it('giữ nội dung nhãn, ra CHỮ ĐẬM chứ không ra heading', () => {
    // `<h4>` sẽ chèn nhãn vào mục lục của file markdown — và của mọi công cụ
    // đọc nó. Nhãn mục là một cái nhãn, không phải một cấp đề mục.
    const md = exportBlocksToMarkdown([
      { type: 'docTag', props: { text: 'Nhóm chức năng' } },
    ] as unknown as PartialBlock[])

    expect(md).toContain('Nhóm chức năng')
    expect(md).not.toMatch(/^#{1,6}\s/m)
  })

  it('prop hỏng → không ném, không sinh chữ rác', () => {
    const md = exportBlocksToMarkdown([
      { type: 'docTag', props: { text: 42 } },
    ] as unknown as PartialBlock[])

    expect(md.trim()).toBe('')
  })
})
