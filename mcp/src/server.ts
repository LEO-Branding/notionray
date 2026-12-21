// MCP server mỏng cho API agent NotionRay (bọc API agent của server). Chạy trên PC
// người dùng (stdio), gọi HTTPS tới server. Mọi tool đi qua `goi` + `ketQua`
// duy nhất: Bearer, body JSON UTF-8 (thoát bẫy argv ANSI của Git Bash), lỗi
// HTTP trả nguyên văn dưới dạng isError — không dịch, không nuốt.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import { z } from 'zod'

export interface TuyChonMcp {
  baseUrl: string
  key: string
  fetch: typeof fetch
  /** Hạn chờ một lượt HTTP (ms) — mặc định `TRAN_CHO_MS`; test tiêm số nhỏ. */
  tranChoMs?: number
}

export const TEN_TOOL = [
  'liet_ke_trang', 'tim_trang', 'doc_trang', 'tao_trang', 'noi_them',
  'thay_noi_dung', 'sua_meta', 'backlinks', 'liet_ke_nhom',
  'doc_bang', 'sua_hang', 'xoa_hang',
] as const

/** Bản tiếng Anh của hướng dẫn ở docs/agent-api.md mục "Getting a key" — in ra stderr khi thiếu key. */
export const HUONG_DAN_LAY_KEY = [
  'There is no key for NotionRay MCP yet.',
  'Fast way: run `notionray-mcp login --url <your NotionRay server URL>` — it opens the browser, click "Allow"; the key is saved to ~/.notionray/agent-key. The MCP also needs NOTION_AGENT_URL (the same URL).',
  'Manual way: sign in to your NotionRay server → sidebar "Sync" → "Manage keys"',
  '→ enter a name, then "Create new key" (the key is shown only once, copy it right away).',
  'Or: sidebar "Sync" → "Copy this device\'s key".',
  'Only accounts with the admin role can call /api/agent/* — regular accounts get 403 forbidden on every tool.',
  'Put it in the MCP config (env NOTION_AGENT_KEY), do NOT commit it to the repo.',
].join('\n')

// Hai câu hint KHÁC HẲN nhau chứ không dùng chung một câu "thử lại sau vài
// giây": thân lỗi mang `lyDo` (`app.ts`/`agentApi.ts`) — vắng
// (còn đang nạp bundle 15 MB, vài giây là xong) so với có mặt (lượt nạp ĐÃ
// XONG và hỏng — chờ thêm vô ích, phải build lại bundle). Một câu chung "thử
// lại sau vài giây" sẽ sai với ca sau.
const LOI_503_BUNDLE_DANG_NAP = 'bundle is not ready — tell the user (the server is reloading the converter; try again in a few seconds)'
const loi503BundleLech = (lyDo: string): string =>
  `bundle is mismatched or broken, RETRYING WILL NOT HELP — tell the server operator to rebuild the agent bundle (npm run build:agent) and restart the server (reason the server recorded: ${lyDo})`

/** Gắn vào thân lỗi 401. `HUONG_DAN_LAY_KEY` chỉ in khi THIẾU key; key sai
 *  hoặc đã bị thu hồi thì mọi tool trả `{status:401,error:"unauthorized"}` trần
 *  — bất đối xứng với 403 (`CHUNG_403_ADMIN`). Cùng một chỗ chữa. */
export const HUONG_DAN_401 = 'NOTION_AGENT_KEY is wrong or has been revoked — every tool will fail the same way, do not try other tools. Fastest fix: run `notionray-mcp login --url <your NotionRay server URL>` again (it overwrites the key in ~/.notionray/agent-key). Manual fix: ask the user to create a new key under Sync → Manage keys in the sidebar (signed in as an admin account, since /api/agent/* is admin-only), then set the NOTION_AGENT_KEY env again and restart the MCP.'

/** Hạn chờ một lượt gọi HTTP. Thấp hơn hạn mặc định của client MCP (60s) để
 *  lượt treo kịp trả lỗi ĐÚNG HÌNH DẠNG trước khi client tự huỷ. */
export const TRAN_CHO_MS = 50_000

