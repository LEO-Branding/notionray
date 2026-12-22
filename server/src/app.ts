import { randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { cors } from 'hono/cors'
import type { Context, MiddlewareHandler } from 'hono'
import type { ServerConfig } from './config.js'
import type { Db, KeyRow, PublicLinkRow } from './db.js'
import type { Telegram } from './telegram.js'
import type { TaskWebhookSender } from './taskWebhook.js'
import { registerAgentRoutes, type AgentDeps } from './agentApi.js'
import { registerDubbingOembedRoutes, taoOembed } from './dubbingOembed.js'
import { registerTaskRoutes } from './agentTasks.js'
import { registerGiongLocalRoutes } from './giongLocalRoutes.js'
import { registerAiRoutes } from './aiApi.js'
import { registerChiaSeRoutes, taoKeyAuthTuyChon } from './chiaSeDichDanh.js'
import { registerDubbingDemoRoutes } from './dubbingDemo.js'
import { laRouteMoChoUser, taoChiAdmin } from './chiAdmin.js'
import type { Env } from './env.js'
import { registerFileRoutes } from './files.js'
import { registerFormPhanHoiRoutes } from './formPhanHoi.js'
import { headerCongKhai } from './headerCongKhai.js'
import { createKeyDb, sha256Hex, verifyKeyDb } from './keyAuth.js'
import { readLegacyStateRaw } from './legacyState.js'
import { parseDocumentName } from './collab.js'
import { chonNgonNguHttp } from './ngonNguHttp.js'
import { TIEU_DE, htmlLoiToiGian, renderShell } from './publicShell.js'
import { registerPublicLinkRoutes } from './publicLinks.js'
import { quyetDinhDocTrang, tapBiCat } from './publicTree.js'
import { docCay } from './publicTreeCache.js'
import { LoiXacMinh, type DanhTinhNgoai, type XacMinhDangNhap } from './plugins/kieu.js'
import { TUOI_THIET_BI_MS, USER_CODE_RE, chuanHoaHostname, nhanKeyThietBi, taoUserCode } from './thietBi.js'
import { demTrangSong } from './tran.js'
import { taoRateLimit } from './rateLimit.js'

// Trần số key phụ mỗi user: không có trần thì một
// bearer key hợp lệ (hoặc một lượt SSO exchange lặp lại) tự cấp vô hạn key
// phụ, mỗi key một dòng `api_keys` — vô trần là số dòng phình không giới
// hạn theo thời gian, không cần khai thác gì thêm ngoài chính quyền đang có.
const TRAN_KEY_MOI_USER = 20

/**
 * Nhãn key cấp TỰ ĐỘNG qua `POST /api/sso/exchange` (xem biến `label` ở route
 * đó: `` `Máy ${luc.toISOString().slice(0, 10)}` ``). Chỉ những key mang ĐÚNG
 * nhãn này mới là ứng viên bị xoay khi user đủ trần; key cấp TAY (vd `workflow dispatcher`)
 * không bao giờ bị đụng dù nó cũ hơn — key cấp tay thường đứng yên rất lâu
 * (không tự đăng nhập lại) nên luôn là "cũ nhất" nếu tính chung, xoay nhầm nó
 * là bay lặng lẽ, đứt cả tuyến phụ thuộc (flow blog ba repo). `POST /api/keys`
 * guards this promise at the door: a hand label matching either auto shape is
 * rejected with 400 `nhan-tu-dong` before it can be stored, so "hand-made"
 * and "matches `NHAN_KEY_TU_DONG_RE`" stay mutually exclusive.
 *
 * Device-login keys (`MCP <hostname> <date>`, `POST /api/device/approve`) are
 * deliberately NOT in this set (a deliberate choice): an MCP key is
 * minted once per machine and then left alone, so it would almost always be
 * the oldest auto key and an unrelated browser login would revoke it — `Máy`
 * keys are self-replenishing (next login mints a new one), MCP keys are not.
 */
const NHAN_KEY_SSO_TU_DONG_RE = /^Máy \d{4}-\d{2}-\d{2}$/
/**
 * Rotation candidates for `POST /api/device/approve` only: both auto shapes.
 * A user approving a new machine at the cap is acting on their MCP keys, so
 * the oldest of {`Máy …`, `MCP …`} goes; hand-made keys are still never touched.
 */
const NHAN_KEY_TU_DONG_RE = /^(Máy \d{4}-\d{2}-\d{2}|MCP [A-Za-z0-9.-]{1,40} \d{4}-\d{2}-\d{2})$/

export interface AppDeps {
  db: Db
  config: ServerConfig
  /** Xác minh đăng nhập do plugin cấp; `null` = không plugin nào bật, route `/api/sso/exchange` không tồn tại. */
  xacMinhDangNhap: XacMinhDangNhap | null
  now?: () => number
  /**
   * Đọc vỏ HTML của trang công khai. Tiêm được để test không cần đĩa — cùng
   * mẫu với `now` ở trên. Mặc định đọc `config.publicShellPath` MỖI request:
   * hash asset đổi sau mỗi deploy, và vỏ chỉ ~900 byte nên cache không đáng
   * đổi lấy một lớp bug về độ tươi (script triển khai giải nén tarball nên
   * mtime đến từ máy build, không đảm bảo đổi giữa hai lần build cùng commit).
   */
  readShell?: () => Promise<string>
  /** Deps cho route /api/agent/* — thiếu (bundle chuyển đổi không nạp được)
   *  thì nhóm route này không đăng ký, phần còn lại của app sống bình thường. */
  agent?: AgentDeps
  /** Adapter Telegram (F4). `null` = kênh tắt: route `thu` trả 503, `botSanSang=false`. Bắt buộc khai: một cách "vắng", không phải hai. */
  telegram: Telegram | null
  /** Push of new `viet_bai` tasks to a workflow worker. Absent/null = TASK_WEBHOOK_* unset, nothing is pushed. */
  taskWebhook?: Pick<TaskWebhookSender, 'guiNen'> | null
  /** fetch for the YouTube oEmbed proxy; injectable so tests never reach the network. */
  oembedFetch?: typeof fetch
}

export function buildApp(deps: AppDeps): Hono<Env> {
  const { db, config } = deps
  const now = deps.now ?? (() => Date.now())
  const readShell = deps.readShell ?? (() => readFile(config.publicShellPath, 'utf8'))
  const app = new Hono<Env>()

  // Before bodyLimit and the rate limits so a preflight answers 204 without touching
  // a quota. No `credentials`: auth is a Bearer token. Nothing is registered when the
  // list is empty, so the server opens nothing by default.
  if (config.corsOrigins.length > 0) {
    app.use('/api/*', cors({ origin: config.corsOrigins, allowHeaders: ['Authorization', 'Content-Type'], maxAge: 600 }))
  }

  // Trần body cho MỌI đường /api/*: POST /api/keys và các route khác cũng gọi
  // c.req.json() nên cũng nạp cả body vào RAM — không có trần thì một request
  // duy nhất đủ làm cạn bộ nhớ VPS.
  app.use('/api/*', bodyLimit({ maxSize: 10 * 1024 * 1024 }))

  // Trần request cho các đường VÔ DANH. Phải đăng ký TRƯỚC route nó bảo vệ: Hono
  // chạy handler theo thứ tự đăng ký, middleware khai sau `app.get('/p/:slug')`
  // sẽ không bao giờ chạy trước handler đó.
  //
  // MỘT instance dùng cho cả hai matcher là cố ý: một lượt xem trang công khai
  // tốn ~2 request qua Node (vỏ HTML + /api/public/doc/:slug), nên chúng phải
  // đếm chung một xô.
  //
  // 300 request/phút ≈ 150 lượt xem/phút mỗi IP. Trần cũ 60 quá chật với CGNAT
  // (di động VN) và NAT văn phòng: nhiều người xem chung một địa chỉ ra ngoài
  // thì một link dán vào nhóm đông người đủ chạm trần thật. 300 vẫn chặn được
  // quét tự động — thứ mà trần này sinh ra để chặn.
  //
  // KHÔNG áp cho /api/* đã xác thực (client của chính người dùng dồn dập lúc đồng
  // bộ sẽ tự khoá mình ra ngoài) và KHÔNG áp cho /api/health (uptime monitor gõ 5
  // phút/lần không được tự chuốc 429).
  const rateLimitCongKhai = taoRateLimit({
    soRequest: 300,
    cuaSoMs: 60_000,
    now,
    // Chỉ trang người xem mới cần hình thức; `/api/public/doc/*` và
    // `/api/sso/exchange` là API, client của chúng đọc JSON chứ không render HTML.
    duongTraHtml: (path) => path.startsWith('/p/'),
  })
  app.use('/p/*', rateLimitCongKhai)
  app.use('/api/public/doc/*', rateLimitCongKhai)
  // Both device-login endpoints are anonymous by design (the CLI has no key yet);
  // same public bucket as sso/exchange.
  app.use('/api/device/start', rateLimitCongKhai)
  app.use('/api/device/poll', rateLimitCongKhai)
  // Approve needs a key but no longer the admin role, so any account holder can
  // call it: same bucket, so it cannot be used to guess other people's user codes.
  app.use('/api/device/approve', rateLimitCongKhai)
  // Demo list and detail of /dubbing are read by signed-out visitors (dubbingDemo.ts).
  // Not `/api/dubbing/*`: the admin `/api/dubbing/ghim*` routes are authenticated. One
  // matcher only: Hono's `/demo/*` also matches `/demo` itself, so a second
  // `app.use('/api/dubbing/demo', …)` would count every list request twice.
  if (config.dubbing) app.use('/api/dubbing/demo/*', rateLimitCongKhai)
  // Public voice names (dubbingDemo.ts); a single exact path, so no double count.
  if (config.dubbing) app.use('/api/dubbing/giong', rateLimitCongKhai)
  // Same invariant as the SSO exchange route above: `start` returns the deviceCode that redeems
  // into a live key, `poll` returns the live key itself once san_sang.
  app.use('/api/device/*', async (c, next) => {
    await next()
    c.header('Cache-Control', 'no-store')
  })

  // Sức khoẻ backend — CỐ Ý không auth: sensor release-smoke probe từ CI runner
  // nên không cầm khoá nào. Chỉ trả boolean, không version/cấu hình/tên bảng:
  // đây là endpoint mở ra Internet qua Caddy.
  //
  // Vị trí đăng ký không đổi hành vi (mọi app.use bearer đều khớp path cụ thể:
  // /api/state, /api/snapshots, /api/snapshots/*, /api/files, /api/public,
  // /api/public/link/*, /api/me và bí danh /api/sso/me) — đặt ở đây cho gần nhóm route công khai.
  app.get('/api/health', async (c) => {
    const dbOk = await db.ping()
    // Kiểm CẢ vỏ HTML: route /p/:slug đọc nó mỗi request, nên một đường dẫn
    // sai làm MỌI link chia sẻ hỏng cùng lúc. Bắt ở đây nghĩa là gate deploy
    // thấy trước người nhận link.
    let shellOk = true
    try {
      const shell = await readShell()
      // Đọc được là chưa đủ: /p/:slug còn cần renderShell chạy được, và
      // renderShell đòi mốc </head>. Không kiểm ở đây thì một đường dẫn trỏ
      // nhầm sang file đọc-được-nhưng-không-phải-vỏ (vd version.json) vẫn cho
      // health 200 trong khi mọi link chia sẻ trả lỗi.
      if (!shell.includes('</head>')) {
        throw new Error('vỏ HTML không có </head>')
      }
    } catch (error) {
      console.error(`[health] Vỏ HTML tại ${config.publicShellPath} không dùng được.`, error)
      shellOk = false
    }
    // Bundle chuyển đổi agent nạp được chưa. Không có nó thì /api/agent/* trả
    // 503 nhưng phần còn lại của server vẫn khoẻ — nên chỉ báo cờ, KHÔNG kéo
    // status xuống degraded (uptime monitor không được kêu vì một nhóm route
    // phụ, và một VPS cố ý không deploy bundle vẫn là VPS khoẻ).
    const agentOk = deps.agent !== undefined && deps.agent.layChuyenDoi() !== null
    // `agent: false` một mình không nói được "còn đang nạp" (chờ
    // là xong) khác "đã nạp xong và hỏng" (chờ vô ích, cần build lại bundle).
    // `agent: boolean` GIỮ NGUYÊN (tương thích ngược mọi bên đang đọc field
    // này) — thêm trường mới thay vì đổi nghĩa trường cũ.
    const agentLyDo = deps.agent === undefined ? null : deps.agent.layLyDoBundle()
    const ok = dbOk && shellOk
    return c.json(
      { status: ok ? 'ok' : 'degraded', db: dbOk, shell: shellOk, agent: agentOk, agentLyDo },
      ok ? 200 : 503,
      { 'Cache-Control': 'no-store' },
    )
  })

  /**
   * Vỏ HTML của trang công khai, có tiêu đề + og theo slug.
   *
   * CỐ Ý không auth — đây là điểm vào của người xem vãng lai, và của trình
   * unfurl khi link được dán vào Slack/Zalo/Messenger.
   *
   * KHÔNG đọc nội dung tài liệu: chỉ một hàng `public_links`. Trình unfurl
   * không chạy JS nên nó dừng ở đây, và không chữ nào trong ghi chú rời khỏi
   * server. Ràng buộc này được khoá bằng test (fake Db ném khi fetchDocument
   * bị gọi, VÀ đếm số lần gọi phải bằng 0).
   */
  const trangCongKhai = async (c: Context<Env, '/p/:slug'>) => {
    const slug = c.req.param('slug')
    const lang = chonNgonNguHttp(new URL(c.req.url), c.req.header('Accept-Language'))
    const header = { ...headerCongKhai, Vary: 'Accept-Language' }

    // Khai kiểu tường minh: `let row` trần là implicit any, strict sẽ chặn.
    let row: PublicLinkRow | null
    try {
      row = await db.readPublicLinkBySlug(slug)
    } catch (error) {
      // PHÂN BIỆT với ca 404 bên dưới: "không có link này" và "không đọc nổi
      // DB" là hai chuyện khác nhau. Gộp chúng lại là lỗi "nuốt lỗi DB thành
      // không có dữ liệu".
      console.error(`[public] Không đọc được link công khai "${slug}" từ DB.`, error)
      return c.html(htmlLoiToiGian(lang), 503, header)
    }

    let shell: string
    try {
      shell = await readShell()
    } catch (error) {
      console.error(`[public] Không đọc được vỏ HTML tại ${config.publicShellPath}.`, error)
      return c.html(htmlLoiToiGian(lang), 503, header)
    }

    // renderShell ném khi vỏ thiếu mốc </head> — bọc chung một try cho cả hai
    // nhánh (404/200) để rơi vào cùng nếp 503 HTML_LOI_TOI_GIAN như hai nhánh
    // 503 phía trên, thay vì rớt xuống handler mặc định của Hono thành 500 trần.
    let html: string
    let status: 200 | 404
    try {
      if (row === null) {
        // 404 chứ không 200: link chết không nên có preview như link sống. SPA
        // vẫn chạy và tự hiện màn "Không tìm thấy trang" vì lời gọi API của nó
        // cũng 404. Không phân biệt "chưa từng có" với "đã thu hồi" — cùng nếp
        // với GET /api/public/doc/:slug.
        html = renderShell(shell, { title: TIEU_DE[lang].khongTimThay, icon: null, ogUrl: null }, lang)
        status = 404
      } else if (row.phamVi === 'dich_danh') {
        // F2: vỏ KHÔNG auth (trình duyệt điều hướng không gửi Bearer) nên không
        // được lộ title/icon/OG của trang riêng — bundle tự gọi JSON rồi hiện màn đăng nhập.
        html = renderShell(shell, { title: TIEU_DE[lang].chiaSeRieng, icon: null, ogUrl: null }, lang)
        status = 200
      } else {
        html = renderShell(shell, {
          title: row.title,
          icon: row.icon,
          // baseUrl từ config, KHÔNG dựng lại từ c.req.url — sau reverse_proxy nó
          // mang origin nội bộ chứ không phải domain công khai.
          ogUrl: `${config.baseUrl}/p/${encodeURIComponent(slug)}`,
        }, lang)
        status = 200
      }
    } catch (error) {
      // KHÁC nhánh "không đọc được vỏ" phía trên: đây là vỏ đọc được nhưng
      // không dùng được (vd thiếu </head>) — cùng health đang kiểm.
      console.error(`[public] Vỏ HTML tại ${config.publicShellPath} không dùng được.`, error)
      return c.html(htmlLoiToiGian(lang), 503, header)
    }
    return c.html(html, status, header)
  }

  app.get('/p/:slug', trangCongKhai)
  // Đăng ký THÊM đường có dấu / ở cuối. Hono chạy strict routing (mặc định) nên
  // '/p/abc/' KHÔNG khớp '/p/:slug': nó rơi xuống handler 404 mặc định và trả
  // đúng chuỗi '404 Not Found' dạng text — không vỏ, không og, SPA không bao
  // giờ chạy. Trước khi /p/* đi qua Node, Caddy khớp `path /p/*` theo TIỀN TỐ
  // nên dạng này vẫn mở được bình thường, và docSlugFromPath
  // (src/public/publicSlug.ts) CỐ Ý chấp nhận nó — có test khoá.
  //
  // KHÔNG dùng `new Hono({ strict: false })`: đã đo, nó làm '/api/state/' cũng
  // khớp '/api/state', tức đổi hành vi định tuyến của TOÀN BỘ API chứ không
  // riêng /p/*.
  app.get('/p/:slug/', trangCongKhai)

  /**
   * Vỏ HTML cho trang CON của một link công khai.
   *
   * Phải đăng ký riêng: Hono strict routing, `:slug` chỉ khớp MỘT segment nên
   * '/p/so-tay/con' rơi xuống 404 mặc định — text trần, không vỏ, không og,
   * SPA không bao giờ chạy (cùng cơ chế hỏng đã mô tả ở '/p/:slug/').
   *
   * Title/icon của trang con lấy từ workspace doc chứ không từ `public_links`:
   * trang con không có hàng nào trong bảng đó. Trang NGOÀI cây trả vỏ 404
   * không og — không được để tiêu đề của nó lọt vào HTML.
   *
   * Trang GỐC (pageId === rootPageId) luôn đọc được, lấy title/icon từ hàng
   * `public_links` — CÙNG nếp với `traTrang` ở publicLinks.ts (route JSON chị
   * em của route này): chủ trang vừa bật chia sẻ mà workspace doc chưa kịp
   * đồng bộ lên server không được thấy 404 trên chính link của mình, và hai
   * URL của cùng một trang gốc (`/p/<slug>` và `/p/<slug>/<rootPageId>`)
   * không được nói hai tiêu đề khác nhau.
   */
  const trangConCongKhai = async (c: Context<Env, '/p/:slug/:pageId'>) => {
    const slug = c.req.param('slug')
    const pageId = c.req.param('pageId')
    const lang = chonNgonNguHttp(new URL(c.req.url), c.req.header('Accept-Language'))
    const header = { ...headerCongKhai, Vary: 'Accept-Language' }

    let title: string | null = null
    let icon: string | null = null
    // F2: link dich_danh không được kèm og — vỏ này CHẠY KHÔNG AUTH (trình
    // duyệt điều hướng không gửi Bearer), nên og:url/og:title xác nhận sự tồn
    // tại + tiêu đề thật của một trang riêng cho bất kỳ ai dán URL vào chỗ có
    // trình unfurl, đúng thứ TIEU_DE.*.chiaSeRieng (title chung) cố tránh.
    let laDichDanh = false
    try {
      const row = await db.readPublicLinkBySlug(slug)
      if (row !== null && row.phamVi === 'dich_danh') {
        // Cùng lý do trangCongKhai: không đọc cây, không title thật.
        title = TIEU_DE[lang].chiaSeRieng
        icon = null
        laDichDanh = true
      } else if (row !== null && row.cheDo !== 'form') {
        const parsed = parseDocumentName(row.docName)
        if (parsed !== null) {
          const rootPageId = parsed.doc.replace(/^page:/, '')
          // Thiếu workspace doc KHÔNG chặn trang gốc — cây rỗng vẫn đủ để nhánh
          // 'goc' bên dưới chạy đúng.
          //
          // Cây vẫn được đọc kể cả khi pageId === rootPageId, dù nhánh 'goc'
          // không cần tới nó: `quyetDinhDocTrang` phải thấy được gốc có bị xoá
          // mềm hay không, nếu không thì vỏ HTML trả 200 kèm `og:title` thật
          // cho đúng trang mà route JSON đã 404. `docCay` cache theo updated_at
          // nên lần đọc này không phải là một lần decode nữa.
          const cay = await docCay(db, `${parsed.owner}/workspace`)
          // CÙNG hàm quyết định với route JSON — xem docblock quyetDinhDocTrang;
          // kể cả tập trang riêng cắt nhánh, nếu không vỏ
          // lại khoe og:title của đúng trang mà JSON đã 404.
          const biCat = tapBiCat(await db.listDocNameLinkRieng(parsed.owner), rootPageId)
          const quyen = quyetDinhDocTrang(cay, rootPageId, pageId, biCat)
          if (quyen === 'goc') {
            title = row.title
            icon = row.icon
          } else if (quyen === 'trong-cay') {
            const node = cay.get(pageId)
            title = node?.title ?? ''
            icon = node?.icon ?? null
          }
        }
      }
    } catch (error) {
      // CÙNG NẾP với trangCongKhai: gộp "không có link
      // này" với "không đọc/giải mã nổi dữ liệu" là đúng lỗi đã vá ở route cha.
      // Không bọc thì CẢ BA lời gọi throwing bên trên (readPublicLinkBySlug,
      // fetchDocument, docCayTrang khi workspace doc hỏng bytes) ném trần —
      // một DB blip sẽ rơi thẳng xuống handler mặc định của Hono thành 500 text
      // trần, không vỏ, không header. (Nói "cacheable" là SAI: RFC 9111 §4.2.2
      // không cho phép cache theo suy đoán mã 500. Lý do thật để bọc là bán
      // kính hỏng và sự khác biệt hành vi nói ở dưới.) Bắt cả ba trong CÙNG một try:
      // lỗi ở bất kỳ bước nào cũng phải dừng lại ở 503 ngay, KHÔNG được rơi
      // qua để `title` vẫn `null` rồi lặng lẽ trả 404 — một khác biệt hành vi
      // giữa "lỗi" và "không có" là chỗ dò được sự tồn tại của link.
      console.error(`[public] Không dựng được thông tin trang con cho "${slug}"/"${pageId}".`, error)
      return c.html(htmlLoiToiGian(lang), 503, header)
    }

    let shell: string
    try {
      shell = await readShell()
    } catch (error) {
      console.error(`[public] Không đọc được vỏ HTML tại ${config.publicShellPath}.`, error)
      return c.html(htmlLoiToiGian(lang), 503, header)
    }
    try {
      if (title === null) {
        return c.html(
          renderShell(shell, { title: TIEU_DE[lang].khongTimThay, icon: null, ogUrl: null }, lang),
          404,
          header,
        )
      }
      return c.html(
        renderShell(shell, {
          title,
          icon,
          ogUrl: laDichDanh ? null : `${config.baseUrl}/p/${encodeURIComponent(slug)}/${encodeURIComponent(pageId)}`,
        }, lang),
        200,
        header,
      )
    } catch (error) {
      console.error(`[public] Vỏ HTML tại ${config.publicShellPath} không dùng được.`, error)
      return c.html(htmlLoiToiGian(lang), 503, header)
    }
  }

  app.get('/p/:slug/:pageId', trangConCongKhai)
  // Dạng có dấu / ở cuối — cùng lý do với '/p/:slug/'.
  app.get('/p/:slug/:pageId/', trangConCongKhai)

  // ---- Bearer auth cho đường sync (legacy) ----
  const bearer: MiddlewareHandler<Env> = async (c, next) => {
    const header = c.req.header('Authorization') ?? ''
    const username = header.startsWith('Bearer ')
      ? await verifyKeyDb(db, header.slice('Bearer '.length))
      : null
    if (username === null) return c.json({ error: 'unauthorized' }, 401)
    c.set('username', username)
    await next()
  }
  app.use('/api/state', bearer)
  app.use('/api/snapshots', bearer)
  app.use('/api/snapshots/*', bearer)
  // Nhóm route agent LUÔN được đăng ký khi deps có mặt, kể cả lúc bundle chuyển
  // đổi chưa nạp xong hoặc nạp hỏng: `registerAgentRoutes` tự trả 503
  // `agent_unavailable`. Không đăng ký thì Hono trả 404 text/plain — trùng
  // nghĩa với "trang không tồn tại" trong tài liệu, và agent sẽ kết luận sai
  // rằng id của nó hỏng.
  // AI và API agent tốn token LLM — chỉ admin (role lấy từ SSO)
  // mới gọi được. Xem docblock `taoChiAdmin` (chiAdmin.ts).
  const chiAdmin = taoChiAdmin(db)
  // Cờ tắt: mọi route của laRouteMoChoUser vẫn admin-only như trước, chặn ngay ở cổng.
  const gateDubbing: MiddlewareHandler<Env> = (c, next) =>
    (config.dubbingMoChoUser && laRouteMoChoUser(c.req.method, c.req.path) ? next() : chiAdmin(c, next))
  // F2 — Bearer TUỲ CHỌN cho route công khai (đọc trang, nộp form): khách
  // vãng lai đi tiếp với nguoiGoi=null, key sai bị 401 ngay. Tạo một lần, truyền
  // xuống hai nhóm route để cả hai gate cùng một cách.
  const keyAuthTuyChon = taoKeyAuthTuyChon(db)
  if (deps.agent !== undefined) {
    app.use('/api/agent/*', bearer)
    // Handler POST task kiểm lại role + cờ (agentTasks.ts) phòng khi cổng bị đổi.
    app.use('/api/agent/*', gateDubbing)
    registerAgentRoutes(app, deps.agent)
    // Đăng ký NGAY SAU registerAgentRoutes: path /api/agent/tasks* khớp
    // wildcard /api/agent/* mà registerAgentRoutes vừa đăng ký nên nghiễm
    // nhiên nằm sau bearer + gate agent_unavailable + chiAdmin sẵn có, không
    // phải khai lại từ đầu.
    registerTaskRoutes(app, {
      agent: deps.agent, taskDb: db, taskWebhook: deps.taskWebhook ?? null,
      tran: config.tran, dubbing: config.dubbing, dubbingMoChoUser: config.dubbingMoChoUser,
    })
    if (config.dubbing) registerGiongLocalRoutes(app, { db })
  }

  // Proxy LLM cho AI-trong-editor — cùng bearer với
  // /api/agent/*; registerAiRoutes tự trả 503 ai_chua_cau_hinh khi thiếu key.
  app.use('/api/ai/*', bearer)
  app.use('/api/ai/*', gateDubbing)
  registerAiRoutes(app, { db, llm: config.llm, tranTokenNgay: config.aiTranTokenNgay })

  // oEmbed title proxy for /dubbing bookmarks. One cache per app instance.
  if (config.dubbing) {
    registerDubbingOembedRoutes(app, {
      bearer, gate: gateDubbing, layOembed: taoOembed({ fetchFn: deps.oembedFetch }),
    })
  }

  // Upload/đọc file media (bảng files) — route + auth model ở files.ts.
  registerFileRoutes(app, { db, bearer, tran: config.tran })

  // Link công khai (bảng public_links) — route + auth model ở publicLinks.ts.
  registerPublicLinkRoutes(app, { db, bearer, tran: config.tran, keyAuthTuyChon })

  // Phản hồi form (F1) — nộp không auth, đọc/xoá Bearer; xem formPhanHoi.ts.
  registerFormPhanHoiRoutes(app, { db, bearer, tran: config.tran, now, telegram: deps.telegram, lang: config.ngonNguTin, keyAuthTuyChon })

  // Chia sẻ đích danh (F2): "Được chia sẻ với tôi" + danh bạ user (admin).
  registerChiaSeRoutes(app, { db, bearer, chiAdmin })

  // Demo pins of /dubbing: admin-only even with DUBBING_MO_CHO_USER (plain `chiAdmin`,
  // not `gateDubbing`). Registered with `agent: null` when deps lack it, so the
  // routes answer 503 instead of a 404 that reads as "no such demo".
  // `/ghim/*` covers `/ghim` too (see the rate-limit matcher above); bearer before chiAdmin.
  if (config.dubbing) {
    app.use('/api/dubbing/ghim/*', bearer)
    app.use('/api/dubbing/ghim/*', chiAdmin)
    registerDubbingDemoRoutes(app, { db, agent: deps.agent ?? null })
  }

  // GET /api/state: chỉ-đọc, giữ lại cho client migrate nội dung cũ một lần
  // sang tài liệu CRDT — không còn PUT, không còn rev/lease.
  app.get('/api/state', (c) => {
    const username = c.get('username')
    const raw = readLegacyStateRaw(config.dataDir, username)
    if (raw === null) return c.json({ error: 'empty' }, 404)
    let state: unknown
    try {
      state = JSON.parse(raw)
    } catch (error) {
      // state.json hỏng: 500 kèm mã rõ ràng thay vì để JSON.parse ném ra một
      // lỗi 500 trần không nói được chuyện gì. Client migrate cần phân biệt
      // "không có dữ liệu cũ" (404) với "có nhưng đọc không nổi".
      console.error(`[state] state.json của ${username} không parse được.`, error)
      return c.json({ error: 'corrupt-legacy-state' }, 500)
    }
    return c.json({ state, rev: 0, writerDeviceId: null })
  })

  app.get('/api/snapshots', async (c) => {
    return c.json({ snapshots: await db.listSnapshotSlots(c.get('username')) })
  })

  // ---- Lịch sử phiên bản theo TRANG ----
  // Đăng ký TRƯỚC `/api/snapshots/:kind/:name`: Hono khớp theo thứ tự, không
  // thì `/api/snapshots/trang/<id>` rơi vào route cũ với kind = 'trang' → 404.
  // Cùng middleware `bearer` của prefix `/api/snapshots/*`; owner lấy từ
  // `c.get('username')` nên docName không thể trỏ sang người khác.
  const PAGE_ID_RE = /^[A-Za-z0-9_-]{1,64}$/
  app.get('/api/snapshots/trang/:pageId', async (c) => {
    const pageId = c.req.param('pageId')
    if (!PAGE_ID_RE.test(pageId)) return c.json({ error: 'invalid_page_id' }, 400)
    const username = c.get('username')
    const moc = await db.listSnapshotsForDoc(`${username}/page:${pageId}`, username)
    // Trang chưa từng được chụp là trạng thái bình thường → mảng rỗng, không 404.
    return c.json({ moc })
  })
  app.get('/api/snapshots/trang/:pageId/:kind/:name', async (c) => {
    const pageId = c.req.param('pageId')
    if (!PAGE_ID_RE.test(pageId)) return c.json({ error: 'invalid_page_id' }, 400)
    const kind = c.req.param('kind')
    if (kind !== 'hourly' && kind !== 'daily') return c.json({ error: 'not-found' }, 404)
    const username = c.get('username')
    const name = c.req.param('name')
    const data = await db.readSnapshotDoc(kind, name, `${username}/page:${pageId}`, username)
    if (data === null) return c.json({ error: 'not-found' }, 404)
    return c.json({ kind, name, dataBase64: Buffer.from(data).toString('base64') })
  })

  app.get('/api/snapshots/:kind/:name', async (c) => {
    const kind = c.req.param('kind')
    if (kind !== 'hourly' && kind !== 'daily') return c.json({ error: 'not-found' }, 404)
    const username = c.get('username')
    const slotName = c.req.param('name')
    const docName = c.req.query('doc')
    // Không có ?doc= → liệt kê metadata (không kèm nội dung). Có → trả đúng
    // MỘT tài liệu. Không gói mọi tài liệu của slot thành một JSON
    // base64: RAM server sẽ phình theo tổng dung lượng ghi chú, và cả cục đó
    // phải nằm trong bộ nhớ trước khi byte đầu tiên được gửi đi.
    if (docName === undefined) {
      return c.json({ name: slotName, kind, docs: await db.listSnapshotDocs(kind, slotName, username) })
    }
    const data = await db.readSnapshotDoc(kind, slotName, docName, username)
    if (data === null) return c.json({ error: 'not-found' }, 404)
    return c.json({ name: slotName, kind, docName, dataBase64: Buffer.from(data).toString('base64') })
  })

  // ---- Quản lý key: bearer key hợp lệ cấp được key phụ cho máy/agent khác ----
  app.use('/api/keys', bearer)
  app.use('/api/keys/*', bearer)

  app.post('/api/keys', async (c) => {
    const username = c.get('username')
    let label = 'máy không tên'
    try {
      const body = (await c.req.json()) as { label?: unknown }
      // Cắt 100 ký tự: label chỉ để người dùng nhận ra máy nào, mà nó được ghi
      // thẳng vào api_keys — không giới hạn thì một request nhét được cả
      // megabyte vào cột đọc ở MỌI lần verifyKeyDb.
      if (typeof body.label === 'string' && body.label.trim() !== '') {
        label = body.label.trim().slice(0, 100)
      }
    } catch { /* body rỗng vẫn hợp lệ — dùng label mặc định */ }
    // A hand-made label shaped like an auto one (`Máy YYYY-MM-DD`
    // or `MCP <host> YYYY-MM-DD`) would be picked up as a rotation candidate by
    // `/api/sso/exchange` or `/api/device/approve` at the cap, contradicting the
    // docblock promise above that hand keys are never touched. Reject before
    // the cap check (400, not 409): this is a request problem, not a capacity one.
    if (NHAN_KEY_TU_DONG_RE.test(label)) {
      return c.json(
        {
          error: 'nhan-tu-dong',
          message: 'That label looks like an automatic device label — choose a different one.',
        },
        400,
      )
    }
    if ((await db.listApiKeys(username)).length >= TRAN_KEY_MOI_USER) {
      return c.json(
        { error: 'qua-tran-key', message: `Each account can have at most ${TRAN_KEY_MOI_USER} keys. Revoke an old key first.`, tran: TRAN_KEY_MOI_USER },
        409,
      )
    }
    const { key, id } = await createKeyDb(db, username, label, new Date(now()))
    return c.json({ key, id, label })
  })

  app.get('/api/keys', async (c) => c.json({ keys: await db.listApiKeys(c.get('username')) }))

  app.delete('/api/keys/:id', async (c) =>
    (await db.deleteApiKey(c.get('username'), c.req.param('id')))
      ? c.json({ ok: true })
      : c.json({ error: 'not-found' }, 404),
  )

  // ---- Đăng nhập ngoài: plugin đổi token của nhà cung cấp lấy API key của máy này ----
  // Không plugin đăng nhập nào bật thì route không tồn tại (404), không phải 503.
  const xacMinhDangNhap = deps.xacMinhDangNhap
  if (xacMinhDangNhap !== null) {
    // POST /api/sso/exchange CŨNG vô danh (chưa có bearer key lúc gọi, đó chính
    // là lý do nó tồn tại) — cùng bán kính lộ thiên với `/p/*`, dùng CHUNG một
    // xô đếm để không nhân đôi trần thực tế cho cùng một khách.
    app.use('/api/sso/exchange', rateLimitCongKhai)
    // Mọi phản hồi của route này (200 lẫn lỗi) đều có
    // thể mang API key sống hoặc thông tin xác thực trong body; đặt header ở
    // MIDDLEWARE (chạy sau `await next()`, phủ mọi nhánh `c.json` bên trong
    // handler) thay vì tự thêm header tay ở từng `return c.json(...)` — thiếu
    // một nhánh là đủ để chừa lỗ, và handler đã có khá nhiều nhánh sớm (400,
    // 401 token hỏng, 401 jti dùng lại, 409 quá trần, 200).
    app.use('/api/sso/exchange', async (c, next) => {
      await next()
      c.header('Cache-Control', 'no-store')
    })
    app.post('/api/sso/exchange', async (c) => {
      let token: unknown
      try {
        ;({ token } = (await c.req.json()) as { token?: unknown })
      } catch {
        return c.json({ error: 'bad-request' }, 400)
      }
      if (typeof token !== 'string' || token === '') return c.json({ error: 'bad-request' }, 400)

      let dt: DanhTinhNgoai
      try {
        dt = await xacMinhDangNhap(token)
      } catch (err) {
        if (err instanceof LoiXacMinh) {
          if (err.ma === 'khong_lien_lac_duoc') {
            // Lỗi hạ tầng, không phải của người dùng: log lỗi GỐC (URL, mã
            // lỗi fetch) cho người vận hành, trả 503 bảo "thử lại" — 401 sẽ
            // khiến họ bấm "Đăng nhập" lại vô hạn trong khi nhà cung cấp đăng nhập vẫn không tới.
            console.error('[sso] Không tải được khoá xác minh của nhà cung cấp đăng nhập:', err.cause)
            return c.json(
              { error: 'sso-khong-lien-lac-duoc', message: 'Could not reach the sign-in server — try again in a few minutes.' },
              503,
            )
          }
          console.warn('[sso] Từ chối token:', err.ma, err.message)
          return c.json({ error: 'sso-tu-choi', message: 'The sign-in is invalid or has expired — sign in again.' }, 401)
        }
        throw err
      }
      // Trần key ở đây KHÔNG được từ chối bằng
      // 409 như `POST /api/keys`: đăng nhập là đường tự động, người dùng không
      // chủ động dọn key ở "Quản lý key", nên 409 cứng khoá họ ngoài sync sau
      // đúng 20 lượt đăng nhập. Thay vào đó XOAY — thu
      // hồi key CŨ NHẤT trong số các key mang nhãn TỰ ĐỘNG (`NHAN_KEY_SSO_TU_DONG_RE`,
      // `listApiKeys` đã trả về sắp theo `created_at` tăng dần nên phần tử ĐẦU
      // TIÊN khớp nhãn là ứng viên đúng) rồi vẫn cấp key mới bình thường — KHÔNG
      // BAO GIỜ đụng key cấp tay (xem docblock `NHAN_KEY_SSO_TU_DONG_RE`). Hết
      // ứng viên tự động (toàn key cấp tay) thì 409 như route `/api/keys` — ca
      // cực hiếm, đúng lúc đó cần người có quyền server tự dọn tay.
      //
      // Kiểm TRƯỚC `ghiJti` (lý do chung với trần ở trên): nếu kiểm sau, một
      // user rơi vào ca 409 hiếm đó vẫn mất luôn lượt dùng duy nhất của token
      // (5 phút sống) — phải đăng nhập lại từ đầu chỉ để thử lại sau khi tự dọn.
      //
      // CHỈ *tìm* ứng viên ở đây, KHÔNG xoá ngay: nếu
      // xoá trước `ghiJti`, một token ĐÃ DÙNG gửi lại (đồng bộ mạng lặp, tab cũ
      // replay...) sẽ bị mất oan một key SSO cũ nhất trước khi lộ ra 401 "đã
      // dùng lại" ở dưới — lặp lại vài lần là mất dần key mà không cấp bù được
      // gì. `deleteApiKey` thật sự chỉ chạy SAU khi `ghiJti` xác nhận token này
      // còn mới (xem dưới).
      const cacKeyHienCo = await db.listApiKeys(dt.id)
      let ungVienThuHoi: KeyRow | undefined
      if (cacKeyHienCo.length >= TRAN_KEY_MOI_USER) {
        ungVienThuHoi = cacKeyHienCo.find((k) => NHAN_KEY_SSO_TU_DONG_RE.test(k.label))
        if (ungVienThuHoi === undefined) {
          return c.json(
            { error: 'qua-tran-key', message: `Each account can have at most ${TRAN_KEY_MOI_USER} keys. Revoke an old key first.`, tran: TRAN_KEY_MOI_USER },
            409,
          )
        }
      }
      // jti một lần dùng: token lọt vào log/URL cũng không cấp thêm key nào.
      if (!(await db.ghiJti(dt.jti, dt.hetHan))) {
        return c.json({ error: 'sso-tu-choi', lyDo: 'da-dung', message: 'This sign-in was already used — sign in again.' }, 401)
      }
      // Token đã xác nhận còn mới — an toàn để xoay key (nếu có ứng viên).
      if (ungVienThuHoi !== undefined) await db.deleteApiKey(dt.id, ungVienThuHoi.id)
      const luc = new Date(now())
      await db.upsertNguoiDung({ id: dt.id, email: dt.email, role: dt.role }, luc)
      const label = `Máy ${luc.toISOString().slice(0, 10)}`
      const { key, id } = await createKeyDb(db, dt.id, label, luc)
      return c.json({ apiKey: key, apiKeyId: id, label, role: dt.role })
    })
  }

  // ---- Device login: CLI gets a key by the user clicking "Cho phép" in the browser ----
  // Luồng: docs/agent-api.md (Device login).
  const docBodyJson = async (c: Context<Env>): Promise<Record<string, unknown>> => {
    try {
      const b: unknown = await c.req.json()
      return typeof b === 'object' && b !== null ? (b as Record<string, unknown>) : {}
    } catch { return {} }
  }

  app.post('/api/device/start', async (c) => {
    const body = await docBodyJson(c)
    const luc = new Date(now())
    const hetHan = new Date(luc.getTime() + TUOI_THIET_BI_MS)
    const deviceCode = randomBytes(32).toString('hex')
    // user_code is UNIQUE; 31^8 space makes a collision among ≤ minutes of
    // pending rows practically impossible, but retry a few times rather than 500.
    // Only the unique violation (23505) is retried: a dead connection would fail
    // three times identically and only delay the 500.
    for (let lan = 0; lan < 3; lan++) {
      const userCode = taoUserCode()
      try {
        await db.taoThietBiCho({ deviceHash: sha256Hex(deviceCode), userCode, hostname: chuanHoaHostname(body.hostname), taoLuc: luc, hetHan })
        return c.json({ deviceCode, userCode, hetHanSauMs: TUOI_THIET_BI_MS })
      } catch (e) {
        if (lan === 2 || (e as { code?: string }).code !== '23505') throw e
      }
    }
    throw new Error('unreachable')
  })

  app.post('/api/device/poll', async (c) => {
    const body = await docBodyJson(c)
    const deviceCode = typeof body.deviceCode === 'string' && /^[0-9a-f]{64}$/.test(body.deviceCode) ? body.deviceCode : null
    const kq = deviceCode === null
      ? { trangThai: 'khong-thay' as const }
      : await db.layKeyThietBiCho(sha256Hex(deviceCode), new Date(now()))
    if (kq.trangThai === 'khong-thay') {
      return c.json({ error: 'khong-thay-ma', message: 'The device code does not exist or has expired — run the login command again.' }, 404)
    }
    // The key went out in an earlier poll whose response was lost on the wire:
    // it is live in api_keys but on no machine. 410 + the label is the wire
    // contract the CLI prints — do not change the status or the error string.
    if (kq.trangThai === 'da-giao') {
      return c.json({
        error: 'da-giao',
        message: `Key "${kq.label}" was issued on an earlier poll but never reached this machine — revoke it under Sync → Manage keys, then run the login command again.`,
      }, 410)
    }
    return c.json(kq)
  })

  app.use('/api/device/approve', bearer)
  app.post('/api/device/approve', async (c) => {
    const username = c.get('username')
    const body = await docBodyJson(c)
    const userCode = typeof body.userCode === 'string' && USER_CODE_RE.test(body.userCode) ? body.userCode : null
    const luc = new Date(now())
    const tb = userCode === null ? null : await db.docThietBiCho(userCode, luc)
    if (tb === null) {
      return c.json({ error: 'khong-thay-ma', message: 'The code is wrong or has expired (10 minutes) — run the login command again, then retry.' }, 404)
    }
    if (tb.daDuyet) return c.json({ error: 'da-duyet', message: 'This code has already been approved.' }, 409)
    // Same cap as /api/sso/exchange, wider candidate set (`NHAN_KEY_TU_DONG_RE`:
    // Máy … and MCP …); hand-made keys are never rotated.
    const cacKey = await db.listApiKeys(username)
    let ungVien: KeyRow | undefined
    if (cacKey.length >= TRAN_KEY_MOI_USER) {
      ungVien = cacKey.find((k) => NHAN_KEY_TU_DONG_RE.test(k.label))
      if (ungVien === undefined) {
        return c.json({ error: 'qua-tran-key', message: `Each account can have at most ${TRAN_KEY_MOI_USER} keys. Revoke an old key first.`, tran: TRAN_KEY_MOI_USER }, 409)
      }
      // do NOT delete `ungVien` yet. Deleting it BEFORE minting + confirming the
      // new key would lose the race below (row claimed by a concurrent approve
      // between the read above and the UPDATE) and the rollback would delete the
      // freshly minted key too, leaving the user one key short with nothing
      // minted. Mint → confirm → only then delete —
      // the cap is briefly 21 for the few ms in between, never negative.
    }
    const label = nhanKeyThietBi(tb.hostname, luc)
    const { key, id } = await createKeyDb(db, username, label, luc)
    if (!(await db.duyetThietBiCho(userCode as string, key, id, username, label, luc))) {
      // Lost a race (expired or approved between the read and the update): the
      // freshly minted key has no home, delete it. `ungVien` above was never
      // touched, so there is nothing else to roll back.
      await db.deleteApiKey(username, id)
      return c.json({ error: 'da-duyet', message: 'This code has already been approved.' }, 409)
    }
    if (ungVien !== undefined) await db.deleteApiKey(username, ungVien.id)
    return c.json({ ok: true, label })
  })

  const tuyenMe = async (c: Context<Env>) => {
    const id = c.get('username')
    const nd = await db.docNguoiDung(id)
    let tepBytes: number
    let trang: number
    let linkCongKhai: number
    try {
      ;[tepBytes, trang, linkCongKhai] = await Promise.all([
        db.sumFileBytes(id), demTrangSong(db, id), db.demLinkCongKhai(id),
      ])
    } catch (error) {
      // `demTrangSong` parse workspace Y.Doc — bytes hỏng làm `Y.applyUpdate`
      // ném (khác với `count(*)` thuần SQL). Route này gọi ở
      // MỌI lần mở app: 503 tường minh + log (cùng nếp `/p/:slug` khi doc hỏng)
      // thay vì 500 câm của Hono; client giữ cache role/trần với 5xx.
      console.error(`[api/me] Không đếm được mức dùng của ${id}.`, error)
      return c.json({ error: 'khong-dem-duoc', message: 'Could not read the account usage — try again later.' }, 503)
    }
    const role = nd?.role ?? 'user'
    return c.json({
      id,
      email: nd?.email ?? '',
      role,
      dubbing: config.dubbing && (role === 'admin' || config.dubbingMoChoUser),
      tran: config.tran,
      daDung: { tepMb: Math.round((tepBytes / (1024 * 1024)) * 10) / 10, trang, linkCongKhai },
    })
  }
  // `/api/sso/me` là bí danh cũ (e2e và client đã triển khai còn gọi).
  for (const duongDan of ['/api/me', '/api/sso/me']) {
    app.use(duongDan, bearer)
    app.get(duongDan, tuyenMe)
  }

  return app
}
