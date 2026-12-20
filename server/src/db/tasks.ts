import type pg from 'pg'
import { LOI_CHUA_NHAN, LOI_QUET_TREO, LOI_QUET_TREO_CHAP_NHAN, type AgentTask, type Db, type TaskMoi } from './kieu.js'
import { COT_TASK_WEBHOOK, LOC_TASK_WEBHOOK, mapAgentTask, mapAgentTaskGon, mapTaskWebhook, rollbackVaNha, type AgentTaskDbRow, type AgentTaskGonDbRow, type TaskWebhookDbRow } from './hang.js'

type Truy = Pick<pg.Pool, 'query'>

/** Khoá advisory xếp hàng các lượt tạo task của CÙNG một user (`taoTaskTrongTranNgay`). */
export const SQL_KHOA_TASK_NGAY = 'SELECT pg_advisory_xact_lock(hashtext($1)::bigint)'
export const khoaTaskNgay = (username: string): string => 'task_ngay:' + username

// Only dubs spend the daily allowance, and a failed one is given back; a sweeper
// flip is not a failure yet, since /xong still revives it.
const SQL_DEM_TASK_WORKER_24H = `SELECT count(*) AS n FROM agent_tasks
  WHERE username = $1 AND loai = 'long_tieng' AND dung_lai_tu IS NULL
    AND created_at > now() - interval '24 hours'
    AND (trang_thai <> 'loi' OR loi = ANY($2::text[]))`

async function demTaskWorker24h(q: Truy, username: string): Promise<number> {
  const res = await q.query<{ n: string }>(SQL_DEM_TASK_WORKER_24H, [username, LOI_QUET_TREO_CHAP_NHAN])
  return Number(res.rows[0].n)
}

async function chenTask(q: Truy, t: TaskMoi): Promise<void> {
  const trangThai = t.trangThai ?? 'cho'
  await q.query(
    `INSERT INTO agent_tasks (id, username, loai, page_id, prompt, trang_thai, du_lieu, bang_hash, dung_lai_tu, claimed_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, CASE WHEN $6 = 'dang_chay' THEN now() END)`,
    [t.id, t.username, t.loai, t.pageId, t.prompt, trangThai,
      t.duLieu === undefined || t.duLieu === null ? null : JSON.stringify(t.duLieu), t.bangHash ?? null, t.dungLaiTu ?? null],
  )
}

export function taoDbTasks(pool: pg.Pool): Pick<
  Db,
  | 'tongTokenNgay'
  | 'congTokenNgay'
  | 'taoTask'
  | 'taoTaskTrongTranNgay'
  | 'layTasksCho'
  | 'layTasksChoMoiChu'
  | 'layChuTask'
  | 'demTaskWorker24h'
  | 'layTasksTheoTrang'
  | 'layTask'
  | 'nhanTask'
  | 'doiTrangThaiTask'
  | 'quetTaskTreo'
  | 'ghiKetQuaTam'
  | 'layTasksChoGuiWebhook'
  | 'layTaskChoGuiWebhook'
  | 'nhanLuotWebhook'
  | 'ghiKetQuaWebhook'
