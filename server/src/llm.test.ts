// Test HỢP ĐỒNG chung + bộ điều phối nhà cung cấp. Giao thức của từng nhà cung
// cấp có file test riêng: `llmOpenAi.test.ts`, `llmAnthropic.test.ts`.
import { describe, expect, it } from 'vitest'
import { dungMessages, docDataSSE, streamLlm, uocLuongToken } from './llm.js'
import type { CauHinhLlm } from './config.js'
import {
  TRAN_SEO_TITLE,
  TRAN_SEO_DESCRIPTION,
  TRAN_SEO_MANG,
  TRAN_SEO_MUC,
  // @ts-expect-error — import chéo server → app
} from '../../src/collab/baiBlog'

const CFG_OPENAI: CauHinhLlm = {
  nhaCungCap: 'openai', apiKey: 'k', model: 'gpt-5.6',
  baseUrl: 'https://api.openai.com', reasoningEffort: null,
}
const CFG_ANTHROPIC: CauHinhLlm = {
  nhaCungCap: 'anthropic', apiKey: 'k', model: 'claude-sonnet-5',
  baseUrl: 'https://api.anthropic.com', reasoningEffort: null,
}

function fakeFetch() {
  const calls: string[] = []
  const fn = (async (url: unknown) => {
    calls.push(String(url))
    // Thân rỗng đóng ngay — đủ để xem request đi tới đâu, không cần chạy hết stream.
    return new Response(new ReadableStream({ start: (c) => c.close() }), { status: 200 })
  }) as typeof fetch
  return { fn, calls }
}

function bodyTu(text: string): ReadableStream<Uint8Array> {
  const enc = new TextEncoder()
  return new ReadableStream({ start(ctrl) { ctrl.enqueue(enc.encode(text)); ctrl.close() } })
}

describe('dungMessages', () => {
  it('server dựng system prompt — client không gửi messages thô', () => {
    const { system, messages } = dungMessages({ cheDo: 'sinh', yeuCau: 'viết mở bài', tieuDe: 'Kế hoạch' })
    expect(system.length).toBeGreaterThan(0)
    expect(messages).toHaveLength(1)
    expect(messages[0].content).toContain('viết mở bài')
  })

  it('chế độ sửa nhúng vùng chọn vào message', () => {
    const { messages } = dungMessages({ cheDo: 'sua', yeuCau: 'ngắn gọn hơn', vungChon: '# Đoạn gốc' })
    expect(messages[0].content).toContain('# Đoạn gốc')
  })
})

