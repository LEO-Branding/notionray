/**
 * Model của block `formQuestion`.
 *
 * Toàn bộ trạng thái nằm trong MỘT prop kiểu chuỗi, theo đúng khuôn
 * `mermaid`/`chart` (`schema.ts`) — khác ở chỗ hai block đó để cú pháp thô trong
 * prop `source`, còn bốn block template để chuỗi JSON trong prop `data`. Lý do
 * không dùng prop kiểu object/array: `models/factory.ts` clone nông với giả định
 * props luôn là giá trị nguyên thuỷ.
 *
 * `parseQuestion` KHOAN DUNG có chủ đích: dữ liệu tới từ CRDT, từ thao tác dán,
 * từ bản cũ của schema — không giá trị nào trong số đó được kiểm chứng runtime.
 * Một câu hỏi hỏng chỉ được phép hiện ra rỗng, không được ném và làm trắng cả trang.
 */

export type QuestionKind =
  | 'single'
  | 'multi'
  | 'text'
  | 'select'
  | 'number'
  | 'date'
  | 'scale'
  | 'check'

export interface QuestionOption {
  id: string
  label: string
}

export interface FormQuestionModel {
  /** Nhãn ngắn hiện trong khối tổng hợp; rỗng thì tổng hợp lấy `prompt` cắt ngắn. */
  key: string
  prompt: string
  kind: QuestionKind
  /** Chỉ có nghĩa với nhóm lựa chọn (`single`/`multi`/`select`); rỗng với năm kiểu kia. */
  options: QuestionOption[]
  /**
   * Luôn là MẢNG với cả TÁM kiểu, và RỖNG khi chưa trả lời — `EMPTY_QUESTION`
   * bên dưới chính là ca đó, cũng là trạng thái của mọi block vừa chèn. Đừng
   * viết `answer[0]` mà không kiểm rỗng.
   *
   * Độ dài bị ÉP còn 1 cho mọi kiểu một-đáp-án (`MOT_DAP_AN` bên dưới: tất cả
   * trừ `multi` và `text`). Đường ghi của `text` luôn đặt đúng một phần tử,
   * nhưng đường ĐỌC khoan dung với độ dài bất kỳ và nối lại bằng `join('\n')` —
   * dữ liệu cũ/hỏng nhiều phần tử hiện ra thành nhiều dòng chứ không mất.
   *
   * Cả tám kiểu dùng chung một đường dẫn dữ liệu, và đây cũng là hình dạng mà
   * submission của khách (đợt sau) sẽ gửi lên. Vì đường đó ghi từ NGOÀI UI này,
   * mỗi kiểu phải tự kiểm giá trị mình nhận thay vì tin rằng chỉ UI ghi vào —
   * xem nhánh `check` trong `isAnswered`.
   *
   * Với `single`/`multi`/`select` phần tử là `option.id` chứ không phải nhãn:
   * đổi tên một lựa chọn thì đáp án đã chọn vẫn đúng.
   */
  answer: string[]
  note: string
  /** Đơn vị hiển thị sau ô số ('giờ', 'đồng'). Rỗng khi không cần. */
  unit: string
  /**
   * Mốc trên của thang điểm, mặc định 5. Giới hạn [2,10]: dưới 2 thì thang
   * không còn là thang, trên 10 thì một hàng nút tràn khỏi bề rộng block trên
   * mọi màn hình hẹp.
   */
  scaleMax: number
  /**
   * Bắt buộc trả lời khi ĐIỀN form công khai — server ép lúc nộp
   * (`thieu-bat-buoc`); trong app của chủ chỉ là cờ hiển thị. Chỉ `true` thật
   * mới bật (`parseQuestion`), cùng luật với `server/src/formCauHoi.ts`.
   */
  batBuoc: boolean
}

export const EMPTY_QUESTION: FormQuestionModel = {
  key: '',
  prompt: '',
  kind: 'text',
  options: [],
  answer: [],
  note: '',
  unit: '',
  scaleMax: 5,
  batBuoc: false,
}

/**
 * Bảng tra thay cho mảng phẳng: `Record<QuestionKind, …>` khiến `tsc` ĐỎ khi
 * thêm một kiểu thứ chín mà quên khai ở đây. Mảng `readonly QuestionKind[]`
 * không làm được điều đó — thiếu phần tử vẫn biên dịch sạch, rồi hỏng âm thầm
 * lúc chạy (`parseQuestion` lặng lẽ quy kiểu lạ về `'text'`).
 */
const LA_KIEU_HOP_LE: Record<QuestionKind, true> = {
  single: true,
  multi: true,
  text: true,
  select: true,
  number: true,
  date: true,
  scale: true,
  check: true,
}

const KINDS = Object.keys(LA_KIEU_HOP_LE) as readonly QuestionKind[]

/** Kiểu chỉ giữ ĐÚNG MỘT đáp án. `select` cùng luật với `single`. */
const MOT_DAP_AN: Record<QuestionKind, boolean> = {
  single: true,
  multi: false,
  text: false,
  select: true,
  number: true,
  date: true,
  scale: true,
  check: true,
}

function asScaleMax(value: unknown): number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 2 && value <= 10
    ? value
    : 5
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function asOptions(value: unknown): QuestionOption[] {
  if (!Array.isArray(value)) return []
  const result: QuestionOption[] = []
  for (const item of value) {
    if (item === null || typeof item !== 'object') continue
    const { id, label } = item as Record<string, unknown>
    if (typeof id !== 'string' || typeof label !== 'string') continue
    result.push({ id, label })
  }
  return result
}

