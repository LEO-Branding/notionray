import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import type { ReactCustomBlockRenderProps } from '@blocknote/react'
import { dungNgonNgu } from '../../../test/ngonNgu'
import { FormQuestion } from './FormQuestion'
import { FormSummary } from './FormSummary'
import { EMPTY_QUESTION, serializeQuestion, type FormQuestionModel, type QuestionKind } from './formModel'
import { answerText, hienThiCauHoi } from './answerText'
import { buildSummary, summaryToMarkdown } from './formSummaryText'
import { chuTongHopFormUi } from './chuForm'
import { CheDoDienContext } from './cheDoDien'
import type { FormQuestionConfig, FormSummaryConfig } from '../../schema'
import type { BlockLike } from './formCollect'

const CHU_VIET = /[ÀÁÂÃÈÉÊÌÍÒÓÔÕÙÚÝàáâãèéêìíòóôõùúýĂăĐđĨĩŨũƠơƯưẠ-ỹ]/
const TEN_KHOA = /\beditor\.[a-zA-Z]/

beforeEach(() => dungNgonNgu('en'))
afterEach(() => dungNgonNgu('vi'))

const CAC_KIEU: QuestionKind[] = ['text', 'single', 'multi', 'select', 'number', 'date', 'scale', 'check']

function cauHoi(kind: QuestionKind, patch: Partial<FormQuestionModel> = {}): FormQuestionModel {
  return {
    ...EMPTY_QUESTION,
    kind,
    options: [{ id: 'a', label: 'Alpha' }],
    ...patch,
  }
}

function props(model: FormQuestionModel, isEditable: boolean) {
  const editor = { updateBlock: () => {}, insertBlocks: () => {}, removeBlocks: () => {}, isEditable }
  return {
    block: { id: 'q1', props: { data: serializeQuestion(model) } },
    editor,
  } as unknown as ReactCustomBlockRenderProps<FormQuestionConfig>
}

function khongLot(html: string) {
  expect(html).not.toMatch(CHU_VIET)
  expect(html).not.toMatch(TEN_KHOA)
}

function block(id: string, model: FormQuestionModel): BlockLike {
  return { id, type: 'formQuestion', props: { data: serializeQuestion(model) } }
}

function summaryProps(document: BlockLike[], isEditable = true) {
  const editor = {
    document,
    isEditable,
    updateBlock: () => {},
    onChange: () => () => {},
  }
  return { block: { id: 's1', props: { data: '' } }, editor } as unknown as ReactCustomBlockRenderProps<FormSummaryConfig>
}

describe('FormQuestion ở en', () => {
  it.each(CAC_KIEU)('chế độ sửa, kiểu %s: không chữ Việt, không tên khoá', (kind) => {
    const { container } = render(<FormQuestion {...props(cauHoi(kind), true)} />)
    khongLot(container.innerHTML)
  })

  it('chế độ sửa: nhãn kiểu câu hỏi và nút bằng tiếng Anh', () => {
    render(<FormQuestion {...props(cauHoi('single'), true)} />)
    expect(screen.getByRole('option', { name: 'Single choice' })).toBeInTheDocument()
    expect(screen.getByText('+ Question')).toBeInTheDocument()
    expect(screen.getByText('Delete question')).toBeInTheDocument()
    expect(screen.getByLabelText('Edit label of choice Alpha')).toBeInTheDocument()
  })

  it.each(CAC_KIEU)('chế độ đọc, kiểu %s, chưa trả lời: chữ Anh', (kind) => {
    const { container } = render(<FormQuestion {...props(cauHoi(kind), false)} />)
    khongLot(container.innerHTML)
    expect(container.textContent).toContain('Untitled question')
    expect(container.textContent).toContain('Not answered')
  })

  it('chế độ đọc, ô xác nhận đã tick: hiện "Yes"', () => {
    const { container } = render(<FormQuestion {...props(cauHoi('check', { answer: ['1'] }), false)} />)
    expect(container.textContent).toContain('Yes')
    khongLot(container.innerHTML)
  })

  it.each(CAC_KIEU)('chế độ điền, kiểu %s, bắt buộc: không chữ Việt, không tên khoá', (kind) => {
    const ctx = { traLoi: {}, dat: () => {}, dangKy: () => () => {}, loiBlockId: '', loiBlockIds: [] }
    const { container } = render(
      <CheDoDienContext.Provider value={ctx as never}>
        <FormQuestion {...props(cauHoi(kind, { batBuoc: true }), false)} />
      </CheDoDienContext.Provider>,
    )
    khongLot(container.innerHTML)
  })
})

describe('FormSummary ở en', () => {
  const traLoi = block('q1', cauHoi('text', { key: 'Budget', answer: ['100'] }))
  const chua = block('q2', cauHoi('text', { key: 'Owner' }))

  it('đếm dạng "Answered 1/2 questions · 1 question left"', () => {
    const { container } = render(<FormSummary {...summaryProps([traLoi, chua])} />)
    expect(screen.getByTestId('form-summary-count')).toHaveTextContent(
      'Answered 1/2 questions · 1 question left',
    )
    expect(screen.getByTestId('form-summary-unanswered')).toHaveTextContent('⚠ Not answered: Owner')
    expect(screen.getByDisplayValue('Summary')).toBeInTheDocument()
    khongLot(container.innerHTML)
  })

  it('số ít: "Answered 1/1 question"', () => {
    render(<FormSummary {...summaryProps([traLoi])} />)
    expect(screen.getByTestId('form-summary-count')).toHaveTextContent(/^Answered 1\/1 question$/)
  })

  it('trang không có câu hỏi và chế độ đọc: chữ Anh', () => {
    const { container } = render(<FormSummary {...summaryProps([{ id: 'p', type: 'paragraph' }], false)} />)
    expect(screen.getByTestId('form-summary-empty')).toHaveTextContent('No questions on this page')
    expect(screen.getByText('Copy MD')).toBeInTheDocument()
    khongLot(container.innerHTML)
  })
})

describe('chữ xuất không theo ngôn ngữ giao diện', () => {
  const kiemTra = cauHoi('check', { answer: ['1'] })

  it('answerText không truyền bộ chữ vẫn ra "Có" khi UI là en', () => {
    expect(answerText(kiemTra)).toBe('Có')
  })

  it('hienThiCauHoi không truyền bộ chữ giữ fallback tiếng Việt', () => {
    expect(hienThiCauHoi(cauHoi('text'))).toEqual({
      cauHoi: 'Câu hỏi chưa đặt tên',
      dapAn: 'Chưa trả lời',
      daTraLoi: false,
    })
  })

  it('summaryToMarkdown mặc định tiếng Việt, bộ chữ giao diện cho tiếng Anh', () => {
    const view = buildSummary([
      { id: 'q1', model: cauHoi('text', { key: 'Budget', answer: ['100'] }) },
      { id: 'q2', model: cauHoi('text', { key: 'Owner' }) },
    ])
    expect(summaryToMarkdown(view, 'Tổng hợp')).toContain('Đã trả lời 1/2 câu · 1 câu còn trống')
    expect(summaryToMarkdown(view, 'Tổng hợp')).toContain('⚠ Chưa trả lời: Owner')
    const en = summaryToMarkdown(view, 'Summary', undefined, chuTongHopFormUi())
    expect(en).toContain('Answered 1/2 questions · 1 question left')
    expect(en).toContain('⚠ Not answered: Owner')
  })
})
