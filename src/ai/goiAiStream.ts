// src/ai/goiAiStream.ts
//
// Gọi POST /api/ai/stream và đọc SSE về từng token. Key lấy từ cài đặt sync
// sẵn có (cùng đường /api/files dùng) — AI chỉ hoạt động khi đã kết nối đồng bộ.
import { urlServer } from '../lib/gocServer'
import { t } from '../i18n/dich'
import type { KhoaDich } from '../i18n/kieu'
import { readSyncSettings } from '../sync/syncStore'

export interface YeuCauAiClient {
  /** `dan_y`/`seo`: hành động "AI bài viết" trên header — server cố định
   *  chỉ dẫn, client chỉ gửi `noiDung` toàn trang; `yeuCau` để rỗng. */
  cheDo: 'sinh' | 'sua' | 'dan_y' | 'seo'
  yeuCau: string
  vungChon?: string
  nguCanh?: string
  noiDung?: string
  tieuDe?: string
}

export class LoiAi extends Error {
  readonly thongBao: string
  /** Mã `error` server trả (`tran_ai_ngay`, `invalid_body`…), kể cả mã client
   *  chưa có câu dịch — caller phân nhánh theo mã chứ không theo câu chữ.
   *  `null` khi lỗi không đến từ một mã server (mạng, 401, thân không phải JSON). */
  readonly ma: string | null
  constructor(thongBao: string, ma: string | null = null) {
    super(thongBao)
    this.name = 'LoiAi'
    this.thongBao = thongBao
    this.ma = ma
  }
}

/** Người dùng CHỦ ĐỘNG dừng (AbortSignal) — không phải lỗi. Caller phân loại
 *  bằng `instanceof` để toast tone trung tính thay vì tone lỗi.
 *  Message cố định để ba nơi bắt không mỗi nơi một chữ. */
export class LoiAiDaDung extends LoiAi {
  constructor() {
    super(t('khung.ai.daDung'))
    this.name = 'LoiAiDaDung'
  }
}

/** Chỉ bản thân lỗi nói được "đây là dừng chủ động" — `signal.aborted` thì
 *  không: signal có thể được compose thêm timeout hay dùng chung nhiều lý do,
 *  và lỗi mạng/JSON hỏng xảy ra khi signal đã aborted vẫn là lỗi thật. Kiểm
 *  theo `name` chứ không `instanceof DOMException`: vài runtime (undici,
 *  polyfill) reject bằng Error thường mang tên AbortError. */
const laLoiAbort = (error: unknown): boolean => (error as { name?: unknown } | null | undefined)?.name === 'AbortError'

// Tập mã đã biết, có kiểu: `t()` trả lại chính tên khoá khi khoá thiếu nên không tra chuỗi tự do.
const MA_LOI_AI = {
  tran_ai_ngay: 'loiServer.tran_ai_ngay',
  ai_chua_cau_hinh: 'loiServer.ai_chua_cau_hinh',
  llm_qua_tai: 'loiServer.llm_qua_tai',
  llm_loi: 'loiServer.llm_loi',
} as const satisfies Record<string, KhoaDich>

/** Câu cho một mã lỗi AI của server, `null` khi mã lạ. */
export function copyLoi(ma: string): string | null {
  return Object.hasOwn(MA_LOI_AI, ma) ? t(MA_LOI_AI[ma as keyof typeof MA_LOI_AI]) : null
}

