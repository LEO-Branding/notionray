import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it, vi } from 'vitest'
import { StrictMode } from 'react'
import { cleanup, render, screen, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactCustomBlockRenderProps } from '@blocknote/react'
import { FormQuestion } from './FormQuestion'
import { serializeQuestion, EMPTY_QUESTION, type FormQuestionModel } from './formModel'
import type { FormQuestionConfig } from '../../schema'
import { CheDoDienContext } from './cheDoDien'

function makeProps(model: Partial<FormQuestionModel>, isEditable = true) {
  const updateBlock = vi.fn()
  const insertBlocks = vi.fn()
  const removeBlocks = vi.fn()
  const minimal = {
    block: { id: 'q1', props: { data: serializeQuestion({ ...EMPTY_QUESTION, ...model }) } },
    editor: { updateBlock, insertBlocks, removeBlocks, isEditable },
  }
  return {
    props: minimal as unknown as ReactCustomBlockRenderProps<FormQuestionConfig>,
    updateBlock,
    insertBlocks,
    removeBlocks,
  }
}

/** Đọc model đã ghi ở lần gọi updateBlock cuối cùng. */
function modelDaGhi(updateBlock: ReturnType<typeof vi.fn>): FormQuestionModel {
  const calls = updateBlock.mock.calls
  const [, patch] = calls[calls.length - 1]
  return JSON.parse(patch.props.data as string) as FormQuestionModel
}

const MOT_LUA_CHON: Partial<FormQuestionModel> = {
  prompt: 'Dùng cơ sở dữ liệu nào?',
  kind: 'single',
  options: [
    { id: 'pg', label: 'Postgres' },
    { id: 'my', label: 'MySQL' },
  ],
}

