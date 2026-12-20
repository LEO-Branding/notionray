// Test giao thức Anthropic — nhà cung cấp DỰ PHÒNG (tắt mặc định). Tách khỏi
// `llm.test.ts` cho khớp cấu trúc nguồn: `llm.ts` nay chỉ giữ hợp đồng chung +
// bộ điều phối, mỗi giao thức có file riêng.
import { describe, expect, it } from 'vitest'
import { streamAnthropic } from './llmAnthropic.js'
import { LoiLlm } from './llm.js'

const CFG = {
  nhaCungCap: 'anthropic' as const,
  apiKey: 'k',
  model: 'claude-sonnet-5',
  baseUrl: 'https://api.anthropic.com',
  reasoningEffort: null,
}

function sseBody(events: Array<[string, unknown]>): ReadableStream<Uint8Array> {
  const enc = new TextEncoder()
  return new ReadableStream({
    start(ctrl) {
      for (const [ev, data] of events)
        ctrl.enqueue(enc.encode(`event: ${ev}\ndata: ${JSON.stringify(data)}\n\n`))
      ctrl.close()
    },
  })
}

const DONG_CHUAN: Array<[string, unknown]> = [
  ['message_start', { type: 'message_start', message: { usage: { input_tokens: 12 } } }],
  ['content_block_delta', { type: 'content_block_delta', delta: { type: 'text_delta', text: 'Xin ' } }],
  ['content_block_delta', { type: 'content_block_delta', delta: { type: 'text_delta', text: 'chào' } }],
  ['message_delta', { type: 'message_delta', usage: { output_tokens: 7 } }],
  ['message_stop', { type: 'message_stop' }],
]

function fakeFetch(status: number, body: ReadableStream<Uint8Array> | null) {
  const calls: Array<{ url: string; init: RequestInit }> = []
  const fn = (async (url: unknown, init: unknown) => {
    calls.push({ url: String(url), init: init as RequestInit })
    return new Response(body, { status })
  }) as typeof fetch
  return { fn, calls }
}

describe('streamAnthropic', () => {
  it('phát batDau → token theo thứ tự → xong kèm usage', async () => {
    const { fn, calls } = fakeFetch(200, sseBody(DONG_CHUAN))
    const suKien = []
    for await (const ev of streamAnthropic(CFG, { cheDo: 'sinh', yeuCau: 'x' }, fn)) suKien.push(ev)
    expect(suKien).toEqual([
      { loai: 'batDau', inputTokens: 12 },
      { loai: 'token', text: 'Xin ' },
      { loai: 'token', text: 'chào' },
      { loai: 'xong', inputTokens: 12, outputTokens: 7 },
    ])
    expect(calls[0].url).toBe('https://api.anthropic.com/v1/messages')
    const gui = JSON.parse(String(calls[0].init.body))
    expect(gui.stream).toBe(true)
    expect(gui.max_tokens).toBe(4096)
    expect(gui.model).toBe('claude-sonnet-5')
    // Thiếu trường này thì claude-sonnet-5 tự bật adaptive thinking mặc
    // định — token đầu trễ hàng chục giây, ăn chung max_tokens với câu trả lời.
    expect(gui.thinking).toEqual({ type: 'disabled' })
    // `reasoning_effort` là tham số OpenAI, không được lẫn sang Anthropic.
    expect(gui.reasoning_effort).toBeUndefined()
  })

  it('HTTP không 2xx → ném LoiLlm mang status', async () => {
    const { fn } = fakeFetch(429, null)
    await expect(async () => {
      for await (const _ of streamAnthropic(CFG, { cheDo: 'sinh', yeuCau: 'x' }, fn)) void _
    }).rejects.toThrow(LoiLlm)
  })

  it('event chẻ đôi giữa hai chunk vẫn ráp lại đúng', async () => {
    const enc = new TextEncoder()
    const nguyen = DONG_CHUAN.map(([ev, d]) => `event: ${ev}\ndata: ${JSON.stringify(d)}\n\n`).join('')
    const giua = Math.floor(nguyen.length / 2)
    const body = new ReadableStream<Uint8Array>({
      start(ctrl) {
        ctrl.enqueue(enc.encode(nguyen.slice(0, giua)))
        ctrl.enqueue(enc.encode(nguyen.slice(giua)))
        ctrl.close()
      },
    })
    const { fn } = fakeFetch(200, body)
    const tokens: string[] = []
    for await (const ev of streamAnthropic(CFG, { cheDo: 'sinh', yeuCau: 'x' }, fn))
      if (ev.loai === 'token') tokens.push(ev.text)
    expect(tokens.join('')).toBe('Xin chào')
  })
})

// Cùng lý do với bản OpenAI — xem `llmOpenAi.test.ts`.
describe('streamAnthropic — huỷ lượt gọi', () => {
  it('truyền signal xuống fetch tới nhà cung cấp', async () => {
    const { fn, calls } = fakeFetch(200, sseBody(DONG_CHUAN))
    const ac = new AbortController()
    for await (const _ of streamAnthropic(CFG, { cheDo: 'sinh', yeuCau: 'x' }, fn, ac.signal)) void _
    expect(calls[0].init.signal).toBe(ac.signal)
  })
})
