import { describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactCustomBlockRenderProps } from '@blocknote/react'
import { FormSummary } from './FormSummary'
import { serializeQuestion, EMPTY_QUESTION, type FormQuestionModel } from './formModel'
import type { FormSummaryConfig } from '../../schema'
import type { BlockLike } from './formCollect'
import { CheDoDienContext } from './cheDoDien'

vi.mock('../../../utils/clipboardText', () => ({
  writeClipboardText: vi.fn().mockResolvedValue(undefined),
}))
import { writeClipboardText } from '../../../utils/clipboardText'

function cauHoi(id: string, model: Partial<FormQuestionModel>): BlockLike {
  return {
    id,
    type: 'formQuestion',
    props: { data: serializeQuestion({ ...EMPTY_QUESTION, ...model }) },
  }
}

const DA_TRA_LOI = cauHoi('q1', {
  key: 'Lưu trữ',
  kind: 'single',
  options: [{ id: 'pg', label: 'Postgres' }],
  answer: ['pg'],
})

const CHUA_TRA_LOI = cauHoi('q2', { key: 'Ngân sách', kind: 'text', answer: [''] })

/**
 * Editor giả có `document` thay đổi được và `onChange` thật sự phát tín hiệu —
 * đây là thứ cho phép ghim hành vi "tóm tắt cập nhật khi block khác đổi".
 */
function makeEditor(document: BlockLike[], isEditable = true) {
  let doc = document
  const listeners = new Set<() => void>()
  const editor = {
    get document() {
      return doc
    },
    isEditable,
    updateBlock: vi.fn(),
    onChange: (cb: () => void) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
  }
  const phatTinHieu = (next: BlockLike[]) => {
    doc = next
    for (const cb of listeners) cb()
  }
  return { editor, phatTinHieu, soListener: () => listeners.size }
}

function makeProps(document: BlockLike[], isEditable = true, data = '') {
  const { editor, phatTinHieu, soListener } = makeEditor(document, isEditable)
  const minimal = { block: { id: 's1', props: { data } }, editor }
  return {
    props: minimal as unknown as ReactCustomBlockRenderProps<FormSummaryConfig>,
    phatTinHieu,
    soListener,
    editor,
  }
}

