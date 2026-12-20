import { CHU_CAU_TRA_LOI_XUAT, type ChuCauTraLoi } from '../../chuXuat'
import { isAnswered, kiemTraDuKieu, type FormQuestionModel } from './formModel'

/**
 * KHÔNG import gì từ `@blocknote/*` trong file này. Nó nằm trên đồ thị import
 * của CẢ entry chính (qua `collab/exportImport.ts`) lẫn entry công khai (qua
 * `pdfExport.tsx`/`templateBlocksExternalHTML.tsx`), nên một import BlockNote ở
 * đây có thể bị rollup gom vào chunk DÙNG CHUNG giữa hai entry — tree-shaking
 * không cắt qua chunk chung. Gate `publicEntrySize.test.ts`/
 * `bundleEntrySize.test.ts`/`publicBundleIsolation.test.ts` sẽ đỏ, nhưng chỉ
 * báo "vượt trần KB" chứ không trỏ về nguyên nhân — nên ghi ở đây.
 *
 * Chuỗi hiển thị của đáp án — MỘT nguồn chân lý cho năm nơi: block ở chế độ
 * đọc, khối Tổng hợp, `toExternalHTML` (markdown), mapping PDF, và
 * `blocksPlainText` (ô tìm kiếm).
 *
 * Trước khi có file này, chỉ hai nơi đầu cần định dạng và mỗi nơi tự viết một
 * bản. Ba đường xuất mới của đợt này nâng số bản sao lên năm — đủ để một sửa
 * đổi ở một chỗ trôi lệch khỏi bốn chỗ kia mà không test nào bắt được.
 *
 * Chưa trả lời trả về chuỗi RỖNG chứ không phải "Chưa trả lời": mỗi nơi gọi tự
 * quyết cách nói chỗ trống của mình (block hiện một dòng riêng có class, Tổng
 * hợp gom vào danh sách `unanswered`, markdown bỏ qua).
 *
 * `chu` mặc định là bộ chữ xuất (tiếng Việt cố định): mọi đường xuất và tìm toàn văn
 * gọi không truyền. Chỉ màn hình/PDF theo ngôn ngữ giao diện mới truyền bộ `t()`.
 */
export function answerText(model: FormQuestionModel, chu: ChuCauTraLoi = CHU_CAU_TRA_LOI_XUAT): string {
  if (!isAnswered(model)) return ''

  switch (model.kind) {
    case 'single':
    case 'multi':
    case 'select': {
      // Duyệt theo THỨ TỰ OPTION chứ không theo thứ tự trong `answer`: thứ tự
      // người dùng bấm là ngẫu nhiên, còn thứ tự trên màn hình thì ổn định —
      // cùng một bộ đáp án phải luôn cho cùng một chuỗi.
      const daChon = new Set(model.answer)
      return model.options
        .filter((option) => daChon.has(option.id))
        .map((option) => option.label)
        .join(', ')
    }
    case 'number': {
      const so = model.answer[0]?.trim() ?? ''
      return model.unit.trim() === '' ? so : `${so} ${model.unit.trim()}`
    }
    case 'date':
      return ngayVietNam(model.answer[0] ?? '')
    case 'scale':
      return `${model.answer[0]?.trim() ?? ''}/${model.scaleMax}`
    case 'check':
      return chu.co
    case 'text':
      return model.answer.join('\n').trim()
    default:
      return kiemTraDuKieu(model.kind, '')
  }
}

/**
 * `YYYY-MM-DD` → `DD/MM/YYYY`.
 *
 * Chuỗi không đúng dạng ISO được TRẢ NGUYÊN VĂN, không đi qua `new Date()`:
 * một chuỗi rác lọt vào `Date` cho `Invalid Date` hoặc — tệ hơn — một ngày có
 * thật nhưng khác hẳn thứ người dùng gõ. Hiện lại đúng thứ họ gõ là hành vi
 * trung thực duy nhất ở đây.
 */
function ngayVietNam(iso: string): string {
  const khop = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim())
  if (khop === null) return iso.trim()
  return `${khop[3]}/${khop[2]}/${khop[1]}`
}

/** Đáp án hiển thị nhiều dòng — chỉ văn bản dài. */
export function laDapAnNhieuDong(model: FormQuestionModel): boolean {
  return model.kind === 'text'
}

/**
 * Cặp chữ hiển thị của MỘT câu hỏi, kèm fallback khi rỗng — MỘT nguồn chân lý
 * cho ba nơi: block ở chế độ đọc (`FormQuestion.tsx`), markdown
 * (`templateBlocksExternalHTML.tsx`), và PDF (`pdfExport.tsx`). Trước hàm này,
 * cặp fallback ("Câu hỏi chưa đặt tên" / "Chưa trả lời") tồn tại nguyên văn ở
 * cả ba nơi — đúng loại lặp mà `answerText` được lập ra để dập (xem docstring
 * trên): một sửa copy ở một chỗ trôi lệch khỏi hai chỗ kia mà không test nào
 * bắt được.
 */
export function hienThiCauHoi(
  model: FormQuestionModel,
  chu: ChuCauTraLoi = CHU_CAU_TRA_LOI_XUAT,
): { cauHoi: string; dapAn: string; daTraLoi: boolean } {
  const raw = answerText(model, chu)
  return {
    cauHoi: model.prompt.trim() === '' ? chu.cauHoiChuaDatTen : model.prompt,
    dapAn: raw === '' ? chu.chuaTraLoi : raw,
    // `dapAn` LUÔN khác rỗng (đã áp fallback ở trên) — cờ này là cách duy
    // nhất để nơi gọi biết đó là fallback hay đáp án thật, ví dụ
    // `FormQuestion.tsx` cần nó để chọn className hiển thị.
    daTraLoi: raw !== '',
  }
}