/** Nối vào MỌI mô tả tool. `chiAdmin` (app.ts) chắn toàn bộ `/api/agent/*`, nên
 *  một key hợp lệ của tài khoản THƯỜNG vẫn qua được bearer và MCP khởi động
 *  sạch, rồi mọi tool trả 403 `forbidden`. Không nói ra ở đây thì agent đọc câu
 *  "403 = trang của người → dùng noi_them" của `thay_noi_dung` sẽ nhảy sang
 *  `noi_them`, lại 403, và báo người dùng một chẩn đoán sai ("trang bị khoá")
 *  thay vì sự thật. `HUONG_DAN_LAY_KEY` có nói, nhưng chỉ in khi THIẾU key. */
export const CHUNG_403_ADMIN = ' | 403 error:"forbidden" (khác các mã 403 nghiệp vụ bên dưới) = KEY KHÔNG PHẢI ADMIN: mọi tool sẽ hỏng y hệt — dừng lại, báo người dùng dùng key của tài khoản admin, đừng thử tool khác.'
const moTa = (s: string): string => s + CHUNG_403_ADMIN

type KetQua = CallToolResult

// Hai hàm chứ KHÔNG một hàm với cờ `isError` mặc định `false`: `CallToolResult`
// của SDK chỉ có MỘT hình dạng (`isError` là boolean tuỳ chọn, không phải union
// Ok|Err), nên `vanBan({ error: … })` thiếu cờ vẫn biên dịch sạch và agent đọc
// một thân LỖI dưới cờ THÀNH CÔNG. Buộc mỗi điểm trả về phải chọn tên hàm thì
// không còn chỗ cho việc quên.
const thanhCong = (gia: unknown): KetQua => ({ content: [{ type: 'text', text: JSON.stringify(gia) }] })
const loi = (gia: unknown): KetQua => ({ content: [{ type: 'text', text: JSON.stringify(gia) }], isError: true })

/** Bỏ khoá undefined để body chỉ chứa trường agent thật sự truyền (null giữ lại: là lệnh GỠ). */
const bo = (o: Record<string, unknown>): Record<string, unknown> =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined))