describe('FormSummary', () => {
  it('hiện số câu đã trả lời trên tổng số', () => {
    const { props } = makeProps([DA_TRA_LOI, CHUA_TRA_LOI])
    render(<FormSummary {...props} />)
    expect(screen.getByTestId('form-summary-count')).toHaveTextContent(
      'Đã trả lời 1/2 câu · 1 câu còn trống',
    )
  })

  it('liệt kê nhãn và đáp án của câu đã trả lời', () => {
    const { props } = makeProps([DA_TRA_LOI])
    render(<FormSummary {...props} />)
    expect(screen.getByText('Lưu trữ')).toBeInTheDocument()
    expect(screen.getByText('Postgres')).toBeInTheDocument()
  })

  it('liệt kê riêng các câu còn trống', () => {
    const { props } = makeProps([DA_TRA_LOI, CHUA_TRA_LOI])
    render(<FormSummary {...props} />)
    expect(screen.getByTestId('form-summary-unanswered')).toHaveTextContent('Ngân sách')
  })

  it('trang chưa có câu hỏi nào thì hiện lời mời, không hiện bảng trống', () => {
    const { props } = makeProps([{ id: 'p1', type: 'paragraph' }])
    render(<FormSummary {...props} />)
    expect(screen.getByTestId('form-summary-empty')).toBeInTheDocument()
  })

  // ĐÂY LÀ TEST QUAN TRỌNG NHẤT CỦA TASK: thiếu subscribe thì nó đỏ.
  it('cập nhật khi câu trả lời ở block KHÁC thay đổi', () => {
    const { props, phatTinHieu } = makeProps([CHUA_TRA_LOI])
    render(<FormSummary {...props} />)
    expect(screen.getByTestId('form-summary-count')).toHaveTextContent('Đã trả lời 0/1 câu')

    act(() => {
      phatTinHieu([
        cauHoi('q2', { key: 'Ngân sách', kind: 'text', answer: ['200 triệu'] }),
      ])
    })

    expect(screen.getByTestId('form-summary-count')).toHaveTextContent('Đã trả lời 1/1 câu')
    expect(screen.getByText('200 triệu')).toBeInTheDocument()
  })

  it('huỷ đăng ký khi unmount (không rò listener)', () => {
    const { props, soListener } = makeProps([DA_TRA_LOI])
    const { unmount } = render(<FormSummary {...props} />)
    expect(soListener()).toBe(1)

    unmount()

    expect(soListener()).toBe(0)
  })

  // `docTieuDe` ở đây dùng `raw.title !== ''`
  // (không trim), còn `tieuDeCua` ở `formSummaryResolveBlocks.ts` (đường xuất
  // Markdown/PDF) dùng `title.trim() !== ''`. Gõ vài dấu cách vào ô tiêu đề rồi
  // rời ô: màn hình hiện tiêu đề TRẮNG (giữ nguyên chuỗi trắng), còn bản xuất
  // rơi về mặc định "Tổng hợp" — hai đường trả lời khác nhau cho cùng câu hỏi
  // "tiêu đề khối này là gì".
  it('tiêu đề chỉ toàn dấu cách coi như RỖNG — khớp luật của đường xuất', () => {
    const { props } = makeProps([DA_TRA_LOI], false, JSON.stringify({ title: '   ' }))
    const { container } = render(<FormSummary {...props} />)
    expect(container.querySelector('.form-summary-title-text')).toHaveTextContent('Tổng hợp')
  })

  it('nút sao chép ghi Markdown của đúng bản tóm tắt đang hiện', async () => {
    const user = userEvent.setup()
    const { props } = makeProps([DA_TRA_LOI, CHUA_TRA_LOI])
    render(<FormSummary {...props} />)

    await user.click(screen.getByTestId('form-summary-copy'))

    expect(writeClipboardText).toHaveBeenCalledWith(
      [
        '## Tổng hợp',
        '',
        'Đã trả lời 1/2 câu · 1 câu còn trống',
        '',
        '- **Lưu trữ:** Postgres',
        '',
        '⚠ Chưa trả lời: Ngân sách',
      ].join('\n'),
    )
  })

  it('nhãn "Đã chép" tự trở lại sau một nhịp, không dính vĩnh viễn', async () => {
    // fireEvent chứ KHÔNG userEvent: userEvent tự lên lịch delay giữa các sự
    // kiện con, cặp với fake timers thì click không bao giờ hoàn tất.
    vi.useFakeTimers()
    try {
      const { props } = makeProps([DA_TRA_LOI])
      render(<FormSummary {...props} />)

      await act(async () => {
        fireEvent.click(screen.getByTestId('form-summary-copy'))
      })
      expect(screen.getByTestId('form-summary-copy')).toHaveTextContent('Đã chép')

      await act(async () => {
        vi.advanceTimersByTime(2000)
      })

      expect(screen.getByTestId('form-summary-copy')).toHaveTextContent('Sao chép MD')
    } finally {
      vi.useRealTimers()
    }
  })

  it('sửa được tiêu đề khối và ghi vào data', async () => {
    const user = userEvent.setup()
    const { props, editor } = makeProps([DA_TRA_LOI])
    render(<FormSummary {...props} />)

    const o = screen.getByTestId('form-summary-title')
    await user.clear(o)
    await user.type(o, 'Tổng hợp kiến trúc')
    await user.tab()

    const [, patch] = editor.updateBlock.mock.calls[0]
    expect(JSON.parse(patch.props.data as string)).toEqual({ title: 'Tổng hợp kiến trúc' })
  })

  it('chế độ chỉ đọc: không có ô nhập tiêu đề, nhưng VẪN có nút sao chép', () => {
    const { props } = makeProps([DA_TRA_LOI], false)
    render(<FormSummary {...props} />)

    expect(screen.queryByTestId('form-summary-title')).not.toBeInTheDocument()
    expect(screen.getByTestId('form-summary-copy')).toBeInTheDocument()
  })

  it('chế độ điền: đếm theo context, không theo answer trong doc; ẩn nút Sao chép MD', () => {
    // q1 có answer của CHỦ sẵn trong doc (dùng làm checklist) — không được tính;
    // chỉ q2 có trong `traLoi` của người điền mới được đếm là đã trả lời.
    const { props } = makeProps([DA_TRA_LOI, CHUA_TRA_LOI], false)
    render(
      <CheDoDienContext.Provider value={{ traLoi: { q2: ['x'] }, dat: () => {}, loiBlockId: null }}>
        <FormSummary {...props} />
      </CheDoDienContext.Provider>,
    )
    expect(screen.getByTestId('form-summary-count')).toHaveTextContent('Đã trả lời 1/2 câu')
    expect(screen.queryByTestId('form-summary-copy')).toBeNull()
  })
})
