// server/src/llm.ts
//
// HỢP ĐỒNG dùng chung cho mọi nhà cung cấp LLM + bộ điều phối chọn nhà cung cấp.
// Bản thân file này KHÔNG biết giao thức của ai cả — mỗi giao thức sống trong
// một file riêng:
//   - `llmOpenAi.ts`    — OpenAI Chat Completions. MẶC ĐỊNH.
//   - `llmAnthropic.ts` — Anthropic Messages. DỰ PHÒNG, tắt mặc định (bật bằng
//     `LLM_PROVIDER=anthropic`). Giữ lại CÓ CHỦ ĐÍCH, đừng xoá: nó là đường lui
//     khi OpenAI hỏng/đổi giá, và là bản đối chiếu khi cần biết lỗi nằm ở tầng
//     nào.
// Thêm nhà cung cấp thứ ba = thêm một file + một nhánh trong `streamLlm`, không
// đụng `aiApi.ts` (nó chỉ tiêu thụ union `SuKienLlm`).
//
// System prompt dựng Ở SERVER — client không bao giờ gửi messages thô
// (không cho client lạ cầm key tự chế prompt).
import type { CauHinhLlm } from './config.js'
import { streamAnthropic } from './llmAnthropic.js'
import { streamOpenAi } from './llmOpenAi.js'

export interface YeuCauAi {
  /** `dan_y`/`seo`: đọc TOÀN trang trong `noiDung`,
   *  `yeuCau` của client bị bỏ qua — chỉ dẫn do server cố định. */
  cheDo: 'sinh' | 'sua' | 'dan_y' | 'seo'
  yeuCau: string
  vungChon?: string
  nguCanh?: string
  /** Markdown toàn trang cho `dan_y`/`seo` — bắt buộc ở hai chế độ đó. */
  noiDung?: string
  tieuDe?: string
}

/**
 * Sự kiện chuẩn hoá mà MỌI nhà cung cấp phải phát ra. `aiApi.ts` chỉ biết union
 * này, không biết provider nào đang chạy.
 *
 * `batDau` là TUỲ CHỌN: Anthropic báo `input_tokens` ngay ở `message_start` nên
 * phát được sớm, còn OpenAI chỉ trả usage ở chunk CUỐI. Vì vậy `aiApi.ts` phải
 * lấy `inputTokens` từ CẢ `xong` chứ không chỉ từ `batDau` — nếu không thì mọi
 * lượt gọi OpenAI vào sổ trần với input = 0.
 *
 * `xong` là BẮT BUỘC ở mọi lượt kết thúc bình thường: thiếu nó thì `aiApi.ts`
 * không gửi event `xong` xuống client, và `goiAiStream` phía client sẽ báo
 * "Kết nối AI bị đứt giữa chừng" dù lượt gọi hoàn toàn ổn.
 */
export type SuKienLlm =
  | { loai: 'batDau'; inputTokens: number }
  | { loai: 'token'; text: string }
  | { loai: 'xong'; inputTokens: number; outputTokens: number }

export class LoiLlm extends Error {
  readonly status: number
  constructor(status: number) {
    super(`Nhà cung cấp LLM trả HTTP ${status}`)
    this.name = 'LoiLlm'
    this.status = status
  }
}

/** Trần token đầu ra cho MỘT lượt — chặn trên chi phí mỗi lượt gọi, độc lập với
 *  trần ngày `AI_TRAN_TOKEN_NGAY`. */
export const TRAN_TOKEN_RA = 4096

const HE_THONG_CHUNG =
  'You are a writing assistant inside a note-taking app. Return ONLY the requested ' +
  'markdown — no preamble, no explanation, no code fence. ' +
  "Write in the same language as the user's content; if there is no content, use the language of the request. " +
  'If the request asks for a specific language (for example a translation), use that language.'

/** Fixed instruction for "outline" — placed inside <yeu_cau> to keep the same tag
 *  boundary as every other mode; the server picks the text so the client cannot change it. */
// Do NOT name the tags in this sentence: a test pins `<yeu_cau>` with `[^<]*`, and the
// system prompt already says which tag holds which data.
const YEU_CAU_DAN_Y =
  'Draft an outline for a blog post from the idea in the given content: use a level-2 ' +
  'heading (##) for each main section, with 2-4 bullet points under each heading naming ' +
  'what will be written. Return only the outline; do not write the post and do not copy the original content.'

/** System for "fill SEO" — does NOT reuse HE_THONG_CHUNG because its "only markdown"
 *  sentence contradicts the JSON reply. Limits mirror `src/collab/baiBlog.ts` by hand. */
const HE_THONG_SEO =
  'You are an SEO assistant for a blog. Read the article in the <noi_dung> tag and return ONLY ' +
  'one valid JSON object, no code fence, no preamble, with exactly four keys: ' +
  '"title" (string, at most 70 characters), "description" (string, at most 200 characters), ' +
  '"tags" (array of at most 10 short strings, each at most 50 characters), ' +
  '"tuKhoa" (array of at most 10 search keywords, each at most 50 characters). ' +
  'Write every value in the same language as the article.'

