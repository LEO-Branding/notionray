// server/src/llmOpenAi.ts
//
// Giao thức OpenAI Chat Completions — nhà cung cấp MẶC ĐỊNH cho AI trong editor.
// Chọn Chat Completions (không phải Responses API) vì đây là bề mặt mà hầu hết
// proxy/nhà cung cấp tương thích OpenAI đều nói được, nên đổi sang một endpoint
// tương thích chỉ cần đổi `LLM_BASE_URL`.
//
// Hợp đồng ra ngoài là union `SuKienLlm` của `llm.ts`, giống hệt Anthropic.
import type { CauHinhLlm } from './config.js'
import {
  docDataSSE, LoiLlm, TRAN_TOKEN_RA, dungMessages, uocLuongToken,
  type SuKienLlm, type YeuCauAi,
} from './llm.js'

/** Sentinel kết thúc stream của OpenAI. KHÔNG phải JSON — không chặn trước khi
 *  `JSON.parse` thì mọi lượt gọi đều ném `SyntaxError` ở đúng chunk cuối. */
const KET_THUC = '[DONE]'

interface ChunkOpenAi {
  choices?: Array<{ delta?: { content?: unknown } }>
  usage?: { prompt_tokens?: number; completion_tokens?: number } | null
}

export async function* streamOpenAi(
  cfg: CauHinhLlm, yc: YeuCauAi, fetchFn: typeof fetch = fetch, signal?: AbortSignal,
): AsyncGenerator<SuKienLlm> {
  const { system, messages } = dungMessages(yc)
  const res = await fetchFn(`${cfg.baseUrl}/v1/chat/completions`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      Authorization: `Bearer ${cfg.apiKey}`,
    },
    // Người dùng bấm Huỷ → signal của request client lan tới đây → OpenAI
    // NGỪNG sinh. Không truyền thì nó chạy nốt tới trần 4096 token và vẫn tính
    // tiền cho chữ không ai đọc, còn sổ trần ngày thì ghi thiếu vì server đã
    // ngừng đọc stream.
    signal,
    body: JSON.stringify({
      model: cfg.model,
      // `max_completion_tokens`, KHÔNG phải `max_tokens` (tên cũ, model mới từ
      // chối). Lưu ý: với model có suy luận, trần này tính CẢ token suy luận.
      max_completion_tokens: TRAN_TOKEN_RA,
      stream: true,
      // Không bật thì chunk cuối KHÔNG mang `usage`, và sổ trần
      // `AI_TRAN_TOKEN_NGAY` phải sống bằng ước lượng.
      stream_options: { include_usage: true },
      // OpenAI không có trường `system` riêng như Anthropic — system prompt là
      // message đầu tiên.
      messages: [{ role: 'system', content: system }, ...messages],
      // Tương đương `thinking: disabled` bên Anthropic: không đặt thì mặc định
      // là mức trung bình, token đầu trễ và token suy luận ăn vào
      // `max_completion_tokens` — phá đúng mục tiêu "tầng nhanh".
      // KHÔNG hardcode giá trị: tập giá trị hợp lệ PHỤ THUỘC MODEL và không
      // suy được từ tên dòng model — ĐÃ ĐO trên production, `gpt-5.1` từ chối
      // 'minimal' bằng 400 dù tài liệu nói dòng gpt-5 có nhận. Vắng mặt thì bỏ
      // hẳn trường để nhà cung cấp tự quyết — xem `LLM_REASONING_EFFORT`.
      ...(cfg.reasoningEffort !== null ? { reasoning_effort: cfg.reasoningEffort } : {}),
    }),
  })
  if (!res.ok || res.body === null) throw new LoiLlm(res.status)

  let inputTokens = 0
  let outputTokens: number | null = null
  let daNhan = ''
  for await (const data of docDataSSE(res.body)) {
    if (data === KET_THUC) break
    const chunk = JSON.parse(data) as ChunkOpenAi
    // `usage` là `null` ở mọi chunk trừ chunk cuối, nên phải kiểm chứ không gán mù.
    if (chunk.usage != null) {
      inputTokens = Number(chunk.usage.prompt_tokens ?? 0)
      outputTokens = Number(chunk.usage.completion_tokens ?? 0)
    }
    // Chunk mở đầu chỉ mang `role`, chunk cuối `choices` rỗng — cả hai không có
    // chữ nào, bỏ qua thay vì phát token rỗng.
    const text = chunk.choices?.[0]?.delta?.content
    if (typeof text === 'string' && text !== '') {
      daNhan += text
      yield { loai: 'token', text }
    }
  }
  // LUÔN phát `xong`, kể cả khi không thấy chunk usage (bị cắt, hoặc endpoint
  // tương thích không hỗ trợ `include_usage`): thiếu nó thì client báo "đứt
  // giữa chừng" cho một lượt hoàn toàn bình thường. Không có usage thì ước
  // lượng output để sổ trần không bị ghi 0.
  yield { loai: 'xong', inputTokens, outputTokens: outputTokens ?? uocLuongToken(daNhan) }
}
