import {
  CHU_CAU_TRA_LOI_XUAT,
  CHU_TONG_HOP_XUAT,
  type ChuCauTraLoi,
  type ChuTongHopForm,
} from '../../chuXuat'
import { isAnswered, type FormQuestionModel } from './formModel'
import { answerText, hienThiCauHoi, laDapAnNhieuDong } from './answerText'
import type { CollectedQuestion } from './formCollect'

/** Độ dài tối đa của nhãn suy ra từ `prompt` khi `key` bỏ trống. */
const NHAN_TOI_DA = 40

export interface SummaryLine {
  label: string
  value: string
  /** Đáp án là văn bản dài — hiển thị xuống dòng, trích dẫn, thay vì nối cùng dòng. */
  multiline: boolean
}

export interface SummaryView {
  answered: number
  total: number
  /** CHỈ chứa câu đã trả lời. Câu còn trống nằm ở `unanswered`. */
  lines: SummaryLine[]
  unanswered: string[]
}

function nhanCua(model: FormQuestionModel, chu: ChuCauTraLoi): string {
  if (model.key.trim() !== '') return model.key
  const prompt = model.prompt.trim()
  // Fallback "Câu hỏi chưa đặt tên" LẤY LẠI từ `hienThiCauHoi` — MỘT nguồn
  // chân lý cho cả bốn nơi (block chế độ đọc, Markdown, PDF, khối Tổng hợp),
  // không phải bản sao thứ tư của cùng chuỗi. Không cắt ngắn:
  // cắt 40 ký tự chỉ áp cho PROMPT thật, không áp cho câu fallback.
  if (prompt === '') return hienThiCauHoi(model, chu).cauHoi
  return prompt.length > NHAN_TOI_DA ? `${prompt.slice(0, NHAN_TOI_DA)}…` : prompt
}

export function buildSummary(
  questions: readonly CollectedQuestion[],
  chu: ChuCauTraLoi = CHU_CAU_TRA_LOI_XUAT,
): SummaryView {
  const lines: SummaryLine[] = []
  const unanswered: string[] = []

  for (const { model } of questions) {
    const label = nhanCua(model, chu)
    if (isAnswered(model)) {
      lines.push({ label, value: answerText(model, chu), multiline: laDapAnNhieuDong(model) })
    } else {
      unanswered.push(label)
    }
  }

  return { answered: lines.length, total: questions.length, lines, unanswered }
}

/**
 * Bộ ký hiệu quyết định CÁCH mỗi dòng của khối Tổng hợp được viết ra —
 * MỘT chỗ duy nhất cho layout (tiêu đề, dòng nhãn-đơn, dòng nhãn của mục
 * nhiều dòng, dòng trích dẫn, dòng cảnh báo còn trống), tham số hoá để
 * `summaryToMarkdown` phục vụ được cả hai đích:
 * - Markdown (web, `exportBlocksToMarkdown`) — `MARKDOWN_SUMMARY_SYMBOLS`,
 *   hành vi mặc định, giữ nguyên như trước khi có tham số này.
 * - PDF (`pdfExport.tsx`) — `PLAIN_SUMMARY_SYMBOLS`. PDF không có bộ diễn
 *   dịch Markdown nào; in nguyên văn `## `/`**`/`- `/`> ` ra file là để lộ cú
 *   pháp của một định dạng khác cho người nhận tài liệu.
 *
 * Không đẻ thêm một hàm dựng layout thứ hai hay một prop thứ hai cạnh
 * `frozen`: cách dựng này dựa trên nguyên tắc `answerText` — MỘT nguồn sự
 * thật — nên biến thể là THAM SỐ của cùng một hàm, không phải bản sao.
 */
export interface SummarySymbols {
  h2: (text: string) => string
  /** Dòng một nhãn có giá trị ngắn, ví dụ `- **Lưu trữ:** Postgres`. */
  bullet: (label: string, value: string) => string
  /** Dòng nhãn của một mục nhiều dòng, KHÔNG kèm giá trị — giá trị nằm ở các dòng `quote` theo sau. */
  bulletLabel: (label: string) => string
  quote: (line: string) => string
  /** Nhận dòng cảnh báo ĐÃ dựng bằng bộ chữ (`ChuTongHopForm.canhBao`). */
  warn: (dong: string) => string
}

export const MARKDOWN_SUMMARY_SYMBOLS: SummarySymbols = {
  h2: (text) => `## ${text}`,
  bullet: (label, value) => `- **${label}:** ${value}`,
  bulletLabel: (label) => `- **${label}:**`,
  // Mỗi dòng một dấu trích dẫn: Markdown gộp các dòng liền nhau thành một
  // đoạn, nên trích dẫn một lần rồi xuống dòng trần sẽ mất ngắt dòng.
  quote: (line) => `  > ${line}`,
  warn: (dong) => dong,
}

/** Chữ thuần, không ký hiệu Markdown — dùng cho đích không có bộ diễn dịch (PDF). */
export const PLAIN_SUMMARY_SYMBOLS: SummarySymbols = {
  h2: (text) => text,
  bullet: (label, value) => `${label}: ${value}`,
  bulletLabel: (label) => `${label}:`,
  quote: (line) => line,
  // `⚠` (nằm trong `ChuTongHopForm.canhBao`) KHÔNG phải cú pháp Markdown, nên giữ nó ở
  // bản chữ thuần không mâu thuẫn mục đích của bộ ký hiệu này — và đã đo trên
  // PDF thật: font in được ký tự này nguyên vẹn.
  warn: (dong) => dong,
}

/** Câu đếm "đã trả lời a/b" (+ phần còn trống) — dùng chung cho màn hình và bản xuất. */
export function cauDem(view: SummaryView, chu: ChuTongHopForm): string {
  const dem = chu.daTraLoi(view.answered, view.total)
  return view.unanswered.length === 0 ? dem : dem + chu.conTrong(view.unanswered.length)
}

export function summaryToMarkdown(
  view: SummaryView,
  title: string,
  symbols: SummarySymbols = MARKDOWN_SUMMARY_SYMBOLS,
  chu: ChuTongHopForm = CHU_TONG_HOP_XUAT,
): string {
  // Trang chưa có câu hỏi nào: "Đã trả lời 0/0 câu" ĐÚNG về số học nhưng SAI
  // về ý nghĩa khi in ra file gửi người khác. Một dòng trần thuật ngắn thay
  // thế — KHÔNG chép câu hướng dẫn thao tác của màn hình (đó là copy UI, lạc
  // chỗ trong file xuất), cũng không bỏ trắng (im lặng nuốt mất khối người
  // dùng đã chèn còn tệ hơn) — review M-5.
  const dem = view.total === 0 ? chu.chuaCoCauHoi : cauDem(view, chu)

  const phan: string[] = [symbols.h2(title), '', dem, '']

  for (const line of view.lines) {
    if (line.multiline) {
      phan.push(symbols.bulletLabel(line.label))
      for (const dong of line.value.split('\n')) phan.push(symbols.quote(dong))
    } else {
      phan.push(symbols.bullet(line.label, line.value))
    }
  }

  if (view.unanswered.length > 0) {
    phan.push('', symbols.warn(chu.canhBao(view.unanswered.join(' · '))))
  }

  return phan.join('\n')
}