export async function goiAiStream(
  body: YeuCauAiClient,
  onToken: (text: string) => void,
  signal?: AbortSignal,
): Promise<string> {
  const { apiKey } = readSyncSettings()
  if (apiKey === null) throw new LoiAi(t('khung.ai.chuaKetNoi'))
  // `fetch` TỰ NÉM khi mất mạng/DNS hỏng/CORS chặn — `TypeError('Failed to
  // fetch')`, một chuỗi tiếng Anh của trình duyệt. Không bọc thì nó lọt thẳng
  // lên card AI (AiPromptCard đọc `error.message`), phá hợp đồng "mọi đường
  // hỏng đều ra LoiAi có copy tiếng Việt".
  let res: Response
  try {
    res = await fetch(urlServer('/api/ai/stream'), {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    })
  } catch (error) {
    if (laLoiAbort(error)) throw new LoiAiDaDung()
    throw new LoiAi(t('khung.ai.khongGoiDuocMayChuAi'))
  }
  if (!res.ok || res.body === null) {
    if (res.status === 401) throw new LoiAi(t('khung.chiaSe.api.keyHetHan'))
    let ma: string | null = null
    try {
      const loi = ((await res.json()) as { error?: unknown }).error
      ma = typeof loi === 'string' && loi !== '' ? loi : null
    } catch {
      ma = null
    }
    throw new LoiAi((ma !== null ? copyLoi(ma) : null) ?? t('khung.ai.goiHttp', { ma: res.status }), ma)
  }

  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  // ReadableStream giả lập trong test không tự gắn với AbortController như
  // fetch thật — phải tự đua reader.read() với sự kiện `abort` để một lượt
  // đọc đang treo (chờ chunk kế tiếp) cũng dừng lại ngay khi người dùng bấm
  // Dừng, thay vì treo tới khi kết nối thật timeout.
  const choAbort: Promise<never> | null = signal === undefined ? null : new Promise((_resolve, reject) => {
    // Message rỗng: catch dưới đổi nó thành `LoiAiDaDung` mang copy chuẩn.
    const bao = (): void => reject(new DOMException('', 'AbortError'))
    if (signal.aborted) bao()
    else signal.addEventListener('abort', bao, { once: true })
  })
  let dem = ''
  let vanBan = ''
  try {
    for (;;) {
      const { done, value } = choAbort !== null ? await Promise.race([reader.read(), choAbort]) : await reader.read()
      if (done) break
      dem += decoder.decode(value, { stream: true })
      for (;;) {
        const ranh = dem.indexOf('\n\n')
        if (ranh === -1) break
        const khoi = dem.slice(0, ranh)
        dem = dem.slice(ranh + 2)
        const eventLine = khoi.split('\n').find((l) => l.startsWith('event: '))
        const dataLine = khoi.split('\n').find((l) => l.startsWith('data: '))
        if (eventLine === undefined || dataLine === undefined) continue
        const event = eventLine.slice(7).trim()
        const data = JSON.parse(dataLine.slice(6)) as Record<string, unknown>
        if (event === 'token' && typeof data.text === 'string') {
          vanBan += data.text
          onToken(data.text)
        } else if (event === 'xong') {
          return vanBan
        } else if (event === 'loi') {
          // `ma` đi trước `thongBao`: `thongBao` của server là câu tiếng Anh (chỉ làm dự phòng), mã thì dịch được theo ngôn ngữ UI.
          const caMa = typeof data.ma === 'string' ? copyLoi(data.ma) : null
          throw new LoiAi(caMa ?? (typeof data.thongBao === 'string' ? data.thongBao : t('editor.ai.card.thatBai')))
        }
      }
    }
  } catch (error) {
    if (error instanceof LoiAi) throw error
    // Đồng nhất hợp đồng "reject LoiAi": abort dở dang (`choAbort` hoặc
    // reader.read() tự ném AbortError như fetch thật làm) không được lọt ra
    // ngoài dưới dạng DOMException/AbortError thô.
    if (laLoiAbort(error)) throw new LoiAiDaDung()
    // Còn lại là lỗi KHÔNG lường trước khi đọc stream — hay gặp nhất là
    // `JSON.parse` của dòng `data:` gặp payload cụt/hỏng, ném `SyntaxError`.
    // Cũng phải ra ngoài dưới dạng LoiAi (hợp đồng của hàm này), nhưng giữ
    // nguyên nhân gốc trong console để còn lần ra được.
    console.error('[ai] unexpected error while reading the AI stream', error)
    throw new LoiAi(t('khung.ai.aiKhongDoc'))
  }
  // Stream đóng mà không có event xong/loi — coi như đứt giữa chừng.
  throw new LoiAi(t('khung.ai.aiDutGiuaChung'))
}
