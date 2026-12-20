import { describe, expect, it } from 'vitest'
import { loadConfig } from './config.js'

const goc = {
  BASE_URL: 'https://x',
  DATABASE_URL: 'postgres://unused', PUBLIC_SHELL_PATH: './public.html',
  SSO_JWKS_URL: 'https://id.example.com/api/auth/jwks',
  SSO_ISSUER: 'https://id.example.com',
  SSO_AUDIENCE: 'https://id.example.com',
}

describe('cấu hình LLM', () => {
  it('thiếu LLM_API_KEY → llm là null, trần dùng mặc định', () => {
    const c = loadConfig(goc)
    expect(c.llm).toBeNull()
    expect(c.aiTranTokenNgay).toBe(2_000_000)
  })

  it('mặc định là OpenAI khi không đặt LLM_PROVIDER', () => {
    const c = loadConfig({ ...goc, LLM_API_KEY: 'sk-abc' })
    expect(c.llm).toEqual({
      nhaCungCap: 'openai', apiKey: 'sk-abc', model: 'gpt-5.6',
      baseUrl: 'https://api.openai.com', reasoningEffort: null,
    })
  })

  it('LLM_PROVIDER=anthropic → mặc định model/baseUrl đổi theo, không phải khai tay', () => {
    const c = loadConfig({ ...goc, LLM_API_KEY: 'k', LLM_PROVIDER: 'anthropic' })
    expect(c.llm).toEqual({
      nhaCungCap: 'anthropic', apiKey: 'k', model: 'claude-sonnet-5',
      baseUrl: 'https://api.anthropic.com', reasoningEffort: null,
    })
  })

  it('LLM_PROVIDER chấp nhận hoa/thường lẫn lộn', () => {
    expect(loadConfig({ ...goc, LLM_API_KEY: 'k', LLM_PROVIDER: 'Anthropic' }).llm?.nhaCungCap).toBe('anthropic')
  })

  // Gõ nhầm mà im lặng rơi về mặc định thì tới lượt gọi AI đầu tiên mới lộ — có
  // thể nhiều ngày sau khi deploy. Ném ngay lúc khởi động, cùng khuôn với
  // AI_TRAN_TOKEN_NGAY.
  it('LLM_PROVIDER lạ → ném NGAY lúc khởi động, kể cả khi chưa có LLM_API_KEY', () => {
    expect(() => loadConfig({ ...goc, LLM_API_KEY: 'k', LLM_PROVIDER: 'gemini' })).toThrow(/LLM_PROVIDER/)
    expect(() => loadConfig({ ...goc, LLM_PROVIDER: 'gemini' })).toThrow(/LLM_PROVIDER/)
  })

  // SDK OpenAI chính thức nhận base URL ĐÃ GỒM `/v1`, còn `llmOpenAi.ts` tự nối
  // `/v1/chat/completions`. Chép nguyên giá trị quen dùng của một gateway sang
  // đây sẽ thành `/v1/v1/...` → 404 trông y hệt "gateway hỏng".
  it('LLM_BASE_URL có hậu tố /v1 bị cắt, không thành /v1/v1', () => {
    const url = (env: Record<string, string>) => loadConfig({ ...goc, LLM_API_KEY: 'k', ...env }).llm?.baseUrl
    expect(url({ LLM_BASE_URL: 'https://gateway.example.com/v1' })).toBe('https://gateway.example.com')
    expect(url({ LLM_BASE_URL: 'https://gateway.example.com/v1/' })).toBe('https://gateway.example.com')
    // Không cắt nhầm phần thân: `/v1` chỉ bị bỏ khi nó là ĐUÔI.
    expect(url({ LLM_BASE_URL: 'https://gw.local/v1/nhanh' })).toBe('https://gw.local/v1/nhanh')
    expect(url({ LLM_BASE_URL: 'https://v1.example.com' })).toBe('https://v1.example.com')
  })

  it('LLM_BASE_URL bị cắt dấu / cuối, LLM_MODEL tuỳ đặt', () => {
    const c = loadConfig({
      ...goc, LLM_API_KEY: 'k', LLM_MODEL: 'gpt-5.4-mini', LLM_BASE_URL: 'https://proxy.local/',
    })
    expect(c.llm?.model).toBe('gpt-5.4-mini')
    expect(c.llm?.baseUrl).toBe('https://proxy.local')
  })

  // Giá trị hợp lệ phụ thuộc model nên config KHÔNG whitelist — chỉ chuyển tiếp
  // nguyên văn, để nhà cung cấp là nơi duy nhất phán xét.
  it('LLM_REASONING_EFFORT chuyển tiếp nguyên văn; rỗng = null (không gửi trường)', () => {
    expect(loadConfig({ ...goc, LLM_API_KEY: 'k', LLM_REASONING_EFFORT: 'none' }).llm?.reasoningEffort).toBe('none')
    expect(loadConfig({ ...goc, LLM_API_KEY: 'k', LLM_REASONING_EFFORT: 'minimal' }).llm?.reasoningEffort).toBe('minimal')
    expect(loadConfig({ ...goc, LLM_API_KEY: 'k', LLM_REASONING_EFFORT: '  ' }).llm?.reasoningEffort).toBeNull()
  })

  it('AI_TRAN_TOKEN_NGAY không phải số nguyên dương → ném lỗi', () => {
    expect(() => loadConfig({ ...goc, AI_TRAN_TOKEN_NGAY: '-5' })).toThrow()
    expect(() => loadConfig({ ...goc, AI_TRAN_TOKEN_NGAY: 'abc' })).toThrow()
  })
})