/**
 * Bọc dữ liệu người dùng vào một thẻ có tên — ranh giới DUY NHẤT ngăn model
 * nhầm nhãn của chúng ta thành nội dung cần biến đổi.
 *
 * ĐO THẬT trên production: ghép thẳng
 * `Đoạn markdown cần sửa:\n<nội dung>` rồi gửi (không bọc thẻ) thì yêu cầu "viết hoa toàn bộ" trả
 * về `ĐOẠN MARKDOWN CẦN SỬA:` in hoa nằm trong kết quả, kèm cả
 * `TIÊU ĐỀ TRANG: TRANG MỚI`. Với văn bản phẳng, model không có cách nào biết
 * dòng nào là chỉ dẫn của hệ thống và dòng nào là dữ liệu — mọi yêu cầu
 * biến-đổi-nguyên-văn (viết hoa, dịch, đổi giọng văn) đều dính.
 *
 * Xuống dòng quanh nội dung là CỐ Ý: markdown có ý nghĩa theo dòng, dán sát
 * `<noi_dung># Tiêu đề` thì dấu `#` không còn ở đầu dòng.
 *
 * Không thoát `</noi_dung>` nếu người dùng gõ đúng chuỗi đó trong ghi chú:
 * dữ liệu ở đây là của CHÍNH họ (không phải nội dung bên thứ ba), nên rủi ro
 * dừng lại ở việc tự làm hỏng một lượt gọi của mình.
 */
const boc = (ten: string, noiDung: string): string => `<${ten}>\n${noiDung}\n</${ten}>`

/** Câu ngữ cảnh về tiêu đề trang, đặt trong SYSTEM chứ không phải user message:
 *  tiêu đề mô tả trang, không phải thứ cần biến đổi. Nằm chung với dữ liệu thì
 *  "dịch sang tiếng Anh" dịch luôn tiêu đề rồi nhét vào kết quả. */
function cauTieuDe(tieuDe: string | undefined): string {
  if (tieuDe === undefined || tieuDe === '') return ''
  return ` The open page is titled "${tieuDe}"; use it only as context, do not include it in the output.`
}

export function dungMessages(yc: YeuCauAi): { system: string; messages: Array<{ role: 'user'; content: string }> } {
  const phan: string[] = []
  if (yc.cheDo === 'dan_y') {
    phan.push(boc('noi_dung', yc.noiDung ?? ''))
    phan.push(boc('yeu_cau', YEU_CAU_DAN_Y))
    return {
      system:
        `${HE_THONG_CHUNG} The whole page content is in the <noi_dung> tag and the request to ` +
        `draft an outline is in the <yeu_cau> tag. Do not print the tag names.${cauTieuDe(yc.tieuDe)}`,
      messages: [{ role: 'user', content: phan.join('\n\n') }],
    }
  }
  if (yc.cheDo === 'seo') {
    phan.push(boc('noi_dung', yc.noiDung ?? ''))
    return {
      system: `${HE_THONG_SEO}${cauTieuDe(yc.tieuDe)}`,
      messages: [{ role: 'user', content: phan.join('\n\n') }],
    }
  }
  if (yc.cheDo === 'sua') {
    // Dữ liệu TRƯỚC, chỉ dẫn SAU: với ngữ cảnh dài, chỉ dẫn nằm cuối được tuân
    // thủ sát hơn — và câu cuối cùng model đọc là "làm gì", không phải "văn bản
    // nào".
    phan.push(boc('noi_dung', yc.vungChon ?? ''))
    phan.push(boc('yeu_cau', yc.yeuCau))
    return {
      system:
        `${HE_THONG_CHUNG} The user gives the markdown to edit in the <noi_dung> tag and ` +
        'the request in the <yeu_cau> tag. Apply the request to ONLY what is inside <noi_dung> and return ' +
        'the edited text so that it replaces it entirely. Never print the tag names, do not repeat the ' +
        `request, and add no label or heading that is not already in the original text.${cauTieuDe(yc.tieuDe)}`,
      messages: [{ role: 'user', content: phan.join('\n\n') }],
    }
  }
  if (yc.nguCanh !== undefined && yc.nguCanh !== '') phan.push(boc('truoc_con_tro', yc.nguCanh))
  phan.push(boc('yeu_cau', yc.yeuCau))
  return {
    system:
      `${HE_THONG_CHUNG} The user's request is in the <yeu_cau> tag; the content before the ` +
      'cursor (if any) is in the <truoc_con_tro> tag and is context only — write the NEW part ' +
      `that continues it, do not copy it, and do not print the tag names.${cauTieuDe(yc.tieuDe)}`,
    messages: [{ role: 'user', content: phan.join('\n\n') }],
  }
}

/**
 * Đọc một thân SSE, phát ra phần sau `data: ` của từng khối — dùng chung cho cả
 * hai giao thức (cả hai đều là SSE, chỉ khác JSON bên trong).
 *
 * Một event có thể bị chẻ giữa hai chunk mạng nên chỉ xử phần đã TRỌN VẸN (các
 * khối ngăn nhau bằng dòng trống), giữ phần dở lại trong bộ đệm.
 */
export async function* docDataSSE(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let dem = ''
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      dem += decoder.decode(value, { stream: true })
      for (;;) {
        const ranh = dem.indexOf('\n\n')
        if (ranh === -1) break
        const khoi = dem.slice(0, ranh)
        dem = dem.slice(ranh + 2)
        const dataLine = khoi.split('\n').find((l) => l.startsWith('data: '))
        if (dataLine !== undefined) yield dataLine.slice(6)
      }
    }
  } finally {
    reader.releaseLock()
  }
}

/** Ước lượng token khi nhà cung cấp không trả usage — 4 ký tự ≈ 1 token. Thà
 *  đếm dôi còn hơn thủng trần `AI_TRAN_TOKEN_NGAY`. */
export const uocLuongToken = (text: string): number => Math.ceil(text.length / 4)

/** Điểm vào DUY NHẤT cho `aiApi.ts` — chọn giao thức theo cấu hình. */
export function streamLlm(
  cfg: CauHinhLlm, yc: YeuCauAi, fetchFn: typeof fetch = fetch, signal?: AbortSignal,
): AsyncGenerator<SuKienLlm> {
  return cfg.nhaCungCap === 'anthropic'
    ? streamAnthropic(cfg, yc, fetchFn, signal)
    : streamOpenAi(cfg, yc, fetchFn, signal)
}
