import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  EMPTY_QUESTION,
  isAnswered,
  parseQuestion,
  serializeQuestion,
  type QuestionKind,
  type QuestionOption,
} from './formModel'
import { answerText } from './answerText'

/**
 * Bảng "đã trả lời?" DÙNG CHUNG với server (`server/src/formCauHoi.test.ts` đọc
 * cùng file cho `daTraLoi`, bản chép tay của `isAnswered`) — tách hai bộ test
 * riêng thì sửa luật một bên không gì đỏ. File JSON thuần, đọc
 * bằng `fs` vì hai tsconfig không import chéo (khuôn `chatIdReContract.test.ts`).
 */
interface CaDaTraLoi { ten: string; kind: QuestionKind; options?: QuestionOption[]; scaleMax?: number; answer: string[]; daTraLoi: boolean }
const FIXTURE_DA_TRA_LOI = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../../../server/src/formCauHoi.fixture.json')
const docCaDaTraLoi = (): CaDaTraLoi[] => (JSON.parse(readFileSync(FIXTURE_DA_TRA_LOI, 'utf8')) as { cases: CaDaTraLoi[] }).cases

describe('parseQuestion', () => {
  it('chuỗi rỗng trả về câu hỏi mặc định', () => {
    expect(parseQuestion('')).toEqual(EMPTY_QUESTION)
  })

  it('JSON hỏng trả về mặc định, không ném', () => {
    expect(() => parseQuestion('{không phải json')).not.toThrow()
    expect(parseQuestion('{không phải json')).toEqual(EMPTY_QUESTION)
  })

  it('giá trị không phải chuỗi trả về mặc định', () => {
    expect(parseQuestion(undefined)).toEqual(EMPTY_QUESTION)
    expect(parseQuestion({ prompt: 'x' })).toEqual(EMPTY_QUESTION)
  })

  it('đọc đủ các trường của một câu hỏi hợp lệ', () => {
    const data = JSON.stringify({
      key: 'Lưu trữ',
      prompt: 'Dùng cơ sở dữ liệu nào?',
      kind: 'single',
      options: [{ id: 'o1', label: 'Postgres' }],
      answer: ['o1'],
      note: 'ghi chú',
    })

    expect(parseQuestion(data)).toEqual({
      key: 'Lưu trữ',
      prompt: 'Dùng cơ sở dữ liệu nào?',
      kind: 'single',
      options: [{ id: 'o1', label: 'Postgres' }],
      answer: ['o1'],
      note: 'ghi chú',
      unit: '',
      scaleMax: 5,
      batBuoc: false,
    })
  })

  it('batBuoc: chỉ true thật; thiếu/chuỗi/số → false; EMPTY_QUESTION là false; serialize giữ', () => {
    const co = JSON.stringify({ ...EMPTY_QUESTION, batBuoc: true })
    expect(parseQuestion(co).batBuoc).toBe(true)
    expect(parseQuestion(JSON.stringify({ ...EMPTY_QUESTION, batBuoc: 'true' })).batBuoc).toBe(false)
    expect(parseQuestion(JSON.stringify({ kind: 'text' })).batBuoc).toBe(false)
    expect(EMPTY_QUESTION.batBuoc).toBe(false)
    expect(parseQuestion(serializeQuestion({ ...EMPTY_QUESTION, batBuoc: true })).batBuoc).toBe(true)
  })

  it('kind lạ quy về "text"', () => {
    const data = JSON.stringify({ kind: 'ma-trận' })
    expect(parseQuestion(data).kind).toBe('text')
  })

  it('bỏ qua option thiếu id hoặc label, giữ option hợp lệ', () => {
    const data = JSON.stringify({
      kind: 'multi',
      options: [{ id: 'o1', label: 'Giữ' }, { id: 'o2' }, { label: 'Không id' }, 'chuỗi'],
    })
    expect(parseQuestion(data).options).toEqual([{ id: 'o1', label: 'Giữ' }])
  })

  it('answer không phải mảng thì về mảng rỗng; phần tử không phải chuỗi bị loại', () => {
    expect(parseQuestion(JSON.stringify({ answer: 'o1' })).answer).toEqual([])
    expect(parseQuestion(JSON.stringify({ answer: ['o1', 5, null] })).answer).toEqual(['o1'])
  })

  it('câu hỏi một-lựa-chọn chỉ giữ đáp án đầu tiên', () => {
    const data = JSON.stringify({ kind: 'single', answer: ['a', 'b'] })
    expect(parseQuestion(data).answer).toEqual(['a'])
  })
})

