import { describe, expect, it } from 'vitest'
import { streamOpenAi } from './llmOpenAi.js'
import { LoiLlm, type SuKienLlm } from './llm.js'

const CFG = {
  nhaCungCap: 'openai' as const,
  apiKey: 'sk-test',
  model: 'gpt-5.6',
  baseUrl: 'https://api.openai.com',
  reasoningEffort: null,
}

/** Dựng thân SSE kiểu OpenAI: mỗi chunk một dòng `data:`, không có `event:`. */
function sseBody(payloads: string[]): ReadableStream<Uint8Array> {
  const enc = new TextEncoder()
  return new ReadableStream({
    start(ctrl) {
      for (const p of payloads) ctrl.enqueue(enc.encode(`data: ${p}\n\n`))
      ctrl.close()
    },
  })
}

const chunkChu = (text: string) =>
  JSON.stringify({ object: 'chat.completion.chunk', choices: [{ index: 0, delta: { content: text } }], usage: null })

const chunkUsage = (prompt: number, completion: number) =>
  JSON.stringify({
    object: 'chat.completion.chunk',
    choices: [],
    usage: { prompt_tokens: prompt, completion_tokens: completion, total_tokens: prompt + completion },
  })

function fakeFetch(status: number, body: ReadableStream<Uint8Array> | null) {
  const calls: Array<{ url: string; init: RequestInit }> = []
  const fn = (async (url: unknown, init: unknown) => {
    calls.push({ url: String(url), init: init as RequestInit })
    return new Response(body, { status })
  }) as typeof fetch
  return { fn, calls }
}

async function gom(gen: AsyncGenerator<SuKienLlm>): Promise<SuKienLlm[]> {
  const ra: SuKienLlm[] = []
  for await (const ev of gen) ra.push(ev)
  return ra
}

describe('streamOpenAi — hình dạng request', () => {
  it('gọi /v1/chat/completions với Bearer, stream + include_usage, system nằm trong messages', async () => {
    const { fn, calls } = fakeFetch(200, sseBody([chunkChu('a'), chunkUsage(3, 1), '[DONE]']))
    await gom(streamOpenAi(CFG, { cheDo: 'sinh', yeuCau: 'x' }, fn))

    expect(calls[0].url).toBe('https://api.openai.com/v1/chat/completions')
    const headers = calls[0].init.headers as Record<string, string>
    expect(headers.Authorization).toBe('Bearer sk-test')
    // `x-api-key`/`anthropic-version` là của giao thức Anthropic, không được lẫn sang.
    expect(headers['x-api-key']).toBeUndefined()

    const body = JSON.parse(String(calls[0].init.body))
    expect(body.model).toBe('gpt-5.6')
    expect(body.stream).toBe(true)
    expect(body.stream_options).toEqual({ include_usage: true })
    // OpenAI dùng `max_completion_tokens`; `max_tokens` là tên cũ.
    expect(body.max_completion_tokens).toBe(4096)
    expect(body.max_tokens).toBeUndefined()
    // `thinking` là tham số Anthropic — gửi sang OpenAI sẽ bị 400.
    expect(body.thinking).toBeUndefined()
    // System prompt phải nằm trong messages, không phải trường `system` riêng.
    expect(body.system).toBeUndefined()
    expect(body.messages[0].role).toBe('system')
    expect(String(body.messages[0].content).length).toBeGreaterThan(0)
    expect(body.messages[1].role).toBe('user')
    expect(String(body.messages[1].content)).toContain('x')
  })

  // Giá trị hợp lệ của `reasoning_effort` PHỤ THUỘC MODEL (gpt-5 nhận 'minimal',
  // gpt-5.6 nhận 'none'), nên hardcode là 400 chờ sẵn. Không đặt thì bỏ hẳn
  // trường, để provider tự quyết.
  it('bỏ hẳn reasoning_effort khi không cấu hình', async () => {
    const { fn, calls } = fakeFetch(200, sseBody([chunkChu('a'), '[DONE]']))
    await gom(streamOpenAi(CFG, { cheDo: 'sinh', yeuCau: 'x' }, fn))
    expect(JSON.parse(String(calls[0].init.body)).reasoning_effort).toBeUndefined()
  })

  it('gửi reasoning_effort đúng giá trị đã cấu hình', async () => {
    const { fn, calls } = fakeFetch(200, sseBody([chunkChu('a'), '[DONE]']))
    await gom(streamOpenAi({ ...CFG, reasoningEffort: 'none' }, { cheDo: 'sinh', yeuCau: 'x' }, fn))
    expect(JSON.parse(String(calls[0].init.body)).reasoning_effort).toBe('none')
  })
})

