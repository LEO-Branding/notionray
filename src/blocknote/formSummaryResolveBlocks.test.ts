import { describe, expect, it } from 'vitest'
import { resolveSummariesInBlocks } from './formSummaryResolveBlocks'
import { serializeQuestion, EMPTY_QUESTION } from './blocks/form/formModel'

const cauHoi = (patch: object) => ({
  id: 'q1',
  type: 'formQuestion',
  props: { data: serializeQuestion({ ...EMPTY_QUESTION, ...patch }) },
})

describe('resolveSummariesInBlocks', () => {
  it('nhét chuỗi tổng hợp vào prop của khối tổng hợp', () => {
    const blocks = [
      cauHoi({ key: 'Hạn', kind: 'date', answer: ['2026-08-20'] }),
      { id: 's1', type: 'formSummary', props: { data: JSON.stringify({ title: 'Tổng hợp' }) } },
    ]
    const out = resolveSummariesInBlocks(blocks) as typeof blocks
    const frozen = (out[1].props as Record<string, string>).frozen
    expect(frozen).toContain('## Tổng hợp')
    expect(frozen).toContain('Hạn')
    expect(frozen).toContain('20/08/2026')
  })

  it('không có khối tổng hợp thì trả về đúng mảng cũ, không sao chép thừa', () => {
    const blocks = [cauHoi({ key: 'A' })]
    expect(resolveSummariesInBlocks(blocks)[0]).toBe(blocks[0])
  })

  it('câu hỏi nằm trong block con vẫn được tính', () => {
    const blocks = [
      { id: 'c1', type: 'column', children: [cauHoi({ key: 'Trong cột', kind: 'check', answer: ['1'] })] },
      { id: 's1', type: 'formSummary', props: { data: '' } },
    ]
    const out = resolveSummariesInBlocks(blocks) as typeof blocks
    expect((out[1].props as Record<string, string>).frozen).toContain('Trong cột')
  })

  it('khối tổng hợp lồng trong con cũng được đóng băng', () => {
    const blocks = [
      cauHoi({ key: 'A', kind: 'check', answer: ['1'] }),
      { id: 'c1', type: 'column', children: [{ id: 's1', type: 'formSummary', props: { data: '' } }] },
    ]
    const out = resolveSummariesInBlocks(blocks) as Array<{ children?: Array<{ props: Record<string, string> }> }>
    expect(out[1].children?.[0].props.frozen).toContain('A')
  })

  // Hai ca dưới đây khoá lỗi tiêu đề đã lọt qua review: tiêu đề phải được
  // tính DUY NHẤT MỘT LẦN bằng `danhSach.find(...)` KHÔNG đệ quy, rồi gán CHUNG
  // cho mọi khối `formSummary` — khối lồng trong `children` luôn rơi về mặc
  // định, và nhiều khối trên cùng trang bị đồng hoá thành một tiêu đề. Nội
  // dung (phần đếm câu + danh sách) vẫn tính chung một lần cho cả trang — chỉ
  // tiêu đề là của riêng từng khối.

  it('khối tổng hợp lồng trong children giữ ĐÚNG tiêu đề riêng của nó, không rơi về mặc định', () => {
    const blocks = [
      cauHoi({ key: 'A', kind: 'check', answer: ['1'] }),
      {
        id: 'c1',
        type: 'column',
        children: [
          {
            id: 's1',
            type: 'formSummary',
            props: { data: JSON.stringify({ title: 'Tổng hợp riêng của cột' }) },
          },
        ],
      },
    ]
    const out = resolveSummariesInBlocks(blocks) as Array<{ children?: Array<{ props: Record<string, string> }> }>
    expect(out[1].children?.[0].props.frozen).toContain('## Tổng hợp riêng của cột')
  })

  it('nhiều khối tổng hợp trên cùng trang, mỗi khối giữ đúng tiêu đề của MÌNH', () => {
    const blocks = [
      cauHoi({ key: 'A', kind: 'check', answer: ['1'] }),
      { id: 's1', type: 'formSummary', props: { data: JSON.stringify({ title: 'Tổng hợp một' }) } },
      { id: 's2', type: 'formSummary', props: { data: JSON.stringify({ title: 'Tổng hợp hai' }) } },
    ]
    const out = resolveSummariesInBlocks(blocks) as typeof blocks
    const frozen1 = (out[1].props as Record<string, string>).frozen
    const frozen2 = (out[2].props as Record<string, string>).frozen
    expect(frozen1).toContain('## Tổng hợp một')
    expect(frozen2).toContain('## Tổng hợp hai')
    expect(frozen1).not.toContain('Tổng hợp hai')
    expect(frozen2).not.toContain('Tổng hợp một')
  })

  // Không ca nào ở trên khoá tính BẤT BIẾN của
  // mảng/đối tượng ĐẦU VÀO. Ca 'không có khối tổng hợp thì trả về đúng mảng
  // cũ' dùng `toBe` nhưng đi qua nhánh EARLY-RETURN — nhánh DUY NHẤT không
  // chạy `thay()` — nên không tính. Đây là kịch bản hỏng nặng nhất của cả
  // nhánh: nếu `thay()` mutate, nội dung đóng băng lọt thẳng vào Y.Doc của
  // người dùng rồi đồng bộ sang mọi máy qua CRDT — không phải lỗi hiển thị mà
  // là lỗi DỮ LIỆU. `formSummary` đặt ở cả cấp gốc lẫn trong `children` để ca
  // này đi qua đúng nhánh đệ quy `thay()` mà early-return không phủ tới.
  it('KHÔNG mutate mảng/khối đầu vào — formSummary ở cả cấp gốc lẫn trong children', () => {
    const blocks = [
      cauHoi({ key: 'A', kind: 'check', answer: ['1'] }),
      { id: 's1', type: 'formSummary', props: { data: JSON.stringify({ title: 'Gốc' }) } },
      {
        id: 'c1',
        type: 'column',
        children: [
          { id: 's2', type: 'formSummary', props: { data: JSON.stringify({ title: 'Trong con' }) } },
        ],
      },
    ]
    const truoc = JSON.stringify(blocks)

    resolveSummariesInBlocks(blocks)

    expect(JSON.stringify(blocks)).toBe(truoc)
  })
})