describe('serializeQuestion', () => {
  it('đi qua serialize rồi parse trả lại đúng model ban đầu', () => {
    const model = {
      ...EMPTY_QUESTION,
      key: 'Xác thực',
      prompt: 'Dùng cách nào?',
      kind: 'multi' as const,
      options: [{ id: 'a', label: 'OIDC' }],
      answer: ['a'],
    }
    expect(parseQuestion(serializeQuestion(model))).toEqual(model)
  })
})

describe('isAnswered', () => {
  it('câu văn bản chỉ có khoảng trắng coi như chưa trả lời', () => {
    expect(isAnswered({ ...EMPTY_QUESTION, kind: 'text', answer: ['   '] })).toBe(false)
  })

  it('câu văn bản có nội dung coi như đã trả lời', () => {
    expect(isAnswered({ ...EMPTY_QUESTION, kind: 'text', answer: ['xong'] })).toBe(true)
  })

  it('câu trắc nghiệm không chọn gì coi như chưa trả lời', () => {
    expect(isAnswered({ ...EMPTY_QUESTION, kind: 'single', answer: [] })).toBe(false)
  })

  it('câu trắc nghiệm chọn một id không còn trong options coi như chưa trả lời', () => {
    const model = {
      ...EMPTY_QUESTION,
      kind: 'single' as const,
      options: [{ id: 'a', label: 'A' }],
      answer: ['đã-xoá'],
    }
    expect(isAnswered(model)).toBe(false)
  })

  it('bảng fixture chung với server: đủ 8 kind, mỗi ca đúng kỳ vọng', () => {
    const cases = docCaDaTraLoi()
    // `Record<QuestionKind, true>`: thêm kind thứ chín mà quên fixture là tsc đỏ.
    const DU_KIND: Record<QuestionKind, true> = { single: true, multi: true, text: true, select: true, number: true, date: true, scale: true, check: true }
    const kinds = new Set(cases.map((c) => c.kind))
    for (const kind of Object.keys(DU_KIND) as QuestionKind[]) expect(kinds.has(kind), `fixture thiếu kind ${kind}`).toBe(true)
    for (const c of cases) {
      const model = { ...EMPTY_QUESTION, kind: c.kind, options: c.options ?? [], scaleMax: c.scaleMax ?? 5, answer: c.answer }
      expect(isAnswered(model), c.ten).toBe(c.daTraLoi)
    }
  })
})

