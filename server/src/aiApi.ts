// server/src/aiApi.ts
//
// Proxy LLM cho tính năng AI-trong-editor. Nhóm route này
// KHÔNG đụng Y.Doc — chỉ chuyển tiếp stream và giữ sổ trần token/ngày.
import type { Context, Hono } from 'hono'
import { streamSSE } from 'hono/streaming'
import type { CauHinhLlm } from './config.js'
import type { AgentTaskGon } from './db.js'
import type { Env } from './env.js'
import { LoiLlm, streamLlm, type SuKienLlm, type YeuCauAi } from './llm.js'

export interface AiDb {
  tongTokenNgay(ngay: string): Promise<number>
  congTokenNgay(ngay: string, inputTokens: number, outputTokens: number): Promise<void>
  layTasksTheoTrang(username: string, pageId: string): Promise<AgentTaskGon[]>
}

export interface AiDeps {
  db: AiDb
  llm: CauHinhLlm | null
  tranTokenNgay: number
  /** Tiêm để test — mặc định streamLlm thật. */
  streamLlmFn?: (
    cfg: CauHinhLlm, yc: YeuCauAi, fetchFn?: typeof fetch, signal?: AbortSignal,
  ) => AsyncGenerator<SuKienLlm>
}

const TRAN_YEU_CAU = 2000
const TRAN_NGU_CANH = 24_000
const TRAN_PAGE_ID = 200

/** Whitelist tường minh — kiểu `AgentTaskGon` đã không có `prompt` (tới 24k ký
 *  tự, chip không cần), nhưng giữ whitelist để một trường DB thêm sau này
 *  không tự động lộ ra response. */
const baoRaTask = (t: AgentTaskGon) => ({
  id: t.id, loai: t.loai, trangThai: t.trangThai, loi: t.loi, createdAt: t.createdAt,
})

function docBody(x: unknown): YeuCauAi | null {
  if (typeof x !== 'object' || x === null) return null
  const { cheDo, yeuCau, vungChon, nguCanh, noiDung, tieuDe } = x as Record<string, unknown>
  if (cheDo !== 'sinh' && cheDo !== 'sua' && cheDo !== 'dan_y' && cheDo !== 'seo') return null
  // `tieuDe` cũng phải có trần: `bodyLimit` toàn cục của /api/* là 10 MiB, mà
  // trần token/ngày chỉ được kiểm TRƯỚC lượt gọi rồi mới cộng sổ ở `finally` —
  // một tiêu đề khổng lồ tiêu sạch hạn mức trong đúng một lượt.
  if (tieuDe !== undefined && (typeof tieuDe !== 'string' || tieuDe.length > TRAN_NGU_CANH)) return null
  if (cheDo === 'dan_y' || cheDo === 'seo') {
    // Hai chế độ này: chỉ dẫn do server cố định (llm.ts), client chỉ đưa nội
    // dung trang. `yeuCau` để rỗng cho khớp hình `YeuCauAi` — dungMessages
    // không đọc nó ở hai nhánh này.
    if (typeof noiDung !== 'string' || noiDung.trim() === '' || noiDung.length > TRAN_NGU_CANH) return null
    return { cheDo, yeuCau: '', noiDung, tieuDe: tieuDe as string | undefined }
  }
  if (typeof yeuCau !== 'string' || yeuCau.trim() === '' || yeuCau.length > TRAN_YEU_CAU) return null
  for (const v of [vungChon, nguCanh]) {
    if (v !== undefined && (typeof v !== 'string' || v.length > TRAN_NGU_CANH)) return null
  }
  if (cheDo === 'sua' && (typeof vungChon !== 'string' || vungChon.trim() === '')) return null
  return { cheDo, yeuCau, vungChon: vungChon as string | undefined, nguCanh: nguCanh as string | undefined, tieuDe: tieuDe as string | undefined }
}