describe('FormQuestion — chế độ sửa', () => {
  it('hiện câu hỏi và các lựa chọn', () => {
    const { props } = makeProps(MOT_LUA_CHON)
    render(<FormQuestion {...props} />)
    expect(screen.getByDisplayValue('Dùng cơ sở dữ liệu nào?')).toBeInTheDocument()
    expect(screen.getByLabelText('Postgres')).toBeInTheDocument()
    expect(screen.getByLabelText('MySQL')).toBeInTheDocument()
  })

  it('chọn một lựa chọn ghi đúng option.id vào answer', async () => {
    const user = userEvent.setup()
    const { props, updateBlock } = makeProps(MOT_LUA_CHON)
    render(<FormQuestion {...props} />)

    await user.click(screen.getByLabelText('MySQL'))

    expect(modelDaGhi(updateBlock).answer).toEqual(['my'])
  })

  it('câu một-lựa-chọn: chọn cái thứ hai thay thế cái thứ nhất', async () => {
    const user = userEvent.setup()
    const { props, updateBlock } = makeProps({ ...MOT_LUA_CHON, answer: ['pg'] })
    render(<FormQuestion {...props} />)

    await user.click(screen.getByLabelText('MySQL'))

    expect(modelDaGhi(updateBlock).answer).toEqual(['my'])
  })

  it('câu nhiều-lựa-chọn: chọn thêm thì cộng dồn, bấm lại thì bỏ chọn', async () => {
    const user = userEvent.setup()
    const { props, updateBlock } = makeProps({
      ...MOT_LUA_CHON,
      kind: 'multi',
      answer: ['pg'],
    })
    render(<FormQuestion {...props} />)

    await user.click(screen.getByLabelText('MySQL'))
    expect(modelDaGhi(updateBlock).answer).toEqual(['pg', 'my'])

    await user.click(screen.getByLabelText('Postgres'))
    // `updateBlock` là mock, không ghi ngược vào `block.props.data` nên `model`
    // trong component đứng yên ở `answer: ['pg']` suốt cả test (không thấy write
    // của lần click trước). Bấm lại Postgres gỡ chính 'pg' khỏi mảng đó, còn lại
    // rỗng — ca này ghim nhánh bỏ-chọn, không phải ghim tích luỹ hai bước.
    expect(modelDaGhi(updateBlock).answer).toEqual([])
  })

  it('câu văn bản hiện textarea và ghi nội dung khi rời ô', async () => {
    const user = userEvent.setup()
    const { props, updateBlock } = makeProps({ kind: 'text', prompt: 'Ràng buộc?' })
    render(<FormQuestion {...props} />)

    const o = screen.getByTestId('form-question-text')
    await user.type(o, 'VPS 2GB')
    await user.tab()

    expect(modelDaGhi(updateBlock).answer).toEqual(['VPS 2GB'])
  })

  it('đổi kiểu câu hỏi ghi kind mới', async () => {
    const user = userEvent.setup()
    const { props, updateBlock } = makeProps({ kind: 'text' })
    render(<FormQuestion {...props} />)

    await user.selectOptions(screen.getByTestId('form-question-kind'), 'multi')

    expect(modelDaGhi(updateBlock).kind).toBe('multi')
  })

  it('thêm lựa chọn tạo option mới có id khác các option cũ', async () => {
    const user = userEvent.setup()
    const { props, updateBlock } = makeProps(MOT_LUA_CHON)
    render(<FormQuestion {...props} />)

    await user.click(screen.getByTestId('form-question-add-option'))

    const options = modelDaGhi(updateBlock).options
    expect(options).toHaveLength(3)
    expect(new Set(options.map((o) => o.id)).size).toBe(3)
  })

  it('xoá lựa chọn cũng gỡ id đó khỏi answer', async () => {
    const user = userEvent.setup()
    const { props, updateBlock } = makeProps({ ...MOT_LUA_CHON, answer: ['my'] })
    render(<FormQuestion {...props} />)

    await user.click(screen.getByTestId('form-question-remove-option-my'))

    const model = modelDaGhi(updateBlock)
    expect(model.options.map((o) => o.id)).toEqual(['pg'])
    expect(model.answer).toEqual([])
  })

  it('nút "+ Câu hỏi" chèn một block formQuestion rỗng ngay sau block hiện tại', async () => {
    const user = userEvent.setup()
    const { props, insertBlocks } = makeProps(MOT_LUA_CHON)
    render(<FormQuestion {...props} />)

    await user.click(screen.getByTestId('form-question-add'))

    expect(insertBlocks).toHaveBeenCalledWith(
      [{ type: 'formQuestion', props: { data: '' } }],
      'q1',
      'after',
    )
  })

  it('nút xoá câu gỡ đúng block hiện tại', async () => {
    const user = userEvent.setup()
    const { props, removeBlocks } = makeProps(MOT_LUA_CHON)
    render(<FormQuestion {...props} />)

    await user.click(screen.getByTestId('form-question-remove'))

    expect(removeBlocks).toHaveBeenCalledWith(['q1'])
  })

  it('ô tick "Bắt buộc" ghi batBuoc, KHÔNG đụng trường khác', async () => {
    const { props, updateBlock } = makeProps(MOT_LUA_CHON)
    render(<FormQuestion {...props} />)
    const o = screen.getByTestId('form-question-bat-buoc')
    expect(o).not.toBeChecked()
    await userEvent.click(o)
    const m = modelDaGhi(updateBlock)
    expect(m.batBuoc).toBe(true)
    expect(m.options).toEqual(MOT_LUA_CHON.options)
  })
  // Câu single/multi/select không có lựa chọn CÓ NHÃN thì `daTraLoi`
  // (server) và `isAnswered` (client) đều không bao giờ true → bật Bắt buộc là
  // khoá form với mọi khách. Ô tick phải khoá + có lời giải thích.
  it('single/multi/select chưa có lựa chọn có nhãn → ô "Bắt buộc" disabled kèm title giải thích; có nhãn → mở; text không bị khoá', () => {
    for (const kind of ['single', 'multi', 'select'] as const) {
      const { props } = makeProps({ kind, prompt: 'Hỏi?', options: [] })
      const r = render(<FormQuestion {...props} />)
      const o = screen.getByTestId('form-question-bat-buoc')
      expect(o).toBeDisabled()
      expect(o.closest('label')).toHaveAttribute('title', expect.stringContaining('lựa chọn'))
      r.unmount()
      // Nhãn toàn khoảng trắng cũng là "không có nhãn" (cùng luật `isAnswered`).
      const trang = makeProps({ kind, prompt: 'Hỏi?', options: [{ id: 'o1', label: '   ' }] })
      const r2 = render(<FormQuestion {...trang.props} />)
      expect(screen.getByTestId('form-question-bat-buoc')).toBeDisabled()
      r2.unmount()
      const co = makeProps({ kind, prompt: 'Hỏi?', options: [{ id: 'o1', label: 'A' }] })
      const r3 = render(<FormQuestion {...co.props} />)
      expect(screen.getByTestId('form-question-bat-buoc')).not.toBeDisabled()
      expect(screen.getByTestId('form-question-bat-buoc').closest('label')).not.toHaveAttribute('title')
      r3.unmount()
    }
    const { props } = makeProps({ kind: 'text', prompt: 'Hỏi?', options: [] })
    const r4 = render(<FormQuestion {...props} />)
    expect(screen.getByTestId('form-question-bat-buoc')).not.toBeDisabled()
    r4.unmount()
    // Đã bật rồi mới xoá hết nhãn: vẫn phải TẮT được, không thì kẹt bắt buộc vĩnh viễn.
    const daBat = makeProps({ kind: 'single', prompt: 'Hỏi?', options: [], batBuoc: true })
    render(<FormQuestion {...daBat.props} />)
    expect(screen.getByTestId('form-question-bat-buoc')).not.toBeDisabled()
  })
})

