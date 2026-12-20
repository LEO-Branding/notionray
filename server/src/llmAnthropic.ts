// server/src/llmAnthropic.ts
//
// Giao thức Anthropic Messages API — nhà cung cấp DỰ PHÒNG, TẮT MẶC ĐỊNH.
// Bật bằng `LLM_PROVIDER=anthropic`. Giữ lại có chủ đích (đừng xoá): đây là
// đường lui khi OpenAI hỏng, và là bản đối chiếu khi cần tách bạch lỗi nằm ở
// tầng proxy hay tầng nhà cung cấp.
//
// Hợp đồng ra ngoài là union `SuKienLlm` của `llm.ts`, giống hệt OpenAI.
import type { CauHinhLlm } from './config.js'
import {
  docDataSSE, LoiLlm, TRAN_TOKEN_RA, dungMessages,
  type SuKienLlm, type YeuCauAi,
} from './llm.js'

export async function* streamAnthropic(
  cfg: CauHinhLlm, yc: YeuCauAi, fetchFn: typeof fetch = fetch, signal?: AbortSignal,
): AsyncGenerator<SuKienLlm> {
  const { system, messages } = dungMessages(yc)
  const res = await fetchFn(`${cfg.baseUrl}/v1/messages`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': cfg.apiKey,
      'anthropic-version': '2023-06-01',
    },
    // Huỷ từ phía người dùng lan tới tận đây — xem comment cùng chỗ trong
    // `llmOpenAi.ts`.
    signal,
    // `thinking: disabled` — thiếu trường này thì model kiểu claude-sonnet-5
    // tự bật adaptive thinking mặc định: token đầu trễ hàng chục giây, và
    // phần thinking ăn chung `max_tokens` khiến câu trả lời cụt/rỗng. Phá
    // đúng mục tiêu "tầng nhanh" của tính năng này.
    body: JSON.stringify({
      model: cfg.model, max_tokens: TRAN_TOKEN_RA, stream: true, system, messages,
      thinking: { type: 'disabled' },
    }),
  })
  if (!res.ok || res.body === null) throw new LoiLlm(res.status)

  let inputTokens = 0
  for await (const dataLine of docDataSSE(res.body)) {
    const data = JSON.parse(dataLine) as Record<string, unknown>
    switch (data.type) {
      case 'message_start':
        inputTokens = Number((data.message as { usage?: { input_tokens?: number } }).usage?.input_tokens ?? 0)
        yield { loai: 'batDau', inputTokens }
        break
      case 'content_block_delta': {
        const delta = data.delta as { type?: string; text?: string }
        if (delta.type === 'text_delta' && typeof delta.text === 'string')
          yield { loai: 'token', text: delta.text }
        break
      }
      case 'message_delta':
        yield {
          loai: 'xong', inputTokens,
          outputTokens: Number((data.usage as { output_tokens?: number }).output_tokens ?? 0),
        }
        break
      case 'error':
        throw new LoiLlm(500)
      default:
        break
    }
  }
}