describe('tám kiểu trường', () => {
  it('parse giữ nguyên năm kiểu mới', () => {
    for (const kind of ['select', 'number', 'date', 'scale', 'check'] as const) {
      expect(parseQuestion(JSON.stringify({ kind })).kind).toBe(kind)
    }
  })

  it('kiểu lạ về text — dữ liệu từ bản schema sau không được làm trắng trang', () => {
    expect(parseQuestion(JSON.stringify({ kind: 'chu-ky-so' })).kind).toBe('text')
  })

  it('scaleMax ngoài [2,10] hoặc không nguyên về 5', () => {
    expect(parseQuestion(JSON.stringify({ scaleMax: 7 })).scaleMax).toBe(7)
    expect(parseQuestion(JSON.stringify({ scaleMax: 1 })).scaleMax).toBe(5)
    expect(parseQuestion(JSON.stringify({ scaleMax: 99 })).scaleMax).toBe(5)
    expect(parseQuestion(JSON.stringify({ scaleMax: 4.5 })).scaleMax).toBe(5)
    expect(parseQuestion(JSON.stringify({ scaleMax: '5' })).scaleMax).toBe(5)
  })

  it('unit không phải chuỗi về rỗng', () => {
    expect(parseQuestion(JSON.stringify({ unit: 'giờ' })).unit).toBe('giờ')
    expect(parseQuestion(JSON.stringify({ unit: 12 })).unit).toBe('')
  })

  it('select ép answer còn đúng một phần tử, y như single', () => {
    const data = JSON.stringify({ kind: 'select', answer: ['o1', 'o2'] })
    expect(parseQuestion(data).answer).toEqual(['o1'])
  })

  it('isAnswered: number bằng 0 LÀ đã trả lời, chuỗi rỗng thì không', () => {
    const so = (answer: string[]) => ({ ...EMPTY_QUESTION, kind: 'number' as const, answer })
    expect(isAnswered(so(['0']))).toBe(true)
    expect(isAnswered(so(['']))).toBe(false)
    expect(isAnswered(so([]))).toBe(false)
  })

  it('isAnswered: check chỉ đúng khi có đúng cờ 1', () => {
    const tick = (answer: string[]) => ({ ...EMPTY_QUESTION, kind: 'check' as const, answer })
    expect(isAnswered(tick(['1']))).toBe(true)
    expect(isAnswered(tick([]))).toBe(false)
    expect(isAnswered(tick([''])))
      .toBe(false)
    // Giá trị lạ KHÔNG được tính là đã tick. Ô tick chỉ hiểu đúng chuỗi '1'
    // (`QuestionInputs.tsx`), nên nếu ở đây nới ra "chuỗi nào khác rỗng cũng
    // được" thì khối Tổng hợp/PDF/markdown khẳng định "Có" trong khi ô tick
    // hiện ra TRỐNG — hai nơi nói ngược nhau trên cùng một dữ liệu. Dữ liệu
    // như vậy tới được qua import JSON tay hoặc client bản khác.
    expect(isAnswered(tick(['0']))).toBe(false)
    expect(isAnswered(tick(['false']))).toBe(false)
    expect(isAnswered(tick(['x']))).toBe(false)
  })

  it('isAnswered: lựa chọn có nhãn RỖNG không tính là đã trả lời', () => {
    // Nhãn rỗng làm `answerText` dựng ra chuỗi rỗng, nên nếu ở đây vẫn tính là
    // đã trả lời thì block chế độ đọc hiện "Chưa trả lời" trong khi khối Tổng
    // hợp đếm câu này vào nhóm đã trả lời với giá trị trống. Chặn ở `onBlur`
    // của ô nhãn chỉ bịt đường UI — dữ liệu còn tới từ import JSON, từ dán, và
    // từ client bản khác, đúng ba nguồn ghi ở đầu file này.
    const model = {
      ...EMPTY_QUESTION,
      kind: 'single' as const,
      options: [{ id: 'o1', label: '' }],
      answer: ['o1'],
    }
    expect(isAnswered(model)).toBe(false)
  })

  it('isAnswered/answerText: kiểu lạ KHÔNG ném — chỉ hiện ra rỗng', () => {
    // Bất biến ở đầu file: một câu hỏi hỏng chỉ được phép hiện ra rỗng, không
    // được ném và làm trắng cả trang. Hai hàm này nằm trên đường render, kể cả
    // trang công khai `/p/`.
    const la = { ...EMPTY_QUESTION, kind: 'khong-ton-tai' as unknown as QuestionKind, answer: ['x'] }
    expect(() => isAnswered(la)).not.toThrow()
    expect(isAnswered(la)).toBe(false)
    expect(() => answerText(la)).not.toThrow()
    expect(answerText(la)).toBe('')
  })

  it('isAnswered: select theo luật của trắc nghiệm — id mồ côi không tính', () => {
    const model = {
      ...EMPTY_QUESTION,
      kind: 'select' as const,
      options: [{ id: 'o1', label: 'A' }],
      answer: ['o9'],
    }
    expect(isAnswered(model)).toBe(false)
  })

  it('date và scale rỗng là chưa trả lời', () => {
    expect(isAnswered({ ...EMPTY_QUESTION, kind: 'date', answer: [] })).toBe(false)
    expect(isAnswered({ ...EMPTY_QUESTION, kind: 'date', answer: ['2026-08-20'] })).toBe(true)
    expect(isAnswered({ ...EMPTY_QUESTION, kind: 'scale', answer: ['4'] })).toBe(true)
  })

  // Cùng lớp lỗi với nhánh `check` ngay trên: một đáp án KHÔNG TỒN TẠI trên
  // thang (7 trên thang 5) làm màn hình hiện thang trống trong khi Tổng hợp,
  // Markdown, PDF, trang công khai `/p/` và ô tìm kiếm đều in ra "7/5" và đếm
  // câu này là đã trả lời. Chặn ở TẦNG MODEL vì dữ liệu còn tới từ file backup
  // người dùng tự sửa và từ client bản khác, không cần ai bấm gì trên UI.
  it('isAnswered: đáp án ngoài thang [1, scaleMax] KHÔNG tính là đã trả lời', () => {
    const scale = (answer: string[], scaleMax = 5) => ({
      ...EMPTY_QUESTION,
      kind: 'scale' as const,
      scaleMax,
      answer,
    })
    expect(isAnswered(scale(['7']))).toBe(false)
    expect(isAnswered(scale(['0']))).toBe(false)
    expect(isAnswered(scale(['-1']))).toBe(false)
    expect(isAnswered(scale(['3.5']))).toBe(false)
    expect(isAnswered(scale(['abc']))).toBe(false)
    expect(isAnswered(scale(['1']))).toBe(true)
    expect(isAnswered(scale(['5']))).toBe(true)
    expect(isAnswered(scale([' 4 ']))).toBe(true)
    expect(isAnswered(scale(['7'], 10))).toBe(true)
  })

  it('answerText: đáp án ngoài thang ra chuỗi rỗng, không ra "7/5"', () => {
    const model = { ...EMPTY_QUESTION, kind: 'scale' as const, scaleMax: 5, answer: ['7'] }
    expect(answerText(model)).toBe('')
  })
})