// ĐO THẬT trên production: bôi một đoạn, gõ "viết hoa toàn bộ" →
// kết quả trả về là "TIÊU ĐỀ TRANG: TRANG MỚI / ĐOẠN MARKDOWN CẦN SỬA: / ĐOẠN
// MỘT: …". Model viết hoa CẢ NHÃN của chính chúng ta vì user message trộn ba
// thứ khác loại (metadata trang, dữ liệu cần sửa, chỉ dẫn) thành một khối văn
// bản phẳng, không có ranh giới nào để phân biệt "cái cần thao tác" với "lời
// mô tả thao tác". Mọi yêu cầu dạng biến-đổi-nguyên-văn (viết hoa, dịch, đổi
// giọng văn) đều dính lỗi này.
describe('dungMessages — ranh giới giữa chỉ dẫn và dữ liệu', () => {
  const SUA = { cheDo: 'sua' as const, yeuCau: 'viết hoa toàn bộ', vungChon: 'Đoạn một: con mèo.', tieuDe: 'Trang mới' }

  it('sửa: dữ liệu người dùng nằm trong thẻ, tách khỏi yêu cầu', () => {
    const { messages } = dungMessages(SUA)
    expect(messages[0].content).toContain('<noi_dung>\nĐoạn một: con mèo.\n</noi_dung>')
    expect(messages[0].content).toContain('<yeu_cau>\nviết hoa toàn bộ\n</yeu_cau>')
  })

  // Ca hồi quy trực tiếp cho lỗi đã đo: nhãn tiếng Việt trần nằm cùng dòng với
  // dữ liệu chính là thứ model chép vào kết quả.
  it('sửa: KHÔNG còn nhãn tiếng Việt trần trong user message', () => {
    const { content } = dungMessages(SUA).messages[0]
    expect(content).not.toContain('Đoạn markdown cần sửa')
    expect(content).not.toContain('Yêu cầu sửa:')
    expect(content).not.toContain('Tiêu đề trang:')
  })

  // Tiêu đề là NGỮ CẢNH của trang, không phải nội dung cần biến đổi. Để nó
  // trong user message thì "dịch sang tiếng Anh" cũng dịch luôn tiêu đề và
  // nhét vào kết quả — đúng thứ đã xảy ra với "viết hoa toàn bộ".
  it('sửa: tiêu đề trang đi vào system, không lẫn vào dữ liệu cần sửa', () => {
    const { system, messages } = dungMessages(SUA)
    expect(system).toContain('Trang mới')
    expect(messages[0].content).not.toContain('Trang mới')
  })

  it('sửa: system dặn thẳng không in lại thẻ/nhãn', () => {
    const { system } = dungMessages(SUA)
    expect(system).toContain('<noi_dung>')
    expect(system).toMatch(/never print the tag names/i)
  })

  it('sinh: ngữ cảnh và yêu cầu cũng nằm trong thẻ riêng', () => {
    const { system, messages } = dungMessages({
      cheDo: 'sinh', yeuCau: 'viết tiếp', nguCanh: 'Phần trước con trỏ.', tieuDe: 'Kế hoạch',
    })
    expect(messages[0].content).toContain('<truoc_con_tro>\nPhần trước con trỏ.\n</truoc_con_tro>')
    expect(messages[0].content).toContain('<yeu_cau>\nviết tiếp\n</yeu_cau>')
    expect(system).toContain('Kế hoạch')
    expect(messages[0].content).not.toContain('Kế hoạch')
  })

  // Không có ngữ cảnh thì KHÔNG được dựng thẻ rỗng: `<truoc_con_tro>\n\n</…>`
  // đọc như "phần trước con trỏ là chuỗi rỗng", model dễ hiểu thành trang trắng.
  it('sinh: thiếu ngữ cảnh thì bỏ hẳn thẻ, không để thẻ rỗng', () => {
    const { messages } = dungMessages({ cheDo: 'sinh', yeuCau: 'viết mở bài' })
    expect(messages[0].content).not.toContain('<truoc_con_tro>')
    expect(messages[0].content).toContain('<yeu_cau>\nviết mở bài\n</yeu_cau>')
  })

  // Thiếu tiêu đề thì bỏ hẳn câu ngữ cảnh, không dựng câu cụt kiểu 'tiêu đề ""'.
  // Chỉ soi câu ngữ cảnh chứ không soi chữ "tiêu đề": lời dặn cố định có nhắc
  // "no label or heading" và đó là hợp lệ.
  it('không có tiêu đề trang thì system bỏ hẳn câu ngữ cảnh về tiêu đề', () => {
    const { system } = dungMessages({ cheDo: 'sua', yeuCau: 'x', vungChon: 'y' })
    expect(system).not.toContain('The open page is titled')
    expect(dungMessages({ cheDo: 'sinh', yeuCau: 'x' }).system).not.toContain('The open page is titled')
  })

  it('dan_y: nội dung trang trong <noi_dung>, yêu cầu cố định trong <yeu_cau>, không nhãn trần', () => {
    const { system, messages } = dungMessages({ cheDo: 'dan_y', yeuCau: '', noiDung: '## Ý tưởng\nviết về X', tieuDe: 'Bài X' })
    const nd = messages[0].content
    expect(nd).toContain('<noi_dung>\n## Ý tưởng\nviết về X\n</noi_dung>')
    expect(nd).toMatch(/<yeu_cau>\n[^<]*outline[^<]*\n<\/yeu_cau>/i)
    expect(nd.indexOf('<noi_dung>')).toBeLessThan(nd.indexOf('<yeu_cau>'))
    expect(nd).not.toMatch(/^Nội dung trang:/m)
    expect(system).toContain('outline')
    expect(system).toContain('"Bài X"')
  })

  it('seo: system đòi DUY NHẤT một object JSON với đúng bốn khoá và trần', () => {
    const { system, messages } = dungMessages({ cheDo: 'seo', yeuCau: '', noiDung: 'bài dài' })
    expect(system).toContain('JSON')
    for (const khoa of ['title', 'description', 'tags', 'tuKhoa']) expect(system).toContain(khoa)
    expect(system).toContain('70')
    expect(system).toContain('200')
    expect(system).toContain('10')
    expect(system).not.toContain('requested markdown')
    expect(messages[0].content).toContain('<noi_dung>\nbài dài\n</noi_dung>')
  })

  it('seo: bốn trần trong system khớp hằng client (chép tay, không có gate mirror)', () => {
    const { system } = dungMessages({ cheDo: 'seo', yeuCau: '', noiDung: 'x' })
    expect(system).toContain(`at most ${TRAN_SEO_TITLE} characters`)
    expect(system).toContain(`at most ${TRAN_SEO_DESCRIPTION} characters`)
    expect(system).toContain(`at most ${TRAN_SEO_MANG} `)
    expect(system).toContain(`at most ${TRAN_SEO_MUC} characters`)
  })

  // Ghi chú tiếng Việt vẫn phải ra tiếng Việt khi prompt viết bằng tiếng Anh:
  // luật ngôn ngữ đầu ra phải có ở mọi chế độ và không được ép một ngôn ngữ cố định.
  it.each(['sua', 'sinh', 'dan_y', 'seo'] as const)('%s: system có luật ngôn ngữ đầu ra, không ép tiếng Việt', (cheDo) => {
    const { system } = dungMessages({ cheDo, yeuCau: 'x', vungChon: 'y', noiDung: 'z' })
    expect(system).toMatch(/same language/i)
    // Without this a translation request would fight the "same language" rule.
    if (cheDo !== 'seo') expect(system).toMatch(/asks for a specific language/i)
    expect(system).not.toMatch(/tiếng Việt|Tiếng Việt/)
  })
})