export function registerAiRoutes(app: Hono<Env>, deps: AiDeps): void {
  // Chip theo dõi task nặng của trang. Không kiểm
  // `deps.llm`: task do worker chạy bằng auth riêng, chip vẫn có nghĩa khi
  // server thiếu LLM_API_KEY.
  app.get('/api/ai/tasks', async (c: Context<Env>) => {
    const pageId = c.req.query('pageId')
    if (pageId === undefined || pageId === '' || pageId.length > TRAN_PAGE_ID)
      return c.json({ error: 'invalid_body' }, 400)
    const tasks = await deps.db.layTasksTheoTrang(c.get('username'), pageId)
    return c.json({ tasks: tasks.map(baoRaTask) })
  })

  app.post('/api/ai/stream', async (c: Context<Env>) => {
    if (deps.llm === null) return c.json({ error: 'ai_chua_cau_hinh' }, 503)
    let tho: unknown
    try { tho = await c.req.json() } catch { return c.json({ error: 'invalid_body' }, 400) }
    const body = docBody(tho)
    if (body === null) return c.json({ error: 'invalid_body' }, 400)

    // Ngày tính theo UTC, KHÔNG theo giờ VN (chủ ý):
    // trần làm mới lúc 00:00 UTC = 07:00 sáng giờ VN. Copy lỗi phía client
    // (`tran_ai_ngay` ở `src/i18n/vi/loiServer.ts` VÀ `src/i18n/en/loiServer.ts`,
    // hai bản) hard-code đúng mốc "07:00 sáng" này. Đổi sang tính theo giờ VN
    // thật thì PHẢI sửa cả hai copy đó cùng lúc, nếu không người dùng được báo sai giờ mà không gì cảnh báo.
    const ngay = new Date().toISOString().slice(0, 10)
    const daDung = await deps.db.tongTokenNgay(ngay)
    if (daDung >= deps.tranTokenNgay)
      return c.json({ error: 'tran_ai_ngay', daDung, tran: deps.tranTokenNgay }, 429)

    const llm = deps.llm
    // `c.req.raw.signal` abort khi client ngắt kết nối (bấm Huỷ, đóng tab).
    // Chuyển tiếp xuống lượt gọi nhà cung cấp để nó NGỪNG sinh — không thì
    // lượt đã bị bỏ vẫn chạy tới trần token và vẫn tính tiền.
    const stream = (deps.streamLlmFn ?? streamLlm)(llm, body, undefined, c.req.raw.signal)
    return streamSSE(c, async (s) => {
      let inputTokens = 0
      let outputTokens: number | null = null
      let daNhan = ''
      try {
        for await (const ev of stream) {
          if (ev.loai === 'batDau') inputTokens = ev.inputTokens
          else if (ev.loai === 'token') {
            daNhan += ev.text
            await s.writeSSE({ event: 'token', data: JSON.stringify({ text: ev.text }) })
          } else {
            // Lấy inputTokens từ CẢ `xong`, không chỉ từ `batDau`: Anthropic
            // báo input ngay ở `message_start` nhưng OpenAI chỉ trả usage ở
            // chunk CUỐI (không có `batDau` nào). Chỉ đọc `batDau` thì mọi lượt
            // gọi OpenAI vào sổ trần với input = 0 — trần ngày thủng âm thầm.
            inputTokens = ev.inputTokens
            outputTokens = ev.outputTokens
            await s.writeSSE({ event: 'xong', data: JSON.stringify({ inputTokens: ev.inputTokens, outputTokens: ev.outputTokens }) })
          }
        }
      } catch (error) {
        const quaTai = error instanceof LoiLlm && error.status === 429
        const thongBao = quaTai
          ? 'The AI provider is overloaded — try again in a few minutes.'
          : 'The AI call failed — try again.'
        // `ma` để client dựng câu theo ngôn ngữ UI; `thongBao` giữ cho client cũ.
        const ma = quaTai ? 'llm_qua_tai' : 'llm_loi'
        await s.writeSSE({ event: 'loi', data: JSON.stringify({ ma, thongBao }) })
      } finally {
        // Trần tính cả lượt đứt giữa chừng: thiếu usage thật thì ước
        // lượng 4 ký tự ≈ 1 token — thà đếm dôi còn hơn thủng trần.
        const output = outputTokens ?? Math.ceil(daNhan.length / 4)
        if (inputTokens > 0 || output > 0) {
          try {
            await deps.db.congTokenNgay(ngay, inputTokens, output)
          } catch (error) {
            // KHÔNG ném tiếp: người dùng đã nhận trọn nội dung qua SSE, và
            // `streamSSE` của Hono nuốt lỗi ném ra từ callback này — ném chỉ
            // đổi một sự cố ghi sổ thành một lỗi không ai đọc được.
            //
            // Nhưng cũng không được im: mất lượt này nghĩa là trần ngày đếm
            // hụt, và trần hụt thì tiêu quá hạn mức mà không có triệu chứng
            // nào. Dòng log là dấu vết DUY NHẤT còn lại để lần ra về sau.
            console.error(
              `[ai] không ghi được trần ngày (${ngay}, in=${inputTokens}, out=${output}) — hạn mức sẽ đếm hụt lượt này`,
              error,
            )
          }
        }
      }
    })
  })
}