describe('FormQuestion — chế độ chỉ đọc', () => {
  it('không có ô nhập, nút thêm/xoá nào', () => {
    const { props } = makeProps({ ...MOT_LUA_CHON, answer: ['pg'] }, false)
    const { container } = render(<FormQuestion {...props} />)

    expect(container.querySelectorAll('input, textarea, select, button')).toHaveLength(0)
  })

  it('vẫn hiện câu hỏi và đáp án đã chọn dưới dạng chữ', () => {
    const { props } = makeProps({ ...MOT_LUA_CHON, answer: ['pg'] }, false)
    render(<FormQuestion {...props} />)

    expect(screen.getByText('Dùng cơ sở dữ liệu nào?')).toBeInTheDocument()
    expect(screen.getByText('Postgres')).toBeInTheDocument()
  })

  it('câu chưa trả lời hiện dấu nhắc "Chưa trả lời"', () => {
    const { props } = makeProps(MOT_LUA_CHON, false)
    render(<FormQuestion {...props} />)

    expect(screen.getByText('Chưa trả lời')).toBeInTheDocument()
  })
})

describe('tám kiểu trong block', () => {
  it('dropdown kiểu có đủ tám mục', () => {
    const { props } = makeProps({ kind: 'text' })
    render(<FormQuestion {...props} />)
    const chon = screen.getByTestId<HTMLSelectElement>('form-question-kind')
    expect(Array.from(chon.options).map((o) => o.value)).toEqual([
      'text',
      'single',
      'multi',
      'select',
      'number',
      'date',
      'scale',
      'check',
    ])
  })

  it('menu thả xuống: chọn một giá trị ghi đúng id lựa chọn', () => {
    const { props, updateBlock } = makeProps({
      kind: 'select',
      options: [
        { id: 'o1', label: 'Cao' },
        { id: 'o2', label: 'Thấp' },
      ],
    })
    render(<FormQuestion {...props} />)
    fireEvent.change(screen.getByTestId('form-question-select'), { target: { value: 'o2' } })
    expect(modelDaGhi(updateBlock)).toMatchObject({ answer: ['o2'] })
  })

  it('menu thả xuống vẫn sửa được danh sách lựa chọn', () => {
    const { props } = makeProps({ kind: 'select', options: [{ id: 'o1', label: 'A' }] })
    render(<FormQuestion {...props} />)
    expect(screen.getByTestId('form-question-add-option')).toBeInTheDocument()
  })

  it('chế độ đọc hiện đáp án đã định dạng cho kiểu mới', () => {
    const { props } = makeProps(
      { kind: 'date', answer: ['2026-08-20'], prompt: 'Hạn chốt' },
      false,
    )
    render(<FormQuestion {...props} />)
    expect(screen.getByText('20/08/2026')).toBeInTheDocument()
  })

  it('chế độ đọc của ô xác nhận chưa tick vẫn nói "Chưa trả lời"', () => {
    const { props } = makeProps({ kind: 'check', prompt: 'Đã duyệt' }, false)
    render(<FormQuestion {...props} />)
    expect(screen.getByText('Chưa trả lời')).toBeInTheDocument()
  })

  it('KHÔNG ô nhập nào trong block dùng defaultValue', () => {
    // Ô uncontrolled không cập nhật khi dữ liệu đổi từ máy khác hoặc khi undo.
    // Quét chính mã nguồn vì đây là ràng buộc về CÁCH VIẾT, không quan sát được
    // qua DOM sau một lần render.
    // `fileURLToPath` chứ không phải `new URL(...)` thẳng vào `readFileSync`:
    // trên Windows, URL tương đối dựng từ `import.meta.url` không có scheme
    // `file:` mà `readFileSync` chấp nhận.
    // Quét CẢ `QuestionInputs.tsx`: bốn ô nhập của số/ngày/thang/tick nằm ở đó
    // chứ không ở file này, và docstring của nó cũng tuyên bố đúng ràng buộc
    // này — lưới chỉ quét một file thì phần lớn ô nhập của block không được
    // canh chút nào.
    // Khớp `defaultValue=` (dạng JSX thật) chứ không phải chuỗi trần
    // 'defaultValue': docstring của `QuestionInputs.tsx` có nhắc TÊN thuộc tính
    // này để tuyên bố chính ràng buộc đang được canh, khớp trần sẽ đỏ vì
    // comment thay vì vì mã.
    const thuMuc = path.dirname(fileURLToPath(import.meta.url))
    for (const ten of ['FormQuestion.tsx', 'QuestionInputs.tsx']) {
      const nguon = readFileSync(path.join(thuMuc, ten), 'utf8')
      expect(nguon, `${ten} dùng defaultValue`).not.toMatch(/defaultValue\s*=/)
    }
  })
})

