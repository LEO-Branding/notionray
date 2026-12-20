import { describe, expect, it } from 'vitest'
import { collectQuestions } from './formCollect'
import { serializeQuestion, EMPTY_QUESTION } from './formModel'

function cauHoi(id: string, prompt: string) {
  return {
    id,
    type: 'formQuestion',
    props: { data: serializeQuestion({ ...EMPTY_QUESTION, prompt }) },
  }
}

describe('collectQuestions', () => {
  it('mảng rỗng trả về mảng rỗng', () => {
    expect(collectQuestions([])).toEqual([])
  })

  it('chỉ lấy block type formQuestion, bỏ qua loại khác', () => {
    const blocks = [
      { id: 'p1', type: 'paragraph' },
      cauHoi('q1', 'Câu một'),
      { id: 'c1', type: 'quoteTable', props: { data: '{}' } },
    ]
    expect(collectQuestions(blocks).map((item) => item.id)).toEqual(['q1'])
  })

  it('giữ đúng thứ tự tài liệu', () => {
    const blocks = [cauHoi('q1', 'Một'), cauHoi('q2', 'Hai'), cauHoi('q3', 'Ba')]
    expect(collectQuestions(blocks).map((item) => item.model.prompt)).toEqual(['Một', 'Hai', 'Ba'])
  })

  it('quét cả block lồng trong children, cha đứng trước con', () => {
    const blocks = [
      { ...cauHoi('q1', 'Cha'), children: [cauHoi('q2', 'Con')] },
      cauHoi('q3', 'Sau'),
    ]
    expect(collectQuestions(blocks).map((item) => item.id)).toEqual(['q1', 'q2', 'q3'])
  })

  it('block formQuestion có data hỏng vẫn được thu, model là mặc định', () => {
    const blocks = [{ id: 'q1', type: 'formQuestion', props: { data: 'hỏng' } }]
    const [first] = collectQuestions(blocks)
    expect(first.model).toEqual(EMPTY_QUESTION)
  })

  it('block thiếu id bị bỏ qua (không có khoá ổn định để tham chiếu)', () => {
    const blocks = [{ type: 'formQuestion', props: { data: '' } }, cauHoi('q1', 'Có id')]
    expect(collectQuestions(blocks).map((item) => item.id)).toEqual(['q1'])
  })
})
