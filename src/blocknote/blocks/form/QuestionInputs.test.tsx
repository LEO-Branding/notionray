import { describe, expect, it, vi } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import { EMPTY_QUESTION, type FormQuestionModel } from './formModel'
import { QuestionInputs } from './QuestionInputs'

function dung(patch: Partial<FormQuestionModel>) {
  const ghi = vi.fn()
  const model = { ...EMPTY_QUESTION, ...patch }
  const { rerender } = render(<QuestionInputs model={model} ghi={ghi} blockId="b1" />)
  const veLai = (patchMoi: Partial<FormQuestionModel>) =>
    rerender(
      <QuestionInputs model={{ ...EMPTY_QUESTION, ...patchMoi }} ghi={ghi} blockId="b1" />,
    )
  return { ghi, model, veLai }
}

describe('QuestionInputs', () => {
  it('kiểu số: ghi khi rời ô, KHÔNG ghi mỗi ký tự', () => {
    const { ghi } = dung({ kind: 'number' })
    const o = screen.getByTestId('form-question-number')
    fireEvent.change(o, { target: { value: '12' } })
    expect(ghi).not.toHaveBeenCalled()
    fireEvent.blur(o)
    expect(ghi).toHaveBeenCalledWith({ answer: ['12'] })
  })

  it('kiểu số: ô luôn đọc từ model, không phải uncontrolled', () => {
    dung({ kind: 'number', answer: ['7'] })
    expect(screen.getByTestId<HTMLInputElement>('form-question-number').value).toBe('7')
  })

  // Ca trên KHÔNG phân biệt được controlled với uncontrolled: `defaultValue`
  // cũng cho `.value === '7'` ở lần render đầu. Chỉ lần vẽ lại với model MỚI
  // mới tách được hai cách viết — và đó đúng là ca thật: dữ liệu đổi từ máy
  // khác qua CRDT, hoặc người dùng bấm undo.
  it('kiểu số: ô SỐ và ô ĐƠN VỊ cập nhật khi model đổi từ ngoài (vẽ lại)', () => {
    const { veLai } = dung({ kind: 'number', answer: ['7'], unit: 'giờ' })
    veLai({ kind: 'number', answer: ['9'], unit: 'phút' })
    expect(screen.getByTestId<HTMLInputElement>('form-question-number').value).toBe('9')
    expect(screen.getByTestId<HTMLInputElement>('form-question-unit').value).toBe('phút')
  })

  it('kiểu ngày: ô cập nhật khi model đổi từ ngoài (vẽ lại)', () => {
    const { veLai } = dung({ kind: 'date', answer: ['2026-08-17'] })
    veLai({ kind: 'date', answer: ['2026-12-25'] })
    expect(screen.getByTestId<HTMLInputElement>('form-question-date').value).toBe('2026-12-25')
  })

  it('kiểu số: đơn vị ghi riêng', () => {
    const { ghi } = dung({ kind: 'number' })
    const o = screen.getByTestId('form-question-unit')
    fireEvent.change(o, { target: { value: 'giờ' } })
    fireEvent.blur(o)
    expect(ghi).toHaveBeenCalledWith({ unit: 'giờ' })
  })

  it('kiểu ngày: ghi ngay khi đổi — lịch chọn không có nhịp rời ô tự nhiên', () => {
    const { ghi } = dung({ kind: 'date' })
    fireEvent.change(screen.getByTestId('form-question-date'), {
      target: { value: '2026-08-20' },
    })
    expect(ghi).toHaveBeenCalledWith({ answer: ['2026-08-20'] })
  })

  // `scaleMax` có sẵn trong model, được `parseQuestion` kẹp [2,10] và được
  // `answerText` in ra ("4/5"), nhưng trước đợt này KHÔNG có chỗ nào ghi nó —
  // mọi thang điểm vĩnh viễn 1..5 và cả nhánh kẹp là mã chết với người dùng
  // thật. Spec `2026-08-17-truong-nhap-da-dung-design.md` yêu cầu ô này.
  it('thang điểm: có ô đổi mốc, ghi khi rời ô', () => {
    const { ghi } = dung({ kind: 'scale', scaleMax: 5 })
    const o = screen.getByTestId('form-question-scalemax')
    expect(o).toHaveValue('5')
    fireEvent.change(o, { target: { value: '7' } })
    expect(ghi).not.toHaveBeenCalled()
    fireEvent.blur(o)
    expect(ghi).toHaveBeenCalledWith({ scaleMax: 7 })
  })

  it('thang điểm: mốc ngoài [2,10] bị kẹp ngay lúc ghi, không đợi đọc lại', () => {
    // Kẹp tại chỗ ghi chứ không phó mặc `parseQuestion`: gõ 99 rồi thấy thang
    // nhảy về 5 (giá trị mặc định khi `asScaleMax` từ chối) là hành vi khó
    // hiểu — kẹp về 10 giữ đúng ý người dùng "muốn thang dài nhất".
    const { ghi } = dung({ kind: 'scale', scaleMax: 5 })
    const o = screen.getByTestId('form-question-scalemax')
    fireEvent.change(o, { target: { value: '99' } })
    fireEvent.blur(o)
    expect(ghi).toHaveBeenCalledWith({ scaleMax: 10 })
  })

  it('thang điểm: mốc dưới 2 kẹp lên 2', () => {
    const { ghi } = dung({ kind: 'scale', scaleMax: 5 })
    const o = screen.getByTestId('form-question-scalemax')
    fireEvent.change(o, { target: { value: '1' } })
    fireEvent.blur(o)
    expect(ghi).toHaveBeenCalledWith({ scaleMax: 2 })
  })

  // `Number.parseInt` một mình nhận cả TIỀN TỐ số, nên lời hứa "gõ rác thì giữ
  // nguyên mốc cũ" trước đây chỉ đúng với rác THUẦN: '3abc' ra thang 3, '7.9'
  // ra 7, '0x5' và '1e3' ra 2, '-3' ra 2 — toàn những con số người dùng không
  // hề nhập. Luật đã siết thành "chỉ chuỗi TOÀN CHỮ SỐ sau khi bỏ khoảng trắng
  // hai đầu", nên bảng dưới phủ đúng những đầu vào từng lọt (review m-4).
  it.each([
    ['abc'],
    [''],
    ['   '],
    ['3abc'],
    ['7.9'],
    ['0x5'],
    ['1e3'],
    ['Infinity'],
    ['-3'],
    ['+7'],
  ])('thang điểm: gõ %j thì giữ nguyên mốc cũ, không ghi', (go) => {
    const { ghi } = dung({ kind: 'scale', scaleMax: 6 })
    const o = screen.getByTestId('form-question-scalemax')
    fireEvent.change(o, { target: { value: go } })
    fireEvent.blur(o)
    expect(ghi).not.toHaveBeenCalled()
    expect(o).toHaveValue('6')
  })

  // Ba đầu vào toàn chữ số nhưng viết "lạ": khoảng trắng thừa và số 0 đứng đầu
  // vẫn là một con số rõ nghĩa nên VẪN ghi — luật siết ở ca trên không được
  // siết nhầm sang đây.
  it.each([
    ['  8  ', 8],
    ['08', 8],
    ['0009', 9],
  ])('thang điểm: gõ %j vẫn ghi mốc %i', (go, mong) => {
    const { ghi } = dung({ kind: 'scale', scaleMax: 6 })
    const o = screen.getByTestId('form-question-scalemax')
    fireEvent.change(o, { target: { value: go } })
    fireEvent.blur(o)
    expect(ghi).toHaveBeenCalledWith({ scaleMax: mong })
  })

  // Hạ mốc xuống dưới đáp án đang có: nếu chỉ ghi `scaleMax`, màn hình hiện
  // một thang KHÔNG nút nào được chọn (trông như chưa chấm) trong khi chế độ
  // đọc, trang công khai `/p/`, Tổng hợp, Markdown, PDF và ô tìm kiếm đều in
  // ra "7/5" — một điểm số không tồn tại trên thang.
  it('thang điểm: hạ mốc xuống dưới đáp án đang có thì XOÁ đáp án', () => {
    const { ghi } = dung({ kind: 'scale', scaleMax: 10, answer: ['7'] })
    const o = screen.getByTestId('form-question-scalemax')
    fireEvent.change(o, { target: { value: '5' } })
    fireEvent.blur(o)
    expect(ghi).toHaveBeenCalledWith({ scaleMax: 5, answer: [] })
  })

  it('thang điểm: hạ mốc mà đáp án vẫn nằm trong thang thì GIỮ đáp án', () => {
    const { ghi } = dung({ kind: 'scale', scaleMax: 10, answer: ['3'] })
    const o = screen.getByTestId('form-question-scalemax')
    fireEvent.change(o, { target: { value: '5' } })
    fireEvent.blur(o)
    expect(ghi).toHaveBeenCalledWith({ scaleMax: 5 })
  })

  it('thang điểm: đổi mốc từ ngoài (vẽ lại) thì ô cập nhật theo', () => {
    const { veLai } = dung({ kind: 'scale', scaleMax: 5 })
    veLai({ kind: 'scale', scaleMax: 8 })
    expect(screen.getByTestId('form-question-scalemax')).toHaveValue('8')
  })

  it('thang điểm: đúng scaleMax nút, nút đang chọn có aria-pressed', () => {
    dung({ kind: 'scale', scaleMax: 4, answer: ['2'] })
    const nut = screen.getAllByTestId(/^form-question-scale-/)
    expect(nut).toHaveLength(4)
    expect(screen.getByTestId('form-question-scale-2')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByTestId('form-question-scale-3')).toHaveAttribute('aria-pressed', 'false')
  })

  it('thang điểm: bấm lại nút đang chọn thì bỏ chọn', () => {
    const { ghi } = dung({ kind: 'scale', answer: ['3'] })
    fireEvent.click(screen.getByTestId('form-question-scale-3'))
    expect(ghi).toHaveBeenCalledWith({ answer: [] })
  })

  it('ô xác nhận: tick ghi cờ 1, bỏ tick ghi mảng rỗng', () => {
    const { ghi } = dung({ kind: 'check' })
    fireEvent.click(screen.getByTestId('form-question-check'))
    expect(ghi).toHaveBeenCalledWith({ answer: ['1'] })
  })

  it('ô xác nhận đang tick: bấm để bỏ', () => {
    const { ghi } = dung({ kind: 'check', answer: ['1'] })
    fireEvent.click(screen.getByTestId('form-question-check'))
    expect(ghi).toHaveBeenCalledWith({ answer: [] })
  })

  it('kiểu không thuộc nhóm này trả null', () => {
    const { container } = render(
      <QuestionInputs model={{ ...EMPTY_QUESTION, kind: 'single' }} ghi={vi.fn()} blockId="b1" />,
    )
    expect(container).toBeEmptyDOMElement()
  })
})