describe('đổi kiểu câu hỏi và đáp án cũ', () => {
  it('đổi sang kiểu không có lựa chọn thì xoá đáp án cũ', async () => {
    // "Chưa rõ" là văn bản của kiểu `text`, không khớp option.id nào của kiểu
    // `check` — giữ nguyên sẽ khiến `isAnswered`/`answerText` đọc nhầm thành
    // đã trả lời "Có" dù ô tick ở chế độ soạn vẫn chưa tick.
    const user = userEvent.setup()
    const { props, updateBlock } = makeProps({ kind: 'text', answer: ['Chưa rõ'] })
    render(<FormQuestion {...props} />)

    await user.selectOptions(screen.getByTestId('form-question-kind'), 'check')

    expect(modelDaGhi(updateBlock).answer).toEqual([])
  })

  it('đổi giữa hai kiểu cùng có danh sách lựa chọn thì giữ nguyên đáp án', async () => {
    // `single` -> `multi` đều thuộc COKY_LUA_CHON và dùng chung `option.id` làm
    // đáp án — đúng hành vi `parseQuestion` đã giữ khi cắt `multi -> single`
    // còn 1 phần tử, không phải một quy tắc mới.
    const user = userEvent.setup()
    const { props, updateBlock } = makeProps({ ...MOT_LUA_CHON, answer: ['pg'] })
    render(<FormQuestion {...props} />)

    await user.selectOptions(screen.getByTestId('form-question-kind'), 'multi')

    expect(modelDaGhi(updateBlock).answer).toEqual(['pg'])
  })
})