async function goi(t: TuyChonMcp, method: 'GET' | 'POST' | 'PUT' | 'PATCH', path: string, body?: unknown): Promise<KetQua> {
  const init: RequestInit = {
    method,
    headers: {
      authorization: `Bearer ${t.key}`,
      ...(body !== undefined ? { 'content-type': 'application/json; charset=utf-8' } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    // Không có signal thì `fetch` của Node chỉ bỏ cuộc ở 300s, mà client MCP
    // đã tự huỷ yêu cầu từ trước đó rất lâu — agent nhận lỗi protocol trần
    // thay vì `khong_goi_duoc`, tức hợp đồng "text lỗi luôn là JSON" vỡ đúng
    // ở ca cần nó nhất (backend treo, không chết hẳn). Đặt NGƯỠNG THẤP HƠN
    // hạn của client để lỗi kịp mang hình dạng đúng; AbortError rơi vào khối
    // catch sẵn có. `tim_trang(noiDung)` là nhánh chậm nhất và vẫn thừa chỗ.
    signal: AbortSignal.timeout(t.tranChoMs ?? TRAN_CHO_MS),
  }
  // fetch NÉM (DNS hỏng, VPS tắt, cert sai) thì SDK vẫn bắt được nhưng chỉ còn
  // text "fetch failed" — mất `cause` và phá hợp đồng "text lỗi là JSON". Bọc
  // lại để agent đọc được lý do thật và biết đang gọi tới đâu.
  let res: Response
  try {
    res = await t.fetch(`${t.baseUrl}${path}`, init)
  } catch (e) {
    return loiKetNoi(e, t.baseUrl)
  }
  // Đọc thân bọc RIÊNG: kết nối mở được rồi vẫn đứt giữa lúc tải body (proxy
  // cắt, VPS chết giữa response) — undici ném ở `res.text()` chứ không ở
  // `fetch()`, và lỗi đó thoát ra ngoài thì rơi vào đúng cái bẫy trên. Bọc
  // riêng chứ không gộp cả `ketQua` vào try: lỗi lập trình trong khâu dựng
  // kết quả phải nổ ra, không được hoá trang thành lỗi mạng.
  let text: string
  try {
    text = await res.text()
  } catch (e) {
    return loiKetNoi(e, t.baseUrl)
  }
  return ketQua(res.status, res.ok, text)
}

const loiKetNoi = (e: unknown, baseUrl: string): KetQua => {
  const g = e instanceof Error ? e : new Error(String(e))
  return loi({ error: 'khong_goi_duoc', message: g.message, cause: String(g.cause ?? ''), baseUrl })
}

/** 2xx → JSON nguyên văn; khác → isError với { status, ...thân } nguyên văn.
 *  Thân không phải JSON (413 text/plain của tầng ngoài) → error 'khong_phai_json' kèm text.
 *  Thuần (nhận sẵn `text` đã đọc) để việc đọc body có thể bọc lỗi riêng ở `goi`. */
function ketQua(status: number, ok: boolean, text: string): KetQua {
  let than: unknown
  try { than = text === '' ? {} : JSON.parse(text) }
  catch { return loi({ status, error: 'khong_phai_json', text: text.slice(0, 500) }) }
  if (ok) return thanhCong(than)
  const goc = typeof than === 'object' && than !== null ? than as Record<string, unknown> : { body: than }
  // `status` đứng SAU spread: thân có field `status` riêng (proxy/WAF chen
  // vào) không được che mã HTTP thật.
  const thanLoi: Record<string, unknown> = { ...goc, status }
  if (status === 503 && goc.error === 'agent_unavailable') {
    // `lyDo` (string) = lượt nạp bundle ĐÃ XONG và hỏng; vắng/null = còn đang
    // nạp — xem docblock `loi503BundleLech`/`AgentDeps.layLyDoBundle`.
    const lyDo = typeof goc.lyDo === 'string' ? goc.lyDo : null
    thanLoi.huongDan = lyDo === null ? LOI_503_BUNDLE_DANG_NAP : loi503BundleLech(lyDo)
  }
  if (status === 401) thanLoi.huongDan = HUONG_DAN_401
  return loi(thanLoi)
}

/** Mirror trần của `agentApi.ts` (`TRAN_NHAN_MANG`/`TRAN_NHAN_MUC`/`TRAN_CATEGORY`/`TRAN_O_BANG`/`TRAN_TITLE`).
 *  Chép tay CÓ CHỦ ĐÍCH: file này không được import `../agentApi.js` (guard
 *  "tiến trình PC mỏng" ở index.test.ts — module đó kéo yjs/publicTree vào),
 *  `server.test.ts` đối chiếu từng con số để hai bên không trôi. Schema lỏng
 *  hơn server thì agent nhận `400 invalid_body` không nói field nào sai. */
export const TRAN_MCP = { nhanMang: 20, nhanMuc: 40, category: 64, oBang: 2000, tieuDeBang: 200 } as const

/** Mirror `khoaNhan` (agentApi.ts): trim + gộp khoảng trắng + hạ hoa/thường —
 *  server từ chối mảng có hai mục trùng theo khoá này. */
const khoaNhan = (s: string): string => s.trim().replace(/\s+/g, ' ').toLowerCase()
/** Có ít nhất một ký tự không phải khoảng trắng — server coi chuỗi toàn
 *  khoảng trắng là body hỏng (400) chứ không phải "xoá sạch"/"không lọc".
 *  KHÔNG `.trim()` giá trị ĐÃ QUA gate này (vd `markdown`): khoảng trắng
 *  đầu/cuối có thể là nội dung thật. `nhan` (dưới đây) thì server TỰ trim mỗi
 *  mục (`chuanHoaMotNhan`) nên gate này chỉ chặn ca "còn lại rỗng sau trim". */
const coChu = (s: string): boolean => /\S/.test(s)
// Mỗi mục PHẢI có `coChu` cùng lý do với `q`/`markdown` bên dưới:
// server tự trim (`chuanHoaMotNhan`) rồi mới kiểm rỗng, nên một mục toàn
// khoảng trắng qua lọt `.min(1)` ở đây nhưng bị server từ chối bằng 400
// invalid_body KHÔNG nói field nào sai (cùng lớp lỗi với schema tool lỏng hơn server).
const nhan = z.array(z.string().min(1).max(TRAN_MCP.nhanMuc).refine(coChu, { message: 'nhan has an item that is only whitespace' })).max(TRAN_MCP.nhanMang)
  .refine((ds) => new Set(ds.map(khoaNhan)).size === ds.length, { message: 'nhan has duplicate items (case-insensitive)' })
const id = z.string().min(1).describe('id trang (UUID)')
const markdown = z.string().min(1).refine(coChu, { message: 'markdown is only whitespace' })
  .describe('Markdown; xuống dòng thật, KHÔNG \\n thoát. Link giữa trang: [Tên](?page=<id>)')

/** A table cell or key: plain text, one line. The server also rejects a leading `=`
 *  (after leading whitespace) with 400 `o_cong_thuc`; that rule is left to the server, not copied here. */
const oBang = z.string().max(TRAN_MCP.oBang).refine((s) => !/[\r\n]/.test(s), { message: 'table cell/key must not contain a line break' })
const tieuDe = z.string().min(1).max(TRAN_MCP.tieuDeBang).refine(coChu, { message: 'tieuDe is only whitespace' })
  .describe('Chữ thuần của heading ngay trên bảng (bỏ dấu markdown như ** hay [..](..)), so sau trim + NFC, phân biệt hoa/thường')
const khoaHang = oBang.refine(coChu, { message: 'khoa is empty or only whitespace' })
  .describe('Chữ ở cột ĐẦU của hàng (khoá hàng), so sau trim + NFC, phân biệt hoa/thường')
const ifMatch = z.string().min(1).optional().describe('rev của hàng lấy từ doc_bang; lệch thì server trả 412 rev_lech')

export function taoMcpServer(t: TuyChonMcp): McpServer {
  const server = new McpServer({ name: 'notionray', version: '0.2.0' })
  const duong = (p: string) => `/api/agent${p}`
  const q = (o: Record<string, string | undefined>) => {
    const sp = new URLSearchParams()
    for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== '') sp.set(k, v)
    const s = sp.toString()
    return s === '' ? '' : `?${s}`
  }

  server.registerTool('liet_ke_trang', {
    description: moTa('Danh sách trang sống của workspace (id, title, parentId, nhan, tomTat, lienKet…). Tuỳ chọn lọc theo một nhãn (không phân biệt hoa/thường, có phân biệt dấu) — lọc trên danh sách PHẲNG: trang cha không mang nhãn thì VẮNG MẶT dù parentId của con vẫn trỏ tới nó, đừng kết luận "mồ côi"; cần cây đầy đủ thì gọi không lọc rồi tự lọc. Trang mang nhãn "luu-tru" vẫn được trả — BẠN phải bỏ qua chúng. Dùng để tìm trang theo tiêu đề/tomTat trước khi đọc.'),
    // `.min(1)` + `.refine(coChu)`: `nhan: ''` HAY `nhan: '   '`
    // đều bị `q()` bỏ qua (so với `''` sau khi server `khoaNhan` trim) nên
    // server trả TOÀN BỘ trang — agent xin lọc mà nhận cả kho vào context,
    // không hề biết là đã trượt. Chặn CẢ HAI dạng ngay ở schema.
    inputSchema: { nhan: z.string().min(1).refine(coChu, { message: 'nhan is only whitespace' }).optional().describe('lọc theo nhãn, ví dụ "wiki" hoặc "nguon"') },
  }, async ({ nhan }) => goi(t, 'GET', duong(`/pages${q({ nhan })}`)))

  server.registerTool('doc_trang', {
    description: moTa('Đọc một trang: { meta, markdown, matMat }. matMat KHÁC rỗng nghĩa là trang có thứ markdown không giữ được (công thức bảng, docHero, form…): thay_noi_dung sẽ bị 409 — đừng ghi đè, hãy noi_them. Trang lạ/của người khác → 404.'),
    inputSchema: { id },
  }, async ({ id: i }) => goi(t, 'GET', duong(`/pages/${encodeURIComponent(i)}`)))

  server.registerTool('tim_trang', {
    description: moTa('Tìm trang. Mặc định chỉ theo TIÊU ĐỀ, có phân biệt dấu. noiDung=true: tìm cả nội dung, bỏ dấu hai phía, mỗi trang thêm trich (≤ 3 đoạn) để quyết có đọc không — dùng cái này khi ingest ("tìm trang liên quan"). q ≤ 200 ký tự; nhiều từ khoá thì gọi nhiều lần. Kết quả có thể gồm trang "luu-tru" — bỏ qua.'),
    inputSchema: { q: z.string().min(1).refine(coChu, { message: 'q is only whitespace' }), noiDung: z.boolean().optional() },
  }, async ({ q: tu, noiDung }) => goi(t, 'GET', duong(`/search${q({ q: tu, noiDung: noiDung === true ? '1' : undefined })}`)))

  server.registerTool('tao_trang', {
    description: moTa('Tạo trang mới → { id }. Trang agent tạo PHẢI có nhan hệ thống ("wiki" = agent sở hữu, ghi đè được; "nguon" = tóm tắt nguồn thô, sau đó CHỈ noi_them) và tomTat (một câu ≤ 200 ký tự). Liên kết tới trang khác viết [Tên](?page=<id>). parentId phải là trang sống (không thì 404); categoryId lấy từ liet_ke_nhom. markdown > 1 MiB → 413 payload_too_large: tạo trang với phần đầu rồi noi_them phần còn lại.'),
    inputSchema: {
      title: z.string().min(1).max(200), markdown: markdown.optional(), parentId: z.string().optional(),
      nhan: nhan.optional(),
      // `.min(1)` ở ĐÂY mà `sua_meta` thì KHÔNG, và đó là chủ ý: `sua_meta` dạy
      // quy ước `tomTat: ""` = GỠ (server PATCH đúng vậy), nhưng POST không có
      // ngữ nghĩa "gỡ" — `agentApi.ts` trả 400 invalid_body KHÔNG nói field nào
      // sai. Agent áp quy ước đã học sang đây (hoặc render template ra chuỗi
      // rỗng vì biến undefined) sẽ lặp đúng lỗi đó mà không có manh mối. Cùng
      // lập luận với `icon` ở `sua_meta`, chỉ là chiều ngược lại.
      tomTat: z.string().min(1).max(200).optional(),
      categoryId: z.string().min(1).max(TRAN_MCP.category).optional(), icon: z.string().min(1).max(16).optional(),
    },
  }, async (a) => goi(t, 'POST', duong('/pages'), bo(a)))

  server.registerTool('noi_them', {
    description: moTa('Nối markdown vào CUỐI trang — cách an toàn duy nhất để ghi vào trang của người (không nhãn wiki) và trang nguon. Không bao giờ 403 VÌ LÝ DO SỞ HỮU TRANG (khong_phai_trang_wiki/trang_nguon_chi_append) và không bao giờ 409 — nhưng vẫn 403 forbidden nếu key không phải admin, và vẫn 413 payload_too_large nếu markdown > 1 MiB → chia nhỏ, gọi nhiều lượt. Ưu tiên tool này trước thay_noi_dung.'),
    inputSchema: { id, markdown },
  }, async ({ id: i, markdown: md }) => goi(t, 'POST', duong(`/pages/${encodeURIComponent(i)}/append`), { markdown: md }))

  server.registerTool('thay_noi_dung', {
    description: moTa('THAY TOÀN BỘ nội dung trang. Chỉ cho trang có nhãn "wiki" và KHÔNG có "nguon". 403 khong_phai_trang_wiki = trang của người → dùng noi_them hoặc hỏi người dùng; đừng tự bật chapNhanGhiDe. ĐỌC KỸ `error` trước khi đổi tool: 403 forbidden là chuyện key, noi_them cũng sẽ hỏng y hệt. 403 trang_nguon_chi_append = trang nguồn: KHÔNG cờ nào của CHÍNH tool này mở được. Gỡ nhãn "nguon" bằng sua_meta rồi ghi đè là đường CÓ THẬT nhưng nó xoá bảo vệ append-only của trang nguồn — chỉ làm khi NGƯỜI DÙNG chỉ đích danh trang, và server ghi nhật ký lượt đó. 409 lossy_overwrite kèm matMat = trang có thứ markdown không giữ được → đừng ghi đè trừ khi người dùng đồng ý (chapNhanMatMat). Vòng doc_trang → sửa → thay_noi_dung chỉ an toàn khi matMat rỗng. markdown > 1 MiB → 413 payload_too_large.'),
    inputSchema: { id, markdown, chapNhanMatMat: z.boolean().optional(), chapNhanGhiDe: z.boolean().optional() },
  }, async ({ id: i, ...a }) => goi(t, 'PUT', duong(`/pages/${encodeURIComponent(i)}/content`), bo(a)))

  server.registerTool('sua_meta', {
    description: moTa('Sửa meta: title, icon (null = gỡ), tomTat (null hoặc "" = gỡ), nhan. nhan thay toàn phần: muốn thêm một nhãn thì doc_trang ngay trước rồi gửi lại cả mảng; nhan: null gỡ HẾT nhãn kể cả "wiki" (trang tự mất quyền ghi đè) — gần như không bao giờ là điều bạn muốn. Trang bạn tạo/sửa phải có tomTat (một câu ≤ 200 ký tự) — thiếu thì bổ sung ở đây. Gate: thêm "wiki"/"nguon" vào trang chưa có "wiki" hoặc gỡ "nguon" → 403; chỉ bật chapNhanGhiDe khi NGƯỜI DÙNG chỉ đích danh trang. Gỡ "nguon" xoá bảo vệ append-only của trang nguồn và mở đường ghi đè nó — cân nhắc như một quyết định của người dùng, không phải bước kỹ thuật. Trường blog (trangThaiBai, seo, dichPhatHanh, ghiChuPhatHanh, henDang, ngonNguGoc) không GHI được qua tool này — đó là việc của người và dispatcher — nhưng vẫn ĐỌC được trong meta của doc_trang/liet_ke_trang/tim_trang, đừng kết luận là chúng không tồn tại.'),
    inputSchema: {
      // `icon` có `.min(1)` còn `tomTat` thì KHÔNG, và đó là chủ ý: server coi
      // `tomTat: ''` là lệnh GỠ (mô tả tool dạy vậy), nhưng `icon: ''` lại rơi
      // vào `chuoiHopLe` và nhận 400 invalid_body không nói field nào sai.
      // Agent học quy ước `""` = gỡ từ `tomTat` rồi áp sang `icon` là suy luận
      // hợp lý — chặn ngay ở schema để nó biết đích danh chỗ sai, và dùng
      // `icon: null` như mô tả đã ghi.
      id, title: z.string().min(1).max(200).optional(), icon: z.string().min(1).max(16).nullable().optional(),
      tomTat: z.string().max(200).nullable().optional(), nhan: nhan.nullable().optional(),
      chapNhanGhiDe: z.boolean().optional(),
    },
  }, async ({ id: i, ...a }) => {
    const body = bo(a)
    const coTruong = ['title', 'icon', 'tomTat', 'nhan'].some((k) => k in body)
    // Không bịa `status` HTTP: request này chưa từng gửi, đọc log phải phân biệt được.
    if (!coTruong) return loi({ error: 'invalid_body', huongDan: 'sua_meta needs at least one of title/icon/tomTat/nhan' })
    return goi(t, 'PATCH', duong(`/pages/${encodeURIComponent(i)}`), body)
  })

  server.registerTool('backlinks', {
    description: moTa('Trang sống nào có liên kết tới trang này (đảo của meta.lienKet). Dùng cho lint "mồ côi". Trang lạ → 404.'),
    inputSchema: { id },
  }, async ({ id: i }) => goi(t, 'GET', duong(`/pages/${encodeURIComponent(i)}/backlinks`)))

  server.registerTool('liet_ke_nhom', {
    description: moTa('Danh sách nhóm { id, name, order } để ánh xạ tên nhóm → categoryId khi tao_trang. Tên nhóm không duy nhất: lấy khớp đầu tiên. Không tạo được nhóm qua API.'),
    inputSchema: {},
  }, async () => goi(t, 'GET', duong('/categories')))

  server.registerTool('doc_bang', {
    description: moTa('Đọc bảng nằm ngay dưới một heading: { cot, hang: [{ khoa, o, rev }], khoaTrung }. Chọn bảng theo tieuDe (heading ngay trên bảng). khoa = chữ cột ĐẦU; o gồm CẢ cột khoá — bỏ cột khoá khỏi o trước khi đưa sang sua_hang (gửi kèm → 400 invalid_body); rev = dấu phiên bản của hàng, đưa vào ifMatch khi sua_hang/xoa_hang. Không cần nhãn wiki (đọc được mọi trang). 409 tieu_de_trung = hai heading trùng chữ; 409 bang_khong_chuan = bảng gộp ô/không đều cột. khoaTrung KHÁC rỗng = có hai hàng cùng khoá: sua_hang/xoa_hang sẽ từ chối khoá đó — báo người dùng tự sửa tay, đừng đoán hàng nào.'),
    inputSchema: { id, tieuDe },
  }, async ({ id: i, tieuDe: td }) => goi(t, 'GET', duong(`/pages/${encodeURIComponent(i)}/bang${q({ tieuDe: td })}`)))

  server.registerTool('sua_hang', {
    description: moTa('Sửa HOẶC thêm một hàng bảng (tìm theo khoa; chưa có thì thêm cuối, taoMoi: true) — chỉ chạm đúng hàng đó, không động tới phần còn lại của trang. o = { "<tên cột>": "<chữ>" } chỉ gồm các cột muốn đổi (cột bỏ qua giữ nguyên; hàng mới thì để trống); tên cột lấy từ doc_bang.cot, không phân biệt hoa/thường nhưng PHẢI đúng dấu; KHÔNG đưa cột khoá vào o (400 invalid_body); cột lạ → 409 cot_la kèm danh sách cột. Giá trị là CHỮ THUẦN một dòng ≤ 2000 ký tự (khoa cũng vậy); ô bắt đầu bằng "=" (kể cả sau khoảng trắng) → 400 o_cong_thuc. Chỉ trang nhãn "wiki" và KHÔNG có "nguon" (403 khong_phai_trang_wiki/trang_nguon_chi_append), không có cờ ghi đè: trang của người thì hỏi người dùng. Bảng có ô công thức → 409 bang_co_cong_thuc, từ chối ghi. QUY TRÌNH: doc_bang → sửa → sua_hang kèm ifMatch = rev của hàng. 412 rev_lech = hàng đã đổi từ lúc bạn đọc: gọi lại doc_bang rồi áp lại sửa đổi trên bản mới; rev: null (và o: null) = hàng đã bị NGƯỜI xoá — đừng tạo lại trừ khi người dùng bảo. 409 khoa_trung = khoá có hai hàng: báo người dùng tự sửa tay.'),
    inputSchema: { id, tieuDe, khoa: khoaHang, o: z.record(z.string().min(1), oBang).refine((r) => Object.keys(r).length > 0, { message: 'o is empty: at least one column is required' }).describe('{ tên cột: chữ } — ít nhất một cột, chỉ các cột cần đổi, không gồm cột khoá'), ifMatch },
  }, async ({ id: i, ...a }) => goi(t, 'PATCH', duong(`/pages/${encodeURIComponent(i)}/bang`), bo(a)))

  server.registerTool('xoa_hang', {
    description: moTa('Xoá MỘT hàng bảng theo khoa (PATCH xoa: true) → { khoa, daXoa }. Cùng luật với sua_hang: chỉ trang nhãn "wiki" không có "nguon"; bảng có công thức bị từ chối (409 bang_co_cong_thuc); khoaTrung của doc_bang chặn khoá đó. Luôn doc_bang trước rồi gửi ifMatch = rev của hàng: 412 rev_lech = hàng đã đổi, đọc lại và hỏi lại ý định; rev: null = hàng đã biến mất sẵn. Không hoàn tác được ngoài lịch sử phiên bản — chỉ xoá khi người dùng yêu cầu rõ.'),
    inputSchema: { id, tieuDe, khoa: khoaHang, ifMatch },
  }, async ({ id: i, ...a }) => goi(t, 'PATCH', duong(`/pages/${encodeURIComponent(i)}/bang`), bo({ ...a, xoa: true })))

  return server
}
