import pg from 'pg'
import { taoDbChiaSe } from './db/chiaSe.js'
import { taoDbDemo } from './db/demo.js'
import { taoDbFiles } from './db/files.js'
import type { Db } from './db/kieu.js'
import { SCHEMA_SQL } from './db/schema.js'
import { taoDbTaiLieu } from './db/taiLieu.js'
import { taoDbTasks } from './db/tasks.js'
import { taoDbXacThuc } from './db/xacThuc.js'

export * from './db/kieu.js'
export { mapAgentTask, mapAgentTaskGon, rollbackVaNha } from './db/hang.js'

/**
 * Trần thời gian cho `ping()`. Rộng hơn nhiều so với một `SELECT 1` khoẻ mạnh
 * (mili-giây) nhưng vẫn nhỏ hơn mốc 10s mà sensor release-smoke huỷ request —
 * để khi DB lịm, phía probe đọc được 503 THẬT thay vì một lần huỷ vì quá hạn.
 */
const PING_TIMEOUT_MS = 5_000

export async function createDb(databaseUrl: string): Promise<Db> {
  // `max` khai TƯỜNG MINH chứ không để mặc định 10 của pg: đây là pool DUY NHẤT
  // của process, dùng chung giữa đường ghi CRDT của Hocuspocus (fetch/store),
  // snapshotJob, và các route công khai KHÔNG auth. Fan-out tra mention trên
  // route công khai vì thế xếp hàng cùng chỗ với thao tác gõ của người đã đăng
  // nhập — pool cạn nghĩa là người dùng thật mất đường ghi. Con số nằm ở đây,
  // đọc được, thay vì nấp trong mặc định của thư viện.
  const pool = new pg.Pool({ connectionString: databaseUrl, max: 20 })
  // pg emit 'error' trên pool khi một client Ở TRẠNG THÁI IDLE gặp lỗi mạng
  // (kết nối bị VPS/DB rớt đột ngột) — KHÔNG gắn listener thì đây là uncaught
  // exception, giết cả process Node dù mọi request đang xử lý dở không liên
  // quan gì tới client idle đó. Chỉ log, không crash: pool tự thay client mới.
  pool.on('error', (err: unknown) => {
    console.error('[db] Lỗi trên connection pool Postgres (client idle) — không crash server.', err)
  })
  await pool.query(SCHEMA_SQL)
  const db: Db & { _truncateForTest(): Promise<void>; _queryForTest(sql: string, gia: unknown[]): Promise<void> } = {
    ...taoDbFiles(pool),
    ...taoDbTaiLieu(pool),
    ...taoDbXacThuc(pool),
    ...taoDbChiaSe(pool),
    ...taoDbTasks(pool),
    ...taoDbDemo(pool),
    async ping() {
      // Mốc thời gian đặt RIÊNG ở đây, KHÔNG đặt lên Pool: mặc định của
      // node-postgres là chờ vô hạn (connectionTimeoutMillis tắt, query_timeout
      // và statement_timeout đều false), nhưng đặt mốc lên Pool sẽ đổi hành vi
      // của MỌI truy vấn — đường collab và snapshot job có lúc phải xếp hàng
      // chờ client rảnh, cắt ngang chúng là đổi business logic không liên quan.
      //
      // Vì sao ping BẮT BUỘC phải có mốc: Postgres nhận TCP nhưng không trả lời
      // (tiến trình treo, firewall DROP, phân vùng mạng) hoặc pool cạn client
      // thì `pool.query` chờ mãi. /api/health là gate deploy — một endpoint sức
      // khoẻ không bao giờ trả lời thì vô dụng đúng lúc cần nó nhất.
      let henGio: ReturnType<typeof setTimeout> | undefined
      try {
        await Promise.race([
          pool.query('SELECT 1'),
          new Promise((_, reject) => {
            henGio = setTimeout(
              () => reject(new Error(`Postgres không trả lời trong ${PING_TIMEOUT_MS}ms`)),
              PING_TIMEOUT_MS,
            )
          }),
        ])
        return true
      } catch (error) {
        console.error('[db] ping thất bại — Postgres không trả lời.', error)
        return false
      } finally {
        // Dọn hẹn giờ CẢ khi truy vấn thắng: timer còn sống giữ event loop của
        // Node, đủ để tiến trình (và vitest) không thoát được.
        clearTimeout(henGio)
      }
    },
    async end() {
      await pool.end()
    },
    async _truncateForTest() {
      await pool.query(
        'TRUNCATE documents, api_keys, snapshots, files, file_refs, gc_moc, public_links, ai_su_dung, agent_tasks, nguoi_dung, sso_jti, form_phan_hoi, thong_bao_telegram, form_da_xem, chia_se_dich_danh, thiet_bi_cho, giong_local, dubbing_demo',
      )
    },
    // Chỉ test dùng — ép trực tiếp một câu SQL (vd lùi `nop_luc` về quá khứ hay
    // dựng hai dòng cùng mốc micro giây; `insertPhanHoi` luôn ghi now()).
    async _queryForTest(sql, gia) {
      await pool.query(sql, gia)
    },
  }
  return db
}
