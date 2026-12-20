// src/ai/promptVietBai.ts
//
// Prompt cho task nặng "Viết bản đầy đủ". Khác tầng nhanh — nơi server
// dựng prompt — task nặng mang prompt THÔ sang worker (POST /api/agent/tasks,
// nên khuôn thẻ (dữ liệu tách khỏi chỉ dẫn) phải được giữ ở đây: dữ liệu
// trong thẻ có tên, chỉ dẫn trong <yeu_cau> đặt CUỐI. Hàm thuần, không import gì.

/** Dưới trần `TRAN_PROMPT = 24_000` của `POST /api/agent/tasks` (server) đúng
 *  2.000 ký tự để chừa chỗ cho tiêu đề (≤ 200), 10 từ khoá (≤ 500 + dấu phẩy)
 *  và thẻ/chỉ dẫn (~700, xem `YEU_CAU_VIET_BAI` bên dưới) — tổng prompt KHÔNG
 *  BAO GIỜ vượt 24.000 kể cả khi tiêu đề/từ khoá cùng chạm trần của chúng (test
 *  khoá bằng ca xấu nhất, đã đo tay: dư > 1.000 dưới trần). Cắt GIỮ ĐẦU vì ý
 *  tưởng và dàn ý nằm đầu trang (khác `nguCanh` của Ctrl+J cắt giữ cuối). */
export const TRAN_NOI_DUNG_PROMPT = 22_000

const boc = (ten: string, noiDung: string): string => `<${ten}>\n${noiDung}\n</${ten}>`

// KHÔNG nhắc tên thẻ trong câu này: test khẳng định "không có tuKhoa thì
// không có chuỗi <tu_khoa>" — nhắc tên thẻ ở đây là làm test đó vô nghĩa.
const YEU_CAU_VIET_BAI =
  'Write the full blog post based on the given idea and outline, following the order of the ' +
  'outline sections, with an introduction and a conclusion, working in the given keywords (if any) ' +
  'naturally. Write in the same language as the idea and outline, unless the idea asks for a specific language. Return ONLY the post markdown, ' +
  'no preamble, do not print the tag names, and do not copy the outline as a list.'

export function dungPromptVietBai(dauVao: {
  tieuDe: string
  markdown: string
  tuKhoa?: readonly string[]
}): string {
  const phan = [
    // Cắt 200 như trần tiêu đề của API agent: đường đổi tên trong app không có trần, tiêu đề dán nhầm cả đoạn văn sẽ đẩy prompt vượt 24.000 → 400.
    boc('tieu_de', dauVao.tieuDe.slice(0, 200)),
    boc('noi_dung', dauVao.markdown.slice(0, TRAN_NOI_DUNG_PROMPT)),
  ]
  if (dauVao.tuKhoa !== undefined && dauVao.tuKhoa.length > 0) phan.push(boc('tu_khoa', dauVao.tuKhoa.join(', ')))
  phan.push(boc('yeu_cau', YEU_CAU_VIET_BAI))
  return phan.join('\n\n')
}
