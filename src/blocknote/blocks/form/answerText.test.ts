import { describe, expect, it } from 'vitest'
import { EMPTY_QUESTION, type FormQuestionModel } from './formModel'
import { answerText, laDapAnNhieuDong } from './answerText'

function q(patch: Partial<FormQuestionModel>): FormQuestionModel {
  return { ...EMPTY_QUESTION, ...patch }
}

describe('answerText', () => {
  it('văn bản dài giữ nguyên xuống dòng', () => {
    expect(answerText(q({ kind: 'text', answer: ['dòng 1\ndòng 2'] }))).toBe('dòng 1\ndòng 2')
  })

  it('trắc nghiệm nối nhãn theo THỨ TỰ LỰA CHỌN, không theo thứ tự bấm', () => {
    const model = q({
      kind: 'multi',
      options: [
        { id: 'o1', label: 'A' },
        { id: 'o2', label: 'B' },
        { id: 'o3', label: 'C' },
      ],
      answer: ['o3', 'o1'],
    })
    expect(answerText(model)).toBe('A, C')
  })

  it('menu thả xuống dùng chung đường với trắc nghiệm', () => {
    const model = q({
      kind: 'select',
      options: [{ id: 'o1', label: 'Cao' }],
      answer: ['o1'],
    })
    expect(answerText(model)).toBe('Cao')
  })

  it('số kèm đơn vị khi có, không kèm khi rỗng', () => {
    expect(answerText(q({ kind: 'number', answer: ['8'], unit: 'giờ' }))).toBe('8 giờ')
    expect(answerText(q({ kind: 'number', answer: ['8'] }))).toBe('8')
  })

  it('ngày ISO ra dạng ngày Việt', () => {
    expect(answerText(q({ kind: 'date', answer: ['2026-08-20'] }))).toBe('20/08/2026')
  })

  it('ngày hỏng giữ nguyên chuỗi gốc — không bịa ra một ngày khác', () => {
    expect(answerText(q({ kind: 'date', answer: ['hôm qua'] }))).toBe('hôm qua')
  })

  it('thang điểm ra dạng phân số theo mốc trên', () => {
    expect(answerText(q({ kind: 'scale', answer: ['4'], scaleMax: 5 }))).toBe('4/5')
    expect(answerText(q({ kind: 'scale', answer: ['7'], scaleMax: 10 }))).toBe('7/10')
  })

  it('ô xác nhận ra Có hoặc rỗng', () => {
    expect(answerText(q({ kind: 'check', answer: ['1'] }))).toBe('Có')
    expect(answerText(q({ kind: 'check', answer: [] }))).toBe('')
  })

  it('chưa trả lời luôn ra chuỗi rỗng, ở mọi kiểu', () => {
    for (const kind of ['text', 'single', 'multi', 'select', 'number', 'date', 'scale'] as const) {
      expect(answerText(q({ kind, answer: [] }))).toBe('')
    }
  })

  it('chỉ văn bản dài mới xuống dòng', () => {
    expect(laDapAnNhieuDong(q({ kind: 'text' }))).toBe(true)
    expect(laDapAnNhieuDong(q({ kind: 'number' }))).toBe(false)
  })
})