describe('ba ô controlled: theo model, không rò bản nháp', () => {
  it('ô prompt và key đi theo model khi dữ liệu đổi từ ngoài (rerender)', () => {
    const { props } = makeProps({ prompt: 'Bản cũ', key: 'K cũ' })
    const { rerender } = render(<FormQuestion {...props} />)
    expect(screen.getByTestId('form-question-prompt')).toHaveValue('Bản cũ')
    expect(screen.getByTestId('form-question-key')).toHaveValue('K cũ')

    const { props: propsMoi } = makeProps({ prompt: 'Bản mới từ máy khác', key: 'K mới' })
    rerender(<FormQuestion {...propsMoi} />)

    expect(screen.getByTestId('form-question-prompt')).toHaveValue('Bản mới từ máy khác')
    expect(screen.getByTestId('form-question-key')).toHaveValue('K mới')
  })

  it('sửa nhãn lựa chọn rồi chuyển sang ô khác: model ghi đúng ô đang sửa, ô kia không rò bản nháp', async () => {
    const user = userEvent.setup()
    const { props, updateBlock } = makeProps(MOT_LUA_CHON)
    render(<FormQuestion {...props} />)

    const o1 = screen.getByTestId('form-question-option-label-pg')
    const o2 = screen.getByTestId('form-question-option-label-my')

    await user.clear(o1)
    await user.type(o1, 'PostgreSQL')
    // Đang gõ dở o1, chưa blur: ô o2 không được hiện bản nháp của o1.
    expect(o2).toHaveValue('MySQL')

    await user.click(o2)
    // Blur o1 commit đúng option 'pg', không lẫn sang 'my'.
    expect(modelDaGhi(updateBlock).options).toContainEqual({ id: 'pg', label: 'PostgreSQL' })
    expect(o2).toHaveValue('MySQL')
  })

  it('xoá trắng nhãn lựa chọn rồi rời ô: giữ nhãn cũ, KHÔNG ghi nhãn rỗng', async () => {
    // Nhãn rỗng dựng ra một trạng thái không ai đọc ra được: `isAnswered` vẫn
    // tính câu này ĐÃ trả lời (đáp án khớp `option.id`), nhưng `answerText`
    // dựng chuỗi từ NHÃN nên trả về rỗng — block ở chế độ đọc hiện "Chưa trả
    // lời", khối Tổng hợp lại xếp vào nhóm đã trả lời, và đáp án biến mất khỏi
    // ô tìm kiếm. Chặn ngay tại chỗ ghi là rẻ nhất.
    const user = userEvent.setup()
    const { props, updateBlock } = makeProps(MOT_LUA_CHON)
    render(<FormQuestion {...props} />)

    const o1 = screen.getByTestId('form-question-option-label-pg')
    await user.clear(o1)
    await user.click(screen.getByTestId('form-question-option-label-my'))

    expect(o1).toHaveValue('Postgres')
    for (const goi of updateBlock.mock.calls) {
      const options = (JSON.parse(goi[1].props.data) as FormQuestionModel).options
      expect(options.every((o) => o.label.trim() !== '')).toBe(true)
    }
  })

  it('nhãn lựa chọn chỉ có khoảng trắng cũng bị coi là rỗng', async () => {
    const user = userEvent.setup()
    const { props, updateBlock } = makeProps(MOT_LUA_CHON)
    render(<FormQuestion {...props} />)

    const o1 = screen.getByTestId('form-question-option-label-pg')
    await user.clear(o1)
    await user.type(o1, '   ')
    await user.click(screen.getByTestId('form-question-option-label-my'))

    expect(o1).toHaveValue('Postgres')
    for (const goi of updateBlock.mock.calls) {
      const options = (JSON.parse(goi[1].props.data) as FormQuestionModel).options
      expect(options.every((o) => o.label.trim() !== '')).toBe(true)
    }
  })
})

