import { isIP } from 'node:net'
import { docCorsOrigins } from './cors.js'
import type { NgonNguHttp } from './ngonNguHttp.js'
/** Nhà cung cấp LLM. `openai` là mặc định; `anthropic` giữ làm dự phòng. */
export type NhaCungCapLlm = 'openai' | 'anthropic'

export interface CauHinhLlm {
  nhaCungCap: NhaCungCapLlm
  apiKey: string
  model: string
  baseUrl: string
  /**
   * Mức suy luận gửi kèm mỗi lượt (chỉ OpenAI). `null` = KHÔNG gửi trường này,
   * để nhà cung cấp tự quyết.
   *
   * Không có giá trị mặc định an toàn vì tập giá trị hợp lệ PHỤ THUỘC MODEL,
   * và KHÔNG suy được từ tên dòng model. ĐÃ ĐO trên production:
   * `gpt-5.1` từ chối `minimal` bằng HTTP 400 — "Supported values are: 'none',
   * 'low', 'medium', and 'high'". Tài liệu nói dòng gpt-5 nhận `minimal`, nhưng
   * `gpt-5.1` thì không. Cách duy nhất chắc chắn là gọi thử một lượt và đọc
   * thông điệp lỗi — nó liệt kê thẳng tập hợp lệ.
   *
   * Đổi lại, để trống nghĩa là nhà cung cấp dùng mức trung bình: token đầu trễ
   * và token suy luận ăn vào trần đầu ra — đúng thứ phá "tầng nhanh". Nên đặt
   * tường minh sau khi chốt model.
   */
  reasoningEffort: string | null
}

const NHA_CUNG_CAP_HOP_LE: readonly NhaCungCapLlm[] = ['openai', 'anthropic']

/**
 * Chuẩn hoá base URL: bỏ dấu `/` cuối, RỒI bỏ luôn hậu tố `/v1` nếu có.
 *
 * Bước thứ hai không thừa: SDK OpenAI chính thức nhận base URL ĐÃ GỒM `/v1`
 * (mọi hướng dẫn cấu hình gateway đều viết theo kiểu đó), trong khi
 * `llmOpenAi.ts`/`llmAnthropic.ts` tự nối `/v1/...` vào sau. Chép nguyên giá
 * trị quen dùng sang đây sẽ thành `/v1/v1/chat/completions` → 404 trông y hệt
 * "gateway hỏng", mất hàng giờ mới lần ra.
 *
 * Cắt ở đây chứ KHÔNG ném lúc khởi động: hậu tố thừa là lỗi cấu hình vặt,
 * không đáng để cả notion-sync (kể cả phần không liên quan tới AI) không boot.
 */
function chuanHoaBaseUrl(url: string): string {
  return url.replace(/\/+$/, '').replace(/\/v1$/, '')
}

/** Mặc định theo từng nhà cung cấp — đổi provider không phải khai lại cả bộ env. */
const MAC_DINH_LLM: Record<NhaCungCapLlm, { model: string; baseUrl: string }> = {
  openai: { model: 'gpt-5.6', baseUrl: 'https://api.openai.com' },
  anthropic: { model: 'claude-sonnet-5', baseUrl: 'https://api.anthropic.com' },
}

export interface TranNguoiDung {
  tepMb: number
  /**
   * Trần TOÀN HỆ THỐNG cho bảng `files`, áp cho MỌI người kể cả admin (khác
   * `tepMb` — trần đó miễn admin, và ceiling thật sự là đĩa VPS).
   */
  tepMbHeThong: number
  trang: number
  linkCongKhai: number
  /** Số phản hồi tối đa MỖI FORM (đếm theo doc_name), không phải mỗi user. */
  phanHoiMoiForm: number
  /** Số tác vụ phụ đề/lồng tiếng worker MỖI USER trong 24 giờ trượt; admin miễn. */
  longTiengNgay: number
}

/** Signed webhook into a workflow worker: new `viet_bai` tasks are pushed to one trigger. */
export interface CauHinhTaskWebhook {
  url: string
  /** Last path segment of `url`; part of the signed string. */
  triggerId: string
  secret: string
}