describe('streamOpenAi — đọc stream', () => {
  it('ráp token theo thứ tự rồi phát xong kèm usage của chunk cuối', async () => {
    const { fn } = fakeFetch(200, sseBody([
      chunkChu('Xin '), chunkChu('chào'), chunkUsage(12, 7), '[DONE]',
    ]))
    expect(await gom(streamOpenAi(CFG, { cheDo: 'sinh', yeuCau: 'x' }, fn))).toEqual([
      { loai: 'token', text: 'Xin ' },
      { loai: 'token', text: 'chào' },
      { loai: 'xong', inputTokens: 12, outputTokens: 7 },
    ])
  })

  // `[DONE]` KHÔNG phải JSON. Parser dùng chung với Anthropic sẽ ném
  // SyntaxError ở đúng chunk cuối của MỌI lượt gọi nếu không chặn sentinel.
  it('sentinel [DONE] không làm ném', async () => {
    const { fn } = fakeFetch(200, sseBody([chunkChu('a'), chunkUsage(1, 1), '[DONE]']))
    await expect(gom(streamOpenAi(CFG, { cheDo: 'sinh', yeuCau: 'x' }, fn))).resolves.toHaveLength(2)
  })

  it('chunk rỗng/không có content (chunk mở đầu chỉ mang role) bị bỏ qua', async () => {
    const moDau = JSON.stringify({ choices: [{ index: 0, delta: { role: 'assistant' } }] })
    const { fn } = fakeFetch(200, sseBody([moDau, chunkChu('a'), chunkUsage(1, 1), '[DONE]']))
    expect(await gom(streamOpenAi(CFG, { cheDo: 'sinh', yeuCau: 'x' }, fn))).toEqual([
      { loai: 'token', text: 'a' },
      { loai: 'xong', inputTokens: 1, outputTokens: 1 },
    ])
  })

  // Không có `xong` thì aiApi.ts không gửi event `xong` xuống client, và
  // goiAiStream phía client sẽ ném "đứt giữa chừng" dù lượt gọi hoàn toàn ổn.
  it('stream kết thúc mà KHÔNG có chunk usage vẫn phát xong, output ước lượng khác 0', async () => {
    const { fn } = fakeFetch(200, sseBody([chunkChu('Một đoạn dài vừa đủ để ước lượng'), '[DONE]']))
    const suKien = await gom(streamOpenAi(CFG, { cheDo: 'sinh', yeuCau: 'x' }, fn))
    const cuoi = suKien[suKien.length - 1]
    expect(cuoi.loai).toBe('xong')
    if (cuoi.loai === 'xong') {
      expect(cuoi.inputTokens).toBe(0)
      expect(cuoi.outputTokens).toBeGreaterThan(0)
    }
  })

  it('HTTP lỗi → ném LoiLlm mang đúng status', async () => {
    const { fn } = fakeFetch(429, null)
    await expect(gom(streamOpenAi(CFG, { cheDo: 'sinh', yeuCau: 'x' }, fn))).rejects.toMatchObject({
      name: 'LoiLlm',
      status: 429,
    })
    await expect(gom(streamOpenAi(CFG, { cheDo: 'sinh', yeuCau: 'x' }, fn))).rejects.toBeInstanceOf(LoiLlm)
  })
})

// Người dùng bấm Huỷ → client abort fetch tới /api/ai/stream → Hono huỷ
// `c.req.raw.signal`. Nếu signal đó KHÔNG đi tiếp xuống lượt gọi nhà cung cấp
// thì OpenAI vẫn sinh nốt 4096 token và vẫn tính tiền — trả tiền cho chữ không
// ai đọc, và sổ trần ngày ghi thiếu vì server đã ngừng đọc stream.
describe('streamOpenAi — huỷ lượt gọi', () => {
  it('truyền signal xuống fetch tới nhà cung cấp', async () => {
    const { fn, calls } = fakeFetch(200, sseBody([chunkChu('a'), '[DONE]']))
    const ac = new AbortController()
    await gom(streamOpenAi(CFG, { cheDo: 'sinh', yeuCau: 'x' }, fn, ac.signal))
    expect(calls[0].init.signal).toBe(ac.signal)
  })

  it('không có signal → không gửi trường signal', async () => {
    const { fn, calls } = fakeFetch(200, sseBody([chunkChu('a'), '[DONE]']))
    await gom(streamOpenAi(CFG, { cheDo: 'sinh', yeuCau: 'x' }, fn))
    expect(calls[0].init.signal).toBeUndefined()
  })
})