describe('FormQuestion — chế độ điền (context) và chỉ đọc', () => {
  function renderDien(
    model: Partial<FormQuestionModel>,
    traLoi: Record<string, string[]> = {},
    loiBlockId: string | null = null,
    dangKy?: (blockId: string, daTraLoi: boolean) => () => void,
  ) {
    const { props, updateBlock } = makeProps(model, false)
    const dat = vi.fn()
    const r = render(
      <CheDoDienContext.Provider value={{ traLoi, dat, loiBlockId, dangKy }}>
        <FormQuestion {...props} />
      </CheDoDienContext.Provider>,
    )
    return { updateBlock, dat, unmount: r.unmount, rerender: r.rerender, props }
  }
  it('loiBlockId trùng block.id → khối có class is-loi, CONTROL mang aria-invalid (không phải div); khác thì không', () => {
    renderDien({ kind: 'text', prompt: 'Hỏi?' }, {}, 'q1')
    const khoi = screen.getByTestId('form-question')
    expect(khoi).toHaveClass('is-loi')
    expect(khoi).not.toHaveAttribute('aria-invalid')
    expect(screen.getByTestId('form-question-text')).toHaveAttribute('aria-invalid', 'true')
    cleanup()
    renderDien({ kind: 'single', prompt: 'Hỏi?', options: [{ id: 'o1', label: 'A' }] }, {}, 'q1')
    expect(screen.getByRole('radiogroup')).toHaveAttribute('aria-invalid', 'true')
    cleanup()
    renderDien({ kind: 'text', prompt: 'Hỏi?' }, {}, 'q9')
    expect(screen.getByTestId('form-question')).not.toHaveClass('is-loi')
    expect(screen.getByTestId('form-question-text')).not.toHaveAttribute('aria-invalid')
  })
  // Nhiều câu thiếu cùng lúc → FormDien đưa `loiBlockIds`; block
  // nằm trong danh sách đó bị đánh dấu dù `loiBlockId` (câu đầu) là block khác.
  it('loiBlockIds chứa block.id (loiBlockId là block khác) → vẫn is-loi + aria-invalid; không chứa → không', () => {
    const { props } = makeProps({ kind: 'text', prompt: 'Hỏi?' }, false)
    const r = render(
      <CheDoDienContext.Provider value={{ traLoi: {}, dat: vi.fn(), loiBlockId: 'q0', loiBlockIds: ['q0', 'q1'] }}>
        <FormQuestion {...props} />
      </CheDoDienContext.Provider>,
    )
    expect(screen.getByTestId('form-question')).toHaveClass('is-loi')
    expect(screen.getByTestId('form-question-text')).toHaveAttribute('aria-invalid', 'true')
    r.unmount()
    render(
      <CheDoDienContext.Provider value={{ traLoi: {}, dat: vi.fn(), loiBlockId: 'q0', loiBlockIds: ['q0'] }}>
        <FormQuestion {...props} />
      </CheDoDienContext.Provider>,
    )
    expect(screen.getByTestId('form-question')).not.toHaveClass('is-loi')
  })
  it('không context, không editable → chỉ đọc như cũ (không input)', () => {
    const { props } = makeProps({ kind: 'text', prompt: 'Hỏi?', answer: ['đáp'] }, false)
    render(<FormQuestion {...props} />)
    expect(screen.getByText('Hỏi?')).toBeInTheDocument()
    expect(screen.getByText('đáp')).toBeInTheDocument()
    expect(screen.queryByTestId('form-question-text')).toBeNull()
  })
  it('có context → prompt tĩnh + input; câu trả lời của CHỦ không hiện; ghi vào context, KHÔNG updateBlock', () => {
    const { updateBlock, dat } = renderDien({ kind: 'text', prompt: 'Hỏi?', answer: ['bí mật của chủ'] })
    expect(screen.getByText('Hỏi?')).toBeInTheDocument()
    expect(screen.queryByText('bí mật của chủ')).toBeNull()
    expect(screen.queryByTestId('form-question-prompt')).toBeNull() // không có ô sửa prompt
    const o = screen.getByTestId<HTMLTextAreaElement>('form-question-text')
    expect(o.value).toBe('')
    fireEvent.change(o, { target: { value: 'của khách' } })
    fireEvent.blur(o)
    expect(dat).toHaveBeenCalledWith('q1', ['của khách'])
    expect(updateBlock).not.toHaveBeenCalled()
  })
  it('đọc câu trả lời từ context theo block.id', () => {
    renderDien({ kind: 'single', options: [{ id: 'o1', label: 'A' }, { id: 'o2', label: 'B' }] }, { q1: ['o2'] })
    expect(screen.getByRole('radio', { name: 'B' })).toBeChecked()
  })
  it('prompt rỗng → hiện "Câu hỏi" để không có block trống vô danh', () => {
    renderDien({ kind: 'text', prompt: '' })
    expect(screen.getByText('Câu hỏi')).toBeInTheDocument()
  })

  it('batBuoc: nhánh điền hiện dấu * (sr-only "bắt buộc") và control có aria-required; nhánh chỉ đọc cũng có *; không bắt buộc thì không', () => {
    // điền
    renderDien({ ...MOT_LUA_CHON, batBuoc: true })
    expect(screen.getByText('*')).toBeInTheDocument()
    expect(screen.getByText('(bắt buộc)')).toHaveClass('sr-only')
    expect(screen.getByRole('radiogroup')).toHaveAttribute('aria-required', 'true')
    cleanup()
    renderDien({ ...MOT_LUA_CHON, batBuoc: false })
    expect(screen.queryByText('*')).toBeNull()
    expect(screen.getByRole('radiogroup')).not.toHaveAttribute('aria-required')
    cleanup()
    // chỉ đọc
    const { props } = makeProps({ ...MOT_LUA_CHON, batBuoc: true }, false)
    render(<FormQuestion {...props} />)
    expect(screen.getByText('*')).toBeInTheDocument()
  })

  it('batBuoc → gọi dangKy(block.id, false) khi mount (chưa trả lời), gọi hàm huỷ khi unmount', () => {
    const huy = vi.fn()
    const dangKy = vi.fn((_blockId: string, _daTraLoi: boolean) => huy)
    const { unmount, rerender, props } = renderDien({ kind: 'text', prompt: 'Hỏi?', batBuoc: true }, {}, null, dangKy)
    expect(dangKy).toHaveBeenCalledTimes(1)
    expect(dangKy.mock.calls[0]).toEqual(['q1', false])
    expect(huy).not.toHaveBeenCalled()
    // Rerender cùng props KHÔNG đăng ký lại — giết mutant "daTraLoi không nhớ giá trị cũ".
    rerender(<CheDoDienContext.Provider value={{ traLoi: {}, dat: vi.fn(), loiBlockId: null, dangKy }}><FormQuestion {...props} /></CheDoDienContext.Provider>)
    expect(dangKy).toHaveBeenCalledTimes(1)
    expect(huy).not.toHaveBeenCalled()
    unmount()
    expect(huy).toHaveBeenCalledTimes(1)
  })
  it('batBuoc, đổi câu trả lời (rỗng → có nội dung) → huỷ đăng ký cũ rồi báo danh lại với true', () => {
    const huy = vi.fn()
    const dangKy = vi.fn((_blockId: string, _daTraLoi: boolean) => huy)
    const { rerender, props } = renderDien({ kind: 'text', prompt: 'Hỏi?', batBuoc: true }, {}, null, dangKy)
    expect(dangKy).toHaveBeenCalledTimes(1)
    expect(dangKy.mock.calls[0]).toEqual(['q1', false])
    rerender(
      <CheDoDienContext.Provider value={{ traLoi: { q1: ['x'] }, dat: vi.fn(), loiBlockId: null, dangKy }}>
        <FormQuestion {...props} />
      </CheDoDienContext.Provider>,
    )
    expect(huy).toHaveBeenCalledTimes(1)
    expect(dangKy).toHaveBeenCalledTimes(2)
    expect(dangKy.mock.calls[1]).toEqual(['q1', true])
  })
  it('batBuoc, xoá câu trả lời (có nội dung → rỗng) → báo danh lại với false, không "dính" true', () => {
    const huy = vi.fn()
    const dangKy = vi.fn((_blockId: string, _daTraLoi: boolean) => huy)
    const { rerender, props } = renderDien({ kind: 'text', prompt: 'Hỏi?', batBuoc: true }, { q1: ['x'] }, null, dangKy)
    expect(dangKy.mock.calls[0]).toEqual(['q1', true])
    rerender(
      <CheDoDienContext.Provider value={{ traLoi: {}, dat: vi.fn(), loiBlockId: null, dangKy }}>
        <FormQuestion {...props} />
      </CheDoDienContext.Provider>,
    )
    expect(huy).toHaveBeenCalledTimes(1)
    expect(dangKy).toHaveBeenCalledTimes(2)
    expect(dangKy.mock.calls[1]).toEqual(['q1', false])
  })
  it('không batBuoc → không gọi dangKy', () => {
    const dangKy = vi.fn(() => () => {})
    renderDien({ kind: 'text', prompt: 'Hỏi?' }, {}, null, dangKy)
    expect(dangKy).not.toHaveBeenCalled()
  })
  it('context không có dangKy (test cũ / provider tối thiểu) → không ném', () => {
    expect(() => renderDien({ kind: 'text', prompt: 'Hỏi?', batBuoc: true })).not.toThrow()
  })
  // Guard `editable` phải đúng ở cả hai nhánh, không chỉ nhánh false. Chủ soạn
  // trang trong app KHÔNG có provider, nhưng bản xem lịch sử / preview có thể
  // mount trong cùng cây với một provider còn sống — editable=true phải thắng.
  it('editable=true DÙ có context (kể cả dangKy) → nhánh soạn, KHÔNG báo danh, KHÔNG is-dien', () => {
    const { props } = makeProps({ kind: 'text', prompt: 'Hỏi?', batBuoc: true }, true)
    const dangKy = vi.fn(() => () => {})
    const dat = vi.fn()
    render(
      <CheDoDienContext.Provider value={{ traLoi: { q1: ['x'] }, dat, loiBlockId: 'q1', dangKy }}>
        <FormQuestion {...props} />
      </CheDoDienContext.Provider>,
    )
    expect(dangKy).not.toHaveBeenCalled()
    expect(screen.getByTestId('form-question-prompt')).toBeInTheDocument()
    expect(screen.getByTestId('form-question')).not.toHaveClass('is-dien')
    expect(screen.getByTestId('form-question')).not.toHaveClass('is-loi')
    fireEvent.blur(screen.getByTestId('form-question-text'), { target: { value: 'chủ gõ' } })
    expect(dat).not.toHaveBeenCalled()
  })
  // StrictMode chạy effect mount → cleanup → mount trên cùng
  // fiber. Đăng ký phải cân bằng (mỗi `dangKy` dư kèm đúng một lượt huỷ) để
  // FormDien không đếm một câu hai lần; ca "0/1" ở FormDien.test khoá đầu kia.
  it('StrictMode: số lượt dangKy − số lượt huỷ = 1 sau mount, = 0 sau unmount', () => {
    let huyDem = 0
    const dangKy = vi.fn((_blockId: string, _daTraLoi: boolean) => () => { huyDem += 1 })
    const { props } = makeProps({ kind: 'text', prompt: 'Hỏi?', batBuoc: true }, false)
    const r = render(
      <StrictMode>
        <CheDoDienContext.Provider value={{ traLoi: {}, dat: vi.fn(), loiBlockId: null, dangKy }}>
          <FormQuestion {...props} />
        </CheDoDienContext.Provider>
      </StrictMode>,
    )
    // StrictMode phải thật sự chạy hai lượt — không thì ca này chỉ lặp lại ca mount thường.
    expect(dangKy.mock.calls.length).toBeGreaterThanOrEqual(2)
    expect(dangKy.mock.calls.length - huyDem).toBe(1)
    expect(dangKy.mock.calls.every((c) => c[0] === 'q1' && c[1] === false)).toBe(true)
    r.unmount()
    expect(dangKy.mock.calls.length - huyDem).toBe(0)
  })
})
