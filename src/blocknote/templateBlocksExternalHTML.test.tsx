import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import {
  FormQuestionExternalHTML,
  FormSummaryExternalHTML,
  QuoteTableExternalHTML,
} from './templateBlocksExternalHTML'
import { serializeQuestion, EMPTY_QUESTION } from './blocks/form/formModel'

function xuat(data: string) {
  // `toExternalHTML` chỉ đọc `block.props` — dựng đúng phần đó là đủ, không cần
  // editor thật. Truyền thẳng prop `block` (đúng kiểu component khai) thay vì
  // ép kiểu qua `never` rồi spread — spread một giá trị `never` là lỗi TS2698
  // (xem `src/components/Editor.test.tsx`, cùng cạm bẫy đã ghi lại ở đó).
  return render(<FormQuestionExternalHTML block={{ props: { data } }} />).container.textContent ?? ''
}

describe('markdown của trường nhập', () => {
  it('xuất câu hỏi kèm đáp án đã định dạng', () => {
    const data = serializeQuestion({
      ...EMPTY_QUESTION,
      prompt: 'Hạn chốt phương án',
      kind: 'date',
      answer: ['2026-08-20'],
    })
    const text = xuat(data)
    expect(text).toContain('Hạn chốt phương án')
    expect(text).toContain('20/08/2026')
    expect(text).not.toContain('xem bản đầy đủ trên web')
  })

  it('câu chưa trả lời vẫn xuất câu hỏi, ghi rõ còn trống', () => {
    const text = xuat(serializeQuestion({ ...EMPTY_QUESTION, prompt: 'Ràng buộc' }))
    expect(text).toContain('Ràng buộc')
    expect(text).toContain('Chưa trả lời')
  })

  it('bảng báo giá GIỮ dòng giữ chỗ — hai block cũ cố ý không xuất nội dung', () => {
    const text = render(<QuoteTableExternalHTML />).container.textContent ?? ''
    expect(text).toBe('[Bảng báo giá — xem bản đầy đủ trên web]')
  })
})

// Hai ca dưới đây kiểm riêng `FormSummaryExternalHTML` — đây là gate bắt lỗi
// nếu hàm này đọc sai/thiếu `props.frozen`.
describe('markdown của khối tổng hợp', () => {
  it('có props.frozen là chuỗi → render ra đúng chữ đó', () => {
    const frozen = '## Tổng hợp\n\nĐã trả lời 1/1 câu\n\n- **Hạn:** 20/08/2026'
    const props = { block: { props: { frozen } } }
    const text = render(<FormSummaryExternalHTML {...props} />).container.textContent ?? ''
    expect(text).toContain('Tổng hợp')
    expect(text).toContain('Đã trả lời 1/1 câu')
    expect(text).toContain('Hạn')
    expect(text).toContain('20/08/2026')
    expect(text).not.toContain('xem bản đầy đủ trên web')
  })

  it('KHÔNG có props.frozen → vẫn giữ dòng giữ chỗ cũ', () => {
    const props = { block: { props: {} } }
    const text = render(<FormSummaryExternalHTML {...props} />).container.textContent ?? ''
    expect(text).toBe('[Khối tổng hợp — xem bản đầy đủ trên web]')
  })
})