describe('QuestionInputs — cheDo="dien"', () => {
  function dungDien(patch: Partial<FormQuestionModel>) {
    const ghi = vi.fn()
    render(<QuestionInputs model={{ ...EMPTY_QUESTION, ...patch }} ghi={ghi} blockId="b1" cheDo="dien" />)
    return { ghi }
  }
  const LUA_CHON = [{ id: 'o1', label: 'A' }, { id: 'o2', label: 'B' }]

  it('số: KHÔNG có ô đơn vị; đơn vị hiện dạng chữ; blur ghi answer', () => {
    const { ghi } = dungDien({ kind: 'number', unit: 'giờ' })
    expect(screen.queryByTestId('form-question-unit')).toBeNull()
    expect(screen.getByText('giờ')).toBeInTheDocument()
    const o = screen.getByTestId('form-question-number')
    fireEvent.change(o, { target: { value: '3' } })
    fireEvent.blur(o)
    expect(ghi).toHaveBeenCalledWith({ answer: ['3'] })
  })
  it('thang điểm: KHÔNG có ô mốc; bấm mức ghi answer', () => {
    const { ghi } = dungDien({ kind: 'scale', scaleMax: 3 })
    expect(screen.queryByTestId('form-question-scalemax')).toBeNull()
    fireEvent.click(screen.getByTestId('form-question-scale-2'))
    expect(ghi).toHaveBeenCalledWith({ answer: ['2'] })
  })
  it('text: textarea, ghi khi blur, không ghi mỗi ký tự', () => {
    const { ghi } = dungDien({ kind: 'text' })
    const o = screen.getByTestId('form-question-text')
    fireEvent.change(o, { target: { value: 'xin chào' } })
    expect(ghi).not.toHaveBeenCalled()
    fireEvent.blur(o)
    expect(ghi).toHaveBeenCalledWith({ answer: ['xin chào'] })
  })
  it('single: radio theo option, chọn ghi [id]', () => {
    const { ghi } = dungDien({ kind: 'single', options: LUA_CHON })
    fireEvent.click(screen.getByRole('radio', { name: 'B' }))
    expect(ghi).toHaveBeenCalledWith({ answer: ['o2'] })
  })
  // `prompt` rỗng (câu hỏi chưa được đặt tên) không được để `aria-label` rỗng
  // — trình đọc màn hình sẽ đọc "radio group" trơ trụi, không nói nhóm nào.
  it('single: prompt rỗng → aria-label rơi về "Câu hỏi", không để rỗng', () => {
    dungDien({ kind: 'single', options: LUA_CHON, prompt: '' })
    expect(screen.getByRole('radiogroup')).toHaveAttribute('aria-label', 'Câu hỏi')
  })
  it('multi: prompt rỗng → aria-label rơi về "Câu hỏi"', () => {
    dungDien({ kind: 'multi', options: LUA_CHON, prompt: '' })
    expect(screen.getByRole('group', { name: 'Câu hỏi' })).toBeInTheDocument()
  })
  it('multi: checkbox, tick thêm / bỏ tick gỡ', () => {
    const { ghi } = dungDien({ kind: 'multi', options: LUA_CHON, answer: ['o1'] })
    fireEvent.click(screen.getByRole('checkbox', { name: 'B' }))
    expect(ghi).toHaveBeenCalledWith({ answer: ['o1', 'o2'] })
    fireEvent.click(screen.getByRole('checkbox', { name: 'A' }))
    expect(ghi).toHaveBeenLastCalledWith({ answer: [] })
  })
  it('select: <select> có mục trống; chọn ghi [id]; chọn trống ghi []', () => {
    const { ghi } = dungDien({ kind: 'select', options: LUA_CHON })
    const sel = screen.getByTestId<HTMLSelectElement>('form-question-select')
    fireEvent.change(sel, { target: { value: 'o1' } })
    expect(ghi).toHaveBeenCalledWith({ answer: ['o1'] })
    fireEvent.change(sel, { target: { value: '' } })
    expect(ghi).toHaveBeenLastCalledWith({ answer: [] })
  })
  it('date và check giữ nguyên hành vi soạn', () => {
    const a = dungDien({ kind: 'date' })
    fireEvent.change(screen.getByTestId('form-question-date'), { target: { value: '2026-09-13' } })
    expect(a.ghi).toHaveBeenCalledWith({ answer: ['2026-09-13'] })
    cleanup()
    const b = dungDien({ kind: 'check' })
    fireEvent.click(screen.getByTestId('form-question-check'))
    expect(b.ghi).toHaveBeenCalledWith({ answer: ['1'] })
  })
  it('chế độ soạn (mặc định) vẫn trả null cho text/single/multi/select — FormQuestion lo', () => {
    const { container } = render(<QuestionInputs model={{ ...EMPTY_QUESTION, kind: 'single', options: LUA_CHON }} ghi={vi.fn()} blockId="b1" />)
    expect(container).toBeEmptyDOMElement()
  })

  // ARIA 1.2 không cho `aria-required` trên `role="group"` — chỉ những control
  // có ngữ nghĩa "yêu cầu nhập" thật (radiogroup/textbox/select/checkbox/input)
  // mới nhận thuộc tính này. `multi` và `scale` dùng `role="group"` nên KHÔNG
  // được spread `aria-required`, dù `batBuoc: true`.
  it('batBuoc: number/date/select/text/check có aria-required; multi/scale (group) thì không', () => {
    dungDien({ kind: 'number', batBuoc: true })
    expect(screen.getByTestId('form-question-number')).toHaveAttribute('aria-required', 'true')
    cleanup()
    dungDien({ kind: 'date', batBuoc: true })
    expect(screen.getByTestId('form-question-date')).toHaveAttribute('aria-required', 'true')
    cleanup()
    dungDien({ kind: 'select', options: LUA_CHON, batBuoc: true })
    expect(screen.getByTestId('form-question-select')).toHaveAttribute('aria-required', 'true')
    cleanup()
    dungDien({ kind: 'text', batBuoc: true })
    expect(screen.getByTestId('form-question-text')).toHaveAttribute('aria-required', 'true')
    cleanup()
    dungDien({ kind: 'check', batBuoc: true })
    expect(screen.getByTestId('form-question-check')).toHaveAttribute('aria-required', 'true')
    cleanup()
    dungDien({ kind: 'multi', options: LUA_CHON, batBuoc: true })
    expect(screen.getByRole('group')).not.toHaveAttribute('aria-required')
    cleanup()
    dungDien({ kind: 'scale', batBuoc: true })
    expect(screen.getByRole('group')).not.toHaveAttribute('aria-required')
  })

  it('batBuoc: false thì không control nào có aria-required', () => {
    dungDien({ kind: 'number', batBuoc: false })
    expect(screen.getByTestId('form-question-number')).not.toHaveAttribute('aria-required')
  })

  it('chế độ soạn không bao giờ có aria-required, kể cả batBuoc: true', () => {
    dung({ kind: 'number', batBuoc: true })
    expect(screen.getByTestId('form-question-number')).not.toHaveAttribute('aria-required')
  })
})
