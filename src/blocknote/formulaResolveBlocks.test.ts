import { describe, expect, it } from 'vitest'
import { resolveFormulasInBlocks } from './formulaResolveBlocks'

const BANG_CO_CONG_THUC = [
  {
    id: 'b1',
    type: 'table',
    props: {},
    content: {
      type: 'tableContent',
      rows: [
        { cells: [[{ type: 'text', text: '8', styles: {} }]] },
        { cells: [[{ type: 'text', text: '20', styles: {} }]] },
        { cells: [[{ type: 'text', text: '=SUM(A1:A2)', styles: {} }]] },
      ],
    },
    children: [],
  },
]

function textOf(blocks: unknown, row: number): string {
  const rows = (blocks as typeof BANG_CO_CONG_THUC)[0].content.rows
  return (rows[row].cells[0] as { text: string }[])[0].text
}

describe('resolveFormulasInBlocks', () => {
  it('thay ô công thức bằng kết quả đã định dạng', () => {
    const resolved = resolveFormulasInBlocks(BANG_CO_CONG_THUC)
    expect(textOf(resolved, 2)).toBe('28')
  })

  it('không đụng ô dữ liệu', () => {
    const resolved = resolveFormulasInBlocks(BANG_CO_CONG_THUC)
    expect(textOf(resolved, 0)).toBe('8')
  })

  it('KHÔNG sửa mảng gốc', () => {
    resolveFormulasInBlocks(BANG_CO_CONG_THUC)
    expect(textOf(BANG_CO_CONG_THUC, 2)).toBe('=SUM(A1:A2)')
  })

  it('bảng không có công thức trả về nguyên vẹn', () => {
    const plain = [
      {
        id: 'b1',
        type: 'table',
        props: {},
        content: {
          type: 'tableContent',
          rows: [{ cells: [[{ type: 'text', text: '8', styles: {} }]] }],
        },
        children: [],
      },
    ]
    expect(resolveFormulasInBlocks(plain)).toEqual(plain)
  })

  it('ô lỗi xuất ra mã lỗi chứ không ném', () => {
    const loi = [
      {
        id: 'b1',
        type: 'table',
        props: {},
        content: {
          type: 'tableContent',
          rows: [{ cells: [[{ type: 'text', text: '=SUM(', styles: {} }]] }],
        },
        children: [],
      },
    ]
    expect(textOf(resolveFormulasInBlocks(loi), 0)).toBe('#CT')
  })

  it('ô mang #REF do dịch địa chỉ xuất ra đúng mã #REF', () => {
    // Đường xuất đọc `result.code`, nên mã nào tới màn hình thì mã đó vào file.
    // Trước bản vá, ô này xuất ra `#CT` — bản PDF gửi khách nói "sai cú pháp"
    // trong khi nguyên nhân thật là một hàng đã bị xoá.
    const refLoi = [
      {
        id: 'b1',
        type: 'table',
        props: {},
        content: {
          type: 'tableContent',
          rows: [{ cells: [[{ type: 'text', text: '=#REF+A1', styles: {} }]] }],
        },
        children: [],
      },
    ]
    expect(textOf(resolveFormulasInBlocks(refLoi), 0)).toBe('#REF')
  })

  it('ô có LINK vẫn được tính, không bị coi là ô rỗng', () => {
    // Số dán từ web vào ô bảng mang theo inline content `link` bọc text ở TRONG
    // `content`, không phải `text` ở ngoài. Đường màn hình đọc
    // `cellNode.textContent` nên vẫn thấy số; đường xuất file đọc `cellText` nên
    // thấy chuỗi rỗng → `SUM` ra 0. Hai đường ra hai con số khác nhau cho cùng
    // một bảng, và con số sai là con số đi vào PDF gửi khách.
    const coLink = [
      {
        id: 'b1',
        type: 'table',
        props: {},
        content: {
          type: 'tableContent',
          rows: [
            {
              cells: [
                [
                  {
                    type: 'link',
                    href: 'https://vi.dụ',
                    content: [{ type: 'text', text: '1.000.000', styles: {} }],
                  },
                ],
              ],
            },
            { cells: [[{ type: 'text', text: '=SUM(A1:A1)', styles: {} }]] },
          ],
        },
        children: [],
      },
    ]
    expect(textOf(resolveFormulasInBlocks(coLink), 1)).toBe('1.000.000')
  })

  it('ô văn xuôi mở đầu bằng "=>" giữ nguyên chữ, không bị thay bằng mã lỗi', () => {
    // `=>` là ký hiệu người Việt hay gõ trong bảng. Nó lọt vào diện "công thức"
    // chỉ vì bắt đầu bằng `=`, rồi tokenizer vấp ký tự tiếp theo và ô bị GHI ĐÈ
    // bằng `#CT` khi xuất file — câu văn biến mất khỏi PDF, không hoàn tác được.
    // Mất chữ trong file gửi khách tệ hơn hẳn một ô hiện sai trên màn hình.
    const vanXuoi = [
      {
        id: 'b1',
        type: 'table',
        props: {},
        content: {
          type: 'tableContent',
          rows: [{ cells: [[{ type: 'text', text: '=> ưu tiên cao', styles: {} }]] }],
        },
        children: [],
      },
    ]
    expect(textOf(resolveFormulasInBlocks(vanXuoi), 0)).toBe('=> ưu tiên cao')
  })

  it('bảng công thức nằm trong children của block khác vẫn ra kết quả', () => {
    // Bảng thụt vào trong một mục danh sách là cấu trúc hợp lệ và đã có tiền lệ
    // (mermaid/chart lồng list ở `markdownExport.test.ts`). Nhánh đệ quy vào
    // `children` không có ca nào chạm tới: gỡ hẳn dòng đệ quy đi thì mọi test
    // còn lại vẫn xanh, còn bảng lồng thì xuất ra nguyên văn `=SUM(...)`.
    const long = [
      {
        id: 'l1',
        type: 'bulletListItem',
        props: {},
        content: [{ type: 'text', text: 'Mục có bảng con', styles: {} }],
        children: BANG_CO_CONG_THUC,
      },
    ]
    const resolved = resolveFormulasInBlocks(long) as typeof long
    expect(textOf(resolved[0].children, 2)).toBe('28')
  })

  it('block không phải bảng đi qua nguyên vẹn', () => {
    const doan = [{ id: 'p1', type: 'paragraph', props: {}, content: [], children: [] }]
    expect(resolveFormulasInBlocks(doan)).toEqual(doan)
  })
})