> {
  return {
    async tongTokenNgay(ngay) {
      const res = await pool.query<{ tong: string }>(
        'SELECT input_tokens + output_tokens AS tong FROM ai_su_dung WHERE ngay = $1',
        [ngay],
      )
      return res.rows.length === 0 ? 0 : Number(res.rows[0].tong)
    },
    async congTokenNgay(ngay, inputTokens, outputTokens) {
      await pool.query(
        `INSERT INTO ai_su_dung (ngay, input_tokens, output_tokens) VALUES ($1, $2, $3)
         ON CONFLICT (ngay) DO UPDATE SET
           input_tokens = ai_su_dung.input_tokens + EXCLUDED.input_tokens,
           output_tokens = ai_su_dung.output_tokens + EXCLUDED.output_tokens`,
        [ngay, inputTokens, outputTokens],
      )
    },
    async taoTask(t) {
      await chenTask(pool, t)
    },
    async taoTaskTrongTranNgay(t, gioiHan) {
      const client = await pool.connect()
      try {
        await client.query('BEGIN')
        // Đếm rồi chèn là hai câu lệnh: hai transaction READ COMMITTED cùng thấy
        // N-1 sẽ cùng chèn. Advisory lock theo username xếp hàng các lượt của CÙNG
        // user; user khác không chờ nhau.
        await client.query(SQL_KHOA_TASK_NGAY, [khoaTaskNgay(t.username)])
        if (await demTaskWorker24h(client, t.username) >= gioiHan) {
          await client.query('ROLLBACK')
          client.release()
          return false
        }
        await chenTask(client, t)
        await client.query('COMMIT')
        client.release()
        return true
      } catch (err) {
        await rollbackVaNha(client)
        throw err
      }
    },
    async layTasksCho(username) {
      const res = await pool.query<AgentTaskDbRow>(
        `SELECT id, page_id, prompt, loai, trang_thai, loi, created_at, du_lieu, bang_hash FROM agent_tasks
         WHERE username = $1 AND trang_thai = 'cho' ORDER BY created_at`,
        [username],
      )
      return res.rows.map(mapAgentTask)
    },
    async layTasksChoMoiChu() {
      const res = await pool.query<AgentTaskDbRow>(
        `SELECT id, page_id, prompt, loai, trang_thai, loi, created_at, du_lieu, bang_hash FROM agent_tasks
         WHERE trang_thai = 'cho' ORDER BY created_at`,
      )
      return res.rows.map(mapAgentTask)
    },
    async layChuTask(id) {
      const res = await pool.query<{ username: string; trang_thai: AgentTask['trangThai'] }>(
        'SELECT username, trang_thai FROM agent_tasks WHERE id = $1',
        [id],
      )
      return res.rows[0] ? { username: res.rows[0].username, trangThai: res.rows[0].trang_thai } : null
    },
    async demTaskWorker24h(username) {
      // dung_lai_tu IS NULL: lượt dùng lại kho lồng tiếng không tốn worker nên không tính vào trần.
      return demTaskWorker24h(pool, username)
    },
    async layTasksTheoTrang(username, pageId) {
      // Không có index theo page_id: quét theo username (index (username, trang_thai) chỉ dùng được cột đầu) rồi lọc page_id — bảng task của một user nhỏ, đủ.
      // KHÔNG SELECT prompt: đường chip không cần và mỗi lượt poll sẽ kéo
      // ~480 KB rác.
      const res = await pool.query<AgentTaskGonDbRow>(
        `SELECT id, page_id, loai, trang_thai, loi, created_at FROM agent_tasks
         WHERE username = $1 AND page_id = $2 ORDER BY created_at DESC LIMIT 20`,
        [username, pageId],
      )
      return res.rows.map(mapAgentTaskGon)
    },
    async layTask(username, id) {
      const res = await pool.query<AgentTaskDbRow>(
        `SELECT id, page_id, prompt, loai, trang_thai, loi, created_at, du_lieu, bang_hash, ket_qua_tam FROM agent_tasks
         WHERE username = $1 AND id = $2`,
        [username, id],
      )
      return res.rows[0] ? mapAgentTask(res.rows[0]) : null
    },
    async nhanTask(username, id) {
      const res = await pool.query(
        `UPDATE agent_tasks SET trang_thai = 'dang_chay', claimed_at = now()
         WHERE username = $1 AND id = $2 AND trang_thai = 'cho'`,
        [username, id],
      )
      return res.rowCount === 1
    },
    async doiTrangThaiTask(username, id, chuyen) {
      // Đọc `loi` qua `den === 'loi'` chứ không phải `'loi' in chuyen`: toán
      // tử `in` cũng nhận thuộc tính trên prototype chain, còn narrow theo
      // discriminant thì không có cửa đó.
      const loi = chuyen.den === 'loi' ? chuyen.loi : null
      const loiHienTai = chuyen.tu === 'loi' ? chuyen.loiHienTai : null
      const res = await pool.query(
        `UPDATE agent_tasks SET trang_thai = $4, loi = $5, done_at = now(), ket_qua_tam = NULL
         WHERE username = $1 AND id = $2 AND trang_thai = $3
           AND ($6::text IS NULL OR loi = $6)`,
        [username, id, chuyen.tu, chuyen.den, loi, loiHienTai],
      )
      return res.rowCount === 1
    },
    async quetTaskTreo(phutDangChay, phutCho, phutDangChayTheoLoai = {}) {
      // `$2::jsonb ->> loai` yields the per-type TTL or NULL; COALESCE falls back to the default.
      const resDangChay = await pool.query(
        `UPDATE agent_tasks SET trang_thai = 'loi', loi = $3, done_at = now(), ket_qua_tam = NULL
         WHERE trang_thai = 'dang_chay'
           AND claimed_at < now() - make_interval(mins => COALESCE(($2::jsonb ->> loai)::int, $1))`,
        [phutDangChay, JSON.stringify(phutDangChayTheoLoai), LOI_QUET_TREO],
      )
      const resCho = await pool.query(
        `UPDATE agent_tasks SET trang_thai = 'loi', loi = $2, done_at = now()
         WHERE trang_thai = 'cho' AND created_at < now() - make_interval(mins => $1)`,
        [phutCho, LOI_CHUA_NHAN],
      )
      return (resDangChay.rowCount ?? 0) + (resCho.rowCount ?? 0)
    },
    async ghiKetQuaTam(username, id, manifest, cu) {
      // jsonb equality, not text: `cu` comes back from `layTask` re-serialised.
      const res = await pool.query(
        `UPDATE agent_tasks SET ket_qua_tam = $3::jsonb
         WHERE username = $1 AND id = $2 AND trang_thai = 'dang_chay' AND loai = 'long_tieng'
           AND ket_qua_tam IS NOT DISTINCT FROM $4::jsonb`,
        [username, id, JSON.stringify(manifest), cu === null ? null : JSON.stringify(cu)],
      )
      return res.rowCount === 1
    },
    async layTasksChoGuiWebhook(gioiHan) {
      const res = await pool.query<TaskWebhookDbRow>(
        `SELECT ${COT_TASK_WEBHOOK} FROM agent_tasks WHERE ${LOC_TASK_WEBHOOK} ORDER BY created_at LIMIT $1`,
        [gioiHan],
      )
      return res.rows.map(mapTaskWebhook)
    },
    async layTaskChoGuiWebhook(id) {
      const res = await pool.query<TaskWebhookDbRow>(
        `SELECT ${COT_TASK_WEBHOOK} FROM agent_tasks WHERE id = $1 AND ${LOC_TASK_WEBHOOK}`,
        [id],
      )
      return res.rows[0] ? mapTaskWebhook(res.rows[0]) : null
    },
    async nhanLuotWebhook(id, lanThuCu, kyLuc) {
      const res = await pool.query(
        `UPDATE agent_tasks SET webhook_lan_thu = webhook_lan_thu + 1, webhook_ky_luc = $3
         WHERE id = $1 AND webhook_lan_thu = $2 AND ${LOC_TASK_WEBHOOK}`,
        [id, lanThuCu, kyLuc],
      )
      return res.rowCount === 1
    },
    async ghiKetQuaWebhook(id, kq) {
      await pool.query(
        `UPDATE agent_tasks SET webhook_gui_luc = CASE WHEN $2::boolean THEN now() ELSE webhook_gui_luc END, webhook_loi = $3
         WHERE id = $1`,
        [id, kq.daGui, kq.loi],
      )
    },
  }
}