export interface ServerConfig {
  port: number
  dataDir: string
  baseUrl: string
  databaseUrl: string
  collabPort: number
  /** Địa chỉ cả hai listener nghe. Mặc định loopback vì reverse proxy cùng máy; container đặt `0.0.0.0` vì proxy ở container khác. */
  bindHost: string
  /** Đường dẫn tới public.html của bản build ĐANG phục vụ (xem app.ts /p/:slug). */
  publicShellPath: string
  /** Cấu hình gọi LLM. `null` nghĩa là tính năng AI trong editor bị tắt (chưa đặt LLM_API_KEY). */
  llm: CauHinhLlm | null
  /** Trần tổng token (input + output) được dùng mỗi ngày, áp cho toàn server. */
  aiTranTokenNgay: number
  /** Trần theo user; admin không bị trần. */
  tran: TranNguoiDung
  /** Dubbing module on/off (`NOTIONRAY_DUBBING=1`); off by default so self-hosters get no dubbing routes. */
  dubbing: boolean
  /** Mở chế độ `/dubbing` cho user thường; tắt (mặc định) thì chỉ admin dùng được. */
  dubbingMoChoUser: boolean
  /** Origins allowed to call `/api/*` from another origin (`CORS_ORIGINS`); empty opens nothing. */
  corsOrigins: string[]
  /** Ngôn ngữ của tin server tự gửi (Telegram): `NOTIONRAY_LANG`, `en` mặc định. */
  ngonNguTin: NgonNguHttp
  /** Token bot Telegram (F4). `null` = kênh Telegram tắt, job không chạy — không phải lỗi khởi động. */
  telegramBotToken: string | null
  /** `null` = nothing is pushed; polling workers keep working. */
  taskWebhook: CauHinhTaskWebhook | null
}

function required(env: Record<string, string | undefined>, name: string): string {
  const value = env[name]
  if (value === undefined || value.trim() === '') {
    throw new Error(`Thiếu biến môi trường bắt buộc: ${name}`)
  }
  return value
}

function soNguyenDuong(env: Record<string, string | undefined>, name: string, macDinh: number): number {
  const raw = env[name]
  if (raw === undefined || raw.trim() === '') return macDinh
  const n = Number(raw.trim())
  if (!Number.isInteger(n) || n < 1) throw new Error(`${name} phải là số nguyên dương, nhận được: ${raw}`)
  return n
}

// Same path shape the receiving webhook route accepts (lowercase uuid).
const TRIGGER_RE = /^trigger_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

/**
 * Both or neither: a URL without its secret (or the reverse) is a half-done
 * deploy, and silently pushing nothing would only show up as tasks sitting in
 * `cho` for an hour. Error messages name the variables, never the secret.
 */
function taskWebhookTuEnv(env: Record<string, string | undefined>): CauHinhTaskWebhook | null {
  const url = env.TASK_WEBHOOK_URL?.trim() ?? ''
  const secret = env.TASK_WEBHOOK_SECRET?.trim() ?? ''
  if (url === '' && secret === '') return null
  if (url === '' || secret === '') {
    throw new Error('TASK_WEBHOOK_URL and TASK_WEBHOOK_SECRET must be set together (or both left empty)')
  }
  let triggerId = ''
  try {
    triggerId = new URL(url).pathname.split('/').at(-1) ?? ''
  } catch {
    // Reported below with the same message as a wrong path.
  }
  if (!TRIGGER_RE.test(triggerId)) {
    throw new Error(`TASK_WEBHOOK_URL must look like …/api/webhooks/trigger_<uuid>, got: ${url}`)
  }
  return { url, triggerId, secret }
}

// Gõ sai (`localhost`, `0.0.0.0:8787`) mà rơi im về loopback thì chỉ lộ ra ở proxy dưới dạng 502 khó hiểu.
function bindHostTuEnv(env: Record<string, string | undefined>): string {
  const v = env.BIND_HOST?.trim() ?? ''
  if (v === '') return '127.0.0.1'
  if (isIP(v) === 0) {
    throw new Error(`BIND_HOST must be an IP address such as 127.0.0.1 or 0.0.0.0, got: ${env.BIND_HOST}`)
  }
  return v
}