export function parseQuestion(data: unknown): FormQuestionModel {
  if (typeof data !== 'string' || data === '') return EMPTY_QUESTION

  let raw: unknown
  try {
    raw = JSON.parse(data)
  } catch {
    return EMPTY_QUESTION
  }
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return EMPTY_QUESTION

  const record = raw as Record<string, unknown>
  const kind = KINDS.includes(record.kind as QuestionKind) ? (record.kind as QuestionKind) : 'text'
  const answerRaw = Array.isArray(record.answer)
    ? record.answer.filter((item): item is string => typeof item === 'string')
    : []

  return {
    key: asString(record.key),
    prompt: asString(record.prompt),
    kind,
    options: asOptions(record.options),
    // `single` giữ đúng một đáp án: dữ liệu nhiều hơn một là dấu hiệu người dùng
    // đã đổi `multi` -> `single`, lấy lựa chọn đầu là hành vi ít bất ngờ nhất.
    // Áp dụng chung cho mọi kiểu một-đáp-án khác (`select`, `number`, `date`,
    // `scale`, `check`).
    answer: MOT_DAP_AN[kind] ? answerRaw.slice(0, 1) : answerRaw,
    note: asString(record.note),
    unit: asString(record.unit),
    scaleMax: asScaleMax(record.scaleMax),
    batBuoc: record.batBuoc === true,
  }
}

export function serializeQuestion(model: FormQuestionModel): string {
  return JSON.stringify(model)
}

/**
 * Câu đã trả lời hay chưa. Với trắc nghiệm, đáp án trỏ tới một `option.id`
 * KHÔNG CÒN tồn tại (người dùng đã xoá lựa chọn đó) không được tính là đã trả
 * lời — nếu tính, khối tổng hợp sẽ báo "đã trả lời" cho một câu hiện ra trống.
 */
export function isAnswered(model: FormQuestionModel): boolean {
  switch (model.kind) {
    case 'single':
    case 'multi':
    case 'select': {
      // Chỉ tính lựa chọn CÓ NHÃN: `answerText` dựng chuỗi đáp án từ nhãn, nên
      // một lựa chọn nhãn rỗng cho ra chuỗi rỗng — nếu ở đây vẫn tính là đã trả
      // lời thì chế độ đọc hiện "Chưa trả lời" trong khi khối Tổng hợp đếm câu
      // này vào nhóm đã trả lời với giá trị trống. Chặn ở ô nhập nhãn
      // (`FormQuestion.tsx`) chỉ bịt đường UI; nhãn rỗng còn tới từ import JSON,
      // từ dán, và từ client bản khác.
      const ids = new Set(
        model.options.filter((option) => option.label.trim() !== '').map((option) => option.id),
      )
      return model.answer.some((value) => ids.has(value))
    }
    // Ô tick chỉ ghi ra đúng chuỗi '1' (`QuestionInputs.tsx`), nên chỉ '1' mới
    // là đã tick. Nới thành "chuỗi nào khác rỗng cũng được" là để lọt dữ liệu
    // lạ (import JSON tay, client bản khác) khiến Tổng hợp/PDF/markdown khẳng
    // định "Có" trong khi ô tick hiện ra TRỐNG — hai nơi nói ngược nhau.
    case 'check':
      return model.answer[0] === '1'
    // Thang điểm chỉ có các mốc NGUYÊN 1..scaleMax (`QuestionInputs.tsx` render
    // đúng bấy nhiêu nút), nên một đáp án ngoài khoảng đó là điểm KHÔNG TỒN TẠI
    // trên thang. Phải chặn ở TẦNG MODEL chứ không chỉ ở ô nhập: hạ mốc trên UI
    // chỉ là MỘT đường sinh ra tình trạng này — một `answer: ['7']` đi kèm
    // `scaleMax: 5` còn tới từ file backup người dùng tự sửa, từ import JSON và
    // từ client bản khác, không cần ai bấm gì. Bịt mỗi đường UI thì màn hình
    // hiện thang trống trong khi Tổng hợp/Markdown/PDF/trang công khai `/p/`
    // vẫn khẳng định "7/5" và đếm câu này là đã trả lời — hai nơi nói ngược
    // nhau, đúng lớp lỗi mà nhánh `check` ngay trên đã xử lý.
    case 'scale': {
      const muc = model.answer[0]?.trim() ?? ''
      if (!/^\d+$/.test(muc)) return false
      const so = Number.parseInt(muc, 10)
      return so >= 1 && so <= model.scaleMax
    }
    case 'text':
    case 'number':
    case 'date':
      // `number` bằng '0' PHẢI tính là đã trả lời — số không là một câu trả
      // lời, không phải chỗ trống.
      return model.answer.some((value) => value.trim() !== '')
    default:
      return kiemTraDuKieu(model.kind, false)
  }
}

/**
 * Ép `tsc` đỏ khi thêm một kiểu mới mà quên xử lý ở một `switch` nào đó: khi
 * mọi nhánh đã liệt kê đủ, `x` thu hẹp còn `never` và lệnh gọi hợp lệ; thiếu
 * một kiểu là `x` không còn `never` và biên dịch hỏng ngay tại đây.
 *
 * KHÔNG ném: toàn bộ sức mạnh bắt lỗi nằm ở kiểu tham số `never`, tức ở thời
 * điểm biên dịch, nên phần thân không cần làm gì hơn là trả về lối thoát an
 * toàn. Ném ở đây sẽ phá đúng bất biến ghi ở đầu file — hai hàm gọi nó nằm trên
 * đường render của `FormQuestion`, kể cả trang công khai `/p/`, nơi một ngoại lệ
 * rơi vào error boundary và làm cả tài liệu hiện fallback thay vì nội dung.
 */
export function kiemTraDuKieu<T>(_kieuChuaXuLy: never, loiThoat: T): T {
  return loiThoat
}