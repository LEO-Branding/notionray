import { serve } from '@hono/node-server'
import { buildApp } from './app.js'
import { loadConfig } from './config.js'
import { createDb } from './db.js'
import { createCollabServer } from './collab.js'
import { verifyKeyDb } from './keyAuth.js'
import { choPhepOriginWs } from './cors.js'
import { startSnapshotJob } from './snapshotJob.js'
import { taoTelegram } from './telegram.js'
import { startThongBaoJob } from './thongBaoJob.js'
import { startTaskWebhookJob, taoTaskWebhook } from './taskWebhook.js'
import { ensureDom } from './domGia.js'
import { mocDonJti } from './jti.js'
import { chonXacMinhDangNhap, docDanhSachPlugin, khoiTaoPlugin, napPlugin, thongBaoKhoiDong } from './plugins/napPlugin.js'
import { kiemTaoDoc } from './tran.js'
import { kiemBundle, type AgentDeps, type BoChuyenDoi } from './agentApi.js'
import { TTL_DANG_CHAY_THEO_LOAI } from './duLieuTask.js'

const config = loadConfig(process.env)
// Plugin nạp TRƯỚC khi mở DB/cổng: id được bật mà thiếu thư mục hay cấu hình sai thì server không khởi động.
const plugins = khoiTaoPlugin(await napPlugin(docDanhSachPlugin(process.env)), process.env)
const xacMinhDangNhap = chonXacMinhDangNhap(plugins)
const tbPlugin = thongBaoKhoiDong(
  plugins.map((p) => p.plugin.id),
  xacMinhDangNhap !== null,
)
if (tbPlugin.canhBao) console.warn(tbPlugin.dong)
else console.log(tbPlugin.dong)
const db = await createDb(config.databaseUrl)

// WebSocket CRDT — cổng riêng cùng process; UFW không mở cổng này ra ngoài.
// Tạo TRƯỚC buildApp vì route /api/agent/* ghi doc qua direct connection của
// chính instance này.
const collab = createCollabServer({
  store: db,
  verifyToken: (token) => verifyKeyDb(db, token),
  choPhepOrigin: (origin, host) => choPhepOriginWs(origin, host, config),
  port: config.collabPort,
  host: config.bindHost,
  kiemTaoDoc: (owner, documentName) => kiemTaoDoc(db, config.tran, owner, documentName),
})
await collab.listen()

// Bundle chuyển đổi cho API agent — build bằng `npm run build:agent`, đẩy lên
// cùng dist bởi script triển khai. Thiếu/hỏng thì chỉ tắt /api/agent/*
// (fail-soft có log), KHÔNG kéo sập phần còn lại của server.
//
// Lúc import bundle sẽ thấy log `Yjs was already imported...` in ra stderr —
// đó là CHỦ ĐÍCH, không phải lỗi: bundle tự chứa bản `yjs` RIÊNG (ranh giới
// server ↔ bundle chỉ là bytes + JSON, xem đầu file chuyenDoiHeadless.ts),
// nên khi chạy chung process với `yjs` của server, chính `yjs` tự cảnh báo có
// 2 bản cùng tồn tại. Đừng "sửa" bằng cách gộp bản yjs — đó chính là thứ giúp
// bundle không đụng object Y.* của server.
let chuyenDoi: BoChuyenDoi | null = null
// Giữ lý do THẬT của lượt nạp thất bại gần nhất, thay vì chỉ log
// rồi bỏ: `/api/agent/*` và `/api/health` cần phân biệt "còn đang nạp" (lyDo
// null) với "đã nạp xong và hỏng" (lyDo = message) — xem docblock `layLyDoBundle`.
let lyDoBundle: string | null = null
const agent: AgentDeps = {
  collab: collab.hocuspocus,
  db,
  layChuyenDoi: () => chuyenDoi,
  layLyDoBundle: () => lyDoBundle,
}

// F4: kênh Telegram tắt khi thiếu token — tính năng tắt, không phải lỗi boot (cùng nếp LLM_API_KEY).
const telegram = config.telegramBotToken === null ? null : taoTelegram(config.telegramBotToken)
if (telegram === null) console.log('[thong-bao] TELEGRAM_BOT_TOKEN trống — tắt kênh Telegram.')

// Without TASK_WEBHOOK_URL/SECRET nothing is pushed and polling workers keep the queue.
const taskWebhook = config.taskWebhook === null ? null : taoTaskWebhook({ cauHinh: config.taskWebhook, db })
if (taskWebhook === null) console.log('[task-webhook] TASK_WEBHOOK_URL trống — không đẩy task viet_bai sang worker.')
const app = buildApp({ db, config, xacMinhDangNhap, agent, telegram, taskWebhook })

// REST nghe `BIND_HOST` (mặc định loopback, reverse proxy phía trước).
//
// Mở cổng NGAY, TRƯỚC khi nạp bundle: `/api/health` (sensor release-smoke của
// CI gõ vào đây), `/p/*` và `/api/public/doc/*` không có lý do gì phải chờ một
// bundle 15 MB parse xong. Trong khoảng chờ đó `/api/agent/*` trả 503
// `agent_unavailable` — tường minh, khác hẳn connection-refused.
serve({ fetch: app.fetch, port: config.port, hostname: config.bindHost })

void (async () => {
  try {
    ensureDom()
    const bundle = new URL('../agent-bundle/chuyenDoi.mjs', import.meta.url).href
    // Kiểm tên hàm VÀ phiên bản hợp đồng (`kiemBundle`): bundle cũ/thiếu
    // export chết NGAY lúc khởi động với lý do đích danh, thay vì 500 mù mờ
    // hay 200-mà-mất-trường ở lượt gọi đầu tiên nhiều ngày sau khi deploy.
    chuyenDoi = kiemBundle(await import(bundle))
    console.log('[server] Bundle chuyển đổi agent đã nạp — /api/agent/* sẵn sàng.')
  } catch (err) {
    lyDoBundle = err instanceof Error ? err.message : String(err)
    console.error('[server] Không nạp được bundle chuyển đổi agent — /api/agent/* trả 503.', err)
  }
})()

const stopSnapshotJob = startSnapshotJob(db, { layChuyenDoi: () => chuyenDoi, tran: config.tran })
const stopThongBaoJob = telegram === null ? () => {} : startThongBaoJob({ db, telegram, baseUrl: config.baseUrl, lang: config.ngonNguTin })

// Quét task treo → chuyển 'loi' để không kẹt hàng đợi mãi mãi: 'dang_chay'
// quá 30 phút (worker treo — mất mạng, crash) VÀ 'cho' quá 60 phút (không
// worker nào nhận việc — giảm hại tầng nặng).
// Cạnh snapshotJob theo đúng khuôn tại chỗ: setInterval không unref
// (snapshotJob cũng vậy) — timer này CỐ Ý giữ event loop sống, process
// không tự thoát khi còn job nền.
setInterval(() => {
  db.quetTaskTreo(30, 60, TTL_DANG_CHAY_THEO_LOAI).catch((e: unknown) => console.error('[agent-tasks] quét treo lỗi', e))
}, 15 * 60 * 1000)
const stopTaskWebhookJob = taskWebhook === null ? () => {} : startTaskWebhookJob(taskWebhook)

// Dọn jti SSO đã hết hạn — bảng chỉ cần giữ đủ để chặn dùng lại trong 5 phút
// sống của token. Cùng khuôn setInterval không unref như hai job trên.
//
// `mocDonJti` (jti.ts) LÙI mốc
// lại `DO_LECH_GIO_S` trước khi dọn, khoá được bằng test thuần ở
// `jti.test.ts` — xem docblock của hàm đó để biết lý do lùi mốc.
setInterval(() => {
  db.donJtiHetHan(mocDonJti(new Date())).catch((e: unknown) => console.error('[sso] dọn jti lỗi', e))
  db.donThietBiChoHetHan(new Date()).catch((e: unknown) => console.error('[device] dọn mã thiết bị hết hạn lỗi', e))
}, 60 * 60 * 1000)

// Dừng gọn khi systemd gửi SIGTERM (restart/deploy) hoặc Ctrl+C (SIGINT cục
// bộ): dừng job snapshot trước (khỏi ghi dở khi DB đang đóng), rồi đóng
// collab (mọi client được kick sạch thay vì rớt kết nối đột ngột) rồi mới
// đóng pool DB. `Promise.race` với timeout 5s — nếu một bước treo (vd DB
// không phản hồi khi pool.end()), vẫn thoát đúng hạn thay vì treo cả
// `systemctl restart` chờ tới khi hết TimeoutStopSec rồi bị SIGKILL cứng.
let shuttingDown = false
async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return
  shuttingDown = true
  console.log(`[server] Nhận ${signal} — đang dừng gọn (snapshot job, thông báo, collab, DB pool)...`)
  try {
    await Promise.race([
      (async () => {
        stopSnapshotJob()
        stopThongBaoJob()
        stopTaskWebhookJob()
        await collab.destroy()
        await db.end()
      })(),
      new Promise((resolve) => setTimeout(resolve, 5000)),
    ])
  } catch (err) {
    console.error('[server] Lỗi khi dừng gọn — vẫn thoát.', err)
  } finally {
    process.exit(0)
  }
}
process.on('SIGTERM', () => void shutdown('SIGTERM'))
process.on('SIGINT', () => void shutdown('SIGINT'))