export function loadConfig(env: Record<string, string | undefined>): ServerConfig {
  // Validate PORT: phải là số nguyên dương, trong khoảng 1-65535
  let port = 8787
  if (env.PORT !== undefined) {
    const portStr = env.PORT.trim()
    if (portStr !== '') {
      const portNum = Number(portStr)
      if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
        throw new Error(`PORT phải là số nguyên từ 1 đến 65535, nhận được: ${portStr}`)
      }
      port = portNum
    }
  }

  const databaseUrl = required(env, 'DATABASE_URL')
  const collabPortRaw = env.COLLAB_PORT ?? '8788'
  const collabPort = Number(collabPortRaw)
  if (!Number.isInteger(collabPort) || collabPort < 1 || collabPort > 65535) {
    throw new Error('COLLAB_PORT không hợp lệ')
  }

  // Nhà cung cấp kiểm TRƯỚC và ném khi sai, kể cả lúc chưa có LLM_API_KEY: gõ
  // nhầm `LLM_PROVIDER=openAI` mà im lặng rơi về mặc định thì tới lượt gọi đầu
  // tiên mới lộ, có thể nhiều ngày sau khi deploy.
  const nhaCungCapTho = env.LLM_PROVIDER?.trim().toLowerCase()
  const nhaCungCap: NhaCungCapLlm =
    nhaCungCapTho === undefined || nhaCungCapTho === '' ? 'openai' : (nhaCungCapTho as NhaCungCapLlm)
  if (!NHA_CUNG_CAP_HOP_LE.includes(nhaCungCap)) {
    throw new Error(
      `LLM_PROVIDER phải là một trong ${NHA_CUNG_CAP_HOP_LE.join(' | ')}, nhận được: ${env.LLM_PROVIDER}`,
    )
  }

  // LLM tắt mặc định — chỉ bật khi có LLM_API_KEY. Thiếu key thì AI trong
  // editor coi như chưa cấu hình, không phải lỗi khởi động.
  const llmApiKey = env.LLM_API_KEY?.trim()
  const llmModel = env.LLM_MODEL?.trim()
  const llmBaseUrl = env.LLM_BASE_URL?.trim()
  const llmEffort = env.LLM_REASONING_EFFORT?.trim()
  const macDinh = MAC_DINH_LLM[nhaCungCap]
  const llm: CauHinhLlm | null =
    llmApiKey === undefined || llmApiKey === ''
      ? null
      : {
          nhaCungCap,
          apiKey: llmApiKey,
          model: llmModel !== undefined && llmModel !== '' ? llmModel : macDinh.model,
          baseUrl: chuanHoaBaseUrl(llmBaseUrl !== undefined && llmBaseUrl !== '' ? llmBaseUrl : macDinh.baseUrl),
          reasoningEffort: llmEffort !== undefined && llmEffort !== '' ? llmEffort : null,
        }

  // Validate AI_TRAN_TOKEN_NGAY: phải là số nguyên dương, mặc định 2 triệu.
  let aiTranTokenNgay = 2_000_000
  if (env.AI_TRAN_TOKEN_NGAY !== undefined && env.AI_TRAN_TOKEN_NGAY.trim() !== '') {
    const n = Number(env.AI_TRAN_TOKEN_NGAY.trim())
    if (!Number.isInteger(n) || n < 1) {
      throw new Error(`AI_TRAN_TOKEN_NGAY phải là số nguyên dương, nhận được: ${env.AI_TRAN_TOKEN_NGAY}`)
    }
    aiTranTokenNgay = n
  }

  const dubbing = env.NOTIONRAY_DUBBING === '1'
  const telegramBotToken = env.TELEGRAM_BOT_TOKEN?.trim()
  const ngonNguTho = env.NOTIONRAY_LANG?.trim() ?? ''
  if (ngonNguTho !== '' && ngonNguTho !== 'en' && ngonNguTho !== 'vi') {
    throw new Error(`NOTIONRAY_LANG phải là en hoặc vi (viết thường), nhận được: ${env.NOTIONRAY_LANG}`)
  }
  const ngonNguTin: NgonNguHttp = ngonNguTho === 'vi' ? 'vi' : 'en'

  return {
    port,
    dataDir: env.DATA_DIR ?? '/var/lib/notion-test',
    baseUrl: required(env, 'BASE_URL'),
    databaseUrl,
    collabPort,
    bindHost: bindHostTuEnv(env),
    publicShellPath: required(env, 'PUBLIC_SHELL_PATH'),
    llm,
    aiTranTokenNgay,
    tran: {
      tepMb: soNguyenDuong(env, 'TRAN_TEP_MB_MOI_USER', 200),
      tepMbHeThong: soNguyenDuong(env, 'TRAN_TEP_MB_HE_THONG', 1024),
      trang: soNguyenDuong(env, 'TRAN_TRANG_MOI_USER', 500),
      linkCongKhai: soNguyenDuong(env, 'TRAN_LINK_CONG_KHAI_MOI_USER', 100),
      phanHoiMoiForm: soNguyenDuong(env, 'TRAN_PHAN_HOI_MOI_FORM', 1000),
      longTiengNgay: soNguyenDuong(env, 'TRAN_LONG_TIENG_NGAY_MOI_USER', 3),
    },
    dubbing,
    // Opening dubbing to plain users only means something while the module itself is on.
    dubbingMoChoUser: dubbing && env.DUBBING_MO_CHO_USER === '1',
    corsOrigins: docCorsOrigins(env.CORS_ORIGINS),
    ngonNguTin,
    telegramBotToken: telegramBotToken === undefined || telegramBotToken === '' ? null : telegramBotToken,
    taskWebhook: taskWebhookTuEnv(env),
  }
}
