import type pg from 'pg'
import { GIA_HAN_DUYET_MS, type Db, type VaiTro } from './kieu.js'

export function taoDbXacThuc(pool: pg.Pool): Pick<
  Db,
  | 'hasApiKey'
  | 'insertApiKey'
  | 'listApiKeys'
  | 'deleteApiKey'
  | 'upsertNguoiDung'
  | 'docNguoiDung'
  | 'ghiJti'
  | 'donJtiHetHan'
  | 'taoThietBiCho'
  | 'docThietBiCho'
  | 'duyetThietBiCho'
  | 'layKeyThietBiCho'
  | 'donThietBiChoHetHan'
> {
  return {
    async hasApiKey(username, hash) {
      const res = await pool.query('SELECT 1 FROM api_keys WHERE username = $1 AND hash = $2', [username, hash])
      return res.rowCount !== null && res.rowCount > 0
    },
    async insertApiKey(username, id, hash, label, createdAt) {
      await pool.query(
        'INSERT INTO api_keys (username, id, hash, label, created_at) VALUES ($1, $2, $3, $4, $5)',
        [username, id, hash, label, createdAt],
      )
    },
    async listApiKeys(username) {
      const res = await pool.query<{ id: string; label: string; created_at: Date }>(
        'SELECT id, label, created_at FROM api_keys WHERE username = $1 ORDER BY created_at',
        [username],
      )
      return res.rows.map((r) => ({ id: r.id, label: r.label, createdAt: r.created_at.toISOString() }))
    },
    async deleteApiKey(username, id) {
      const res = await pool.query('DELETE FROM api_keys WHERE username = $1 AND id = $2', [username, id])
      return res.rowCount !== null && res.rowCount > 0
    },
    async upsertNguoiDung(u, now) {
      await pool.query(
        `INSERT INTO nguoi_dung (id, email, role, tao_luc, dang_nhap_cuoi) VALUES ($1, $2, $3, $4, $4)
         ON CONFLICT (id) DO UPDATE SET
           email = EXCLUDED.email, role = EXCLUDED.role, dang_nhap_cuoi = EXCLUDED.dang_nhap_cuoi`,
        [u.id, u.email, u.role, now],
      )
    },
    async docNguoiDung(id) {
      const res = await pool.query<{ id: string; email: string; role: VaiTro; tao_luc: Date; dang_nhap_cuoi: Date }>(
        'SELECT id, email, role, tao_luc, dang_nhap_cuoi FROM nguoi_dung WHERE id = $1',
        [id],
      )
      const r = res.rows[0]
      return r === undefined ? null : { id: r.id, email: r.email, role: r.role, taoLuc: r.tao_luc, dangNhapCuoi: r.dang_nhap_cuoi }
    },
    async ghiJti(jti, hetHan) {
      // ON CONFLICT DO NOTHING + rowCount: một câu lệnh, không có cửa sổ đua
      // giữa "kiểm tra" và "ghi" cho hai request dùng cùng token cùng lúc.
      const res = await pool.query('INSERT INTO sso_jti (jti, het_han) VALUES ($1, $2) ON CONFLICT (jti) DO NOTHING', [jti, hetHan])
      return res.rowCount !== null && res.rowCount > 0
    },
    async donJtiHetHan(now) {
      const res = await pool.query('DELETE FROM sso_jti WHERE het_han < $1', [now])
      return res.rowCount ?? 0
    },
    async taoThietBiCho(r) {
      await pool.query(
        'INSERT INTO thiet_bi_cho (device_hash, user_code, hostname, tao_luc, het_han) VALUES ($1, $2, $3, $4, $5)',
        [r.deviceHash, r.userCode, r.hostname, r.taoLuc, r.hetHan],
      )
    },
    async docThietBiCho(userCode, now) {
      const res = await pool.query<{ device_hash: string; hostname: string; key: string | null; da_giao: boolean }>(
        'SELECT device_hash, hostname, key, da_giao FROM thiet_bi_cho WHERE user_code = $1 AND het_han > $2',
        [userCode, now],
      )
      const r = res.rows[0]
      // A delivered row has key = NULL again; `da_giao` keeps it counted as approved.
      return r === undefined ? null : { deviceHash: r.device_hash, hostname: r.hostname, daDuyet: r.key !== null || r.da_giao }
    },
    async duyetThietBiCho(userCode, key, keyId, owner, label, now) {
      // `key IS NULL AND NOT da_giao` makes approve idempotent-safe: two clicks
      // cannot attach two keys to one device code, and a tombstone is never
      // re-armed. GREATEST keeps the grace from ever shortening a row's life.
      const res = await pool.query(
        `UPDATE thiet_bi_cho
         SET key = $2, key_id = $3, key_owner = $4, label = $5,
             het_han = GREATEST(het_han, $6::timestamptz + $7::float8 * interval '1 millisecond')
         WHERE user_code = $1 AND het_han > $6 AND key IS NULL AND NOT da_giao`,
        [userCode, key, keyId, owner, label, now, GIA_HAN_DUYET_MS],
      )
      return res.rowCount !== null && res.rowCount > 0
    },
    async layKeyThietBiCho(deviceHash, now) {
      // RETURNING sees post-UPDATE values, so the old key comes out of the CTE.
      // FOR UPDATE makes two concurrent polls serialise: the second re-evaluates
      // `key IS NOT NULL` on the committed row and gets nothing.
      const lay = await pool.query<{ key: string; label: string; key_id: string }>(
        `WITH cu AS (
           SELECT key, label, key_id FROM thiet_bi_cho
           WHERE device_hash = $1 AND het_han > $2 AND key IS NOT NULL FOR UPDATE
         )
         UPDATE thiet_bi_cho t SET key = NULL, da_giao = true FROM cu WHERE t.device_hash = $1
         RETURNING cu.key, cu.label, cu.key_id`,
        [deviceHash, now],
      )
      const r = lay.rows[0]
      if (r !== undefined) return { trangThai: 'san_sang', key: r.key, label: r.label, id: r.key_id }
      const con = await pool.query<{ da_giao: boolean; label: string | null }>(
        'SELECT da_giao, label FROM thiet_bi_cho WHERE device_hash = $1 AND het_han > $2',
        [deviceHash, now],
      )
      const c = con.rows[0]
      if (c === undefined) return { trangThai: 'khong-thay' }
      return c.da_giao ? { trangThai: 'da-giao', label: c.label ?? '' } : { trangThai: 'cho' }
    },
    async donThietBiChoHetHan(now) {
      // RETURNING carries key_id/key_owner/da_giao of every row this sweep is
      // about to drop — cheaper than a second SELECT and race-free (same
      // statement decides which rows are "expired now").
      const res = await pool.query<{ key_id: string | null; key_owner: string | null; da_giao: boolean }>(
        'DELETE FROM thiet_bi_cho WHERE het_han <= $1 RETURNING key_id, key_owner, da_giao',
        [now],
      )
      // Only `key_id IS NOT NULL AND NOT da_giao`: approved but never polled —
      // the key exists in api_keys and nobody has it. A delivered key
      // (`da_giao`) is excluded even though key_id is still set on that row
      // (kept for audit) — it lives on a real machine now.
      const moCoi = res.rows.filter((r) => r.key_id !== null && !r.da_giao)
      for (const r of moCoi) {
        await pool.query('DELETE FROM api_keys WHERE username = $1 AND id = $2', [r.key_owner, r.key_id])
      }
      if (moCoi.length > 0) {
        console.log(`[device] Thu hồi ${moCoi.length} key mồ côi (duyệt nhưng chưa từng poll) khi dọn mã thiết bị hết hạn.`)
      }
      return res.rowCount ?? 0
    },
  }
}