describe('streamLlm — điều phối theo nhà cung cấp', () => {
  it('openai → gọi /v1/chat/completions', async () => {
    const { fn, calls } = fakeFetch()
    for await (const _ of streamLlm(CFG_OPENAI, { cheDo: 'sinh', yeuCau: 'x' }, fn)) void _
    expect(calls[0]).toBe('https://api.openai.com/v1/chat/completions')
  })

  it('anthropic → gọi /v1/messages', async () => {
    const { fn, calls } = fakeFetch()
    for await (const _ of streamLlm(CFG_ANTHROPIC, { cheDo: 'sinh', yeuCau: 'x' }, fn)) void _
    expect(calls[0]).toBe('https://api.anthropic.com/v1/messages')
  })
})

describe('docDataSSE — bộ đọc dùng chung', () => {
  it('chỉ trả phần sau "data: ", bỏ dòng event và dòng lạ', async () => {
    const ra: string[] = []
    for await (const d of docDataSSE(bodyTu('event: token\ndata: {"a":1}\n\n: ping\n\ndata: [DONE]\n\n'))) ra.push(d)
    expect(ra).toEqual(['{"a":1}', '[DONE]'])
  })

  it('khối bị chẻ giữa hai chunk vẫn ráp lại đúng', async () => {
    const enc = new TextEncoder()
    const nguyen = 'data: {"a":1}\n\ndata: {"b":2}\n\n'
    const giua = 8
    const body = new ReadableStream<Uint8Array>({
      start(ctrl) {
        ctrl.enqueue(enc.encode(nguyen.slice(0, giua)))
        ctrl.enqueue(enc.encode(nguyen.slice(giua)))
        ctrl.close()
      },
    })
    const ra: string[] = []
    for await (const d of docDataSSE(body)) ra.push(d)
    expect(ra).toEqual(['{"a":1}', '{"b":2}'])
  })

  it('khối cuối chưa có dòng trống kết thúc thì KHÔNG phát nửa vời', async () => {
    const ra: string[] = []
    for await (const d of docDataSSE(bodyTu('data: {"a":1}\n\ndata: {"chua'))) ra.push(d)
    expect(ra).toEqual(['{"a":1}'])
  })
})

describe('uocLuongToken', () => {
  it('làm tròn LÊN — thà đếm dôi còn hơn thủng trần', () => {
    expect(uocLuongToken('abcde')).toBe(2)
    expect(uocLuongToken('')).toBe(0)
  })
})
