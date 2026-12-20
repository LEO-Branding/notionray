import type pg from 'pg'
import type { AgentTask, AgentTaskGon, AgentTaskGonChung, CauHoiSnapshot, CheDoLink, DuLieuTask, PhamVi, PublicLinkRow, TaskWebhook, TrangPhanHoi, TuyChonTrangPhanHoi } from './kieu.js'

export interface PublicLinkDbRow {
  slug: string
  doc_name: string
  title: string
  icon: string | null
  created_at: Date
  che_do: string
  yeu_cau_danh_tinh: boolean
  dong_nhan: boolean
  thong_bao: boolean
  pham_vi: string
}

/** Giá trị lạ trong DB (không thể qua route) rơi về 'trang' — fail-closed về phía "trang thường". Dùng chung cho mọi SELECT có `che_do`. */
export const cheDoTuHang = (v: string): CheDoLink => (v === 'form' ? 'form' : 'trang')

export const mapPublicLink = (r: PublicLinkDbRow): PublicLinkRow => ({
  slug: r.slug,
  docName: r.doc_name,
  title: r.title,
  icon: r.icon,
  createdAt: r.created_at.toISOString(),
  cheDo: cheDoTuHang(r.che_do),
  yeuCauDanhTinh: r.yeu_cau_danh_tinh,
  dongNhan: r.dong_nhan,
  thongBao: r.thong_bao,
  // Fail-CLOSED, NGƯỢC với `cheDo` ở trên: giá trị lạ → 'dich_danh' — thà chặn nhầm một trang hơn mở nhầm một trang riêng.
  phamVi: r.pham_vi === 'cong_khai' ? 'cong_khai' : 'dich_danh',
})

export interface PhanHoiDbRow {
  id: string
  doc_name: string
  ten: string | null
  email: string | null
  cau_hoi: CauHoiSnapshot[]
  tra_loi: Record<string, string[]>
  nop_luc: Date
  nguoi_dung_id: string | null
  pham_vi_luc_nop: string
}

/**
 * F2: fail-CLOSED, NGƯỢC hướng với `mapPublicLink.cheDo`/`phamVi` — giá trị lạ
 * (hoặc `cong_khai` thật) → 'cong_khai': một nhãn "(xác minh)" không bao giờ
 * được phép khẳng định điều nó không chứng minh được (cong_khai + Bearer vẫn
 * là email TỰ KHAI, xem `formPhanHoi.ts` nhánh `nguoiNop`).
 */
export const phamViLucNopTuHang = (v: string): PhamVi => (v === 'dich_danh' ? 'dich_danh' : 'cong_khai')
// KHÔNG thêm `nop_luc_tho` vào `PhanHoiDbRow`: SELECT của `readPhanHoi` không
// có cột đó, kiểu sẽ nói dối. Khai riêng cho hai hàm list phân trang.
export type PhanHoiDbRowTrang = PhanHoiDbRow & { nop_luc_tho: string }

/**
 * Dạng UTC CỐ ĐỊNH của `nop_luc`, không đi qua `::text` (phụ thuộc DateStyle
 * của session — mặc định `ISO, MDY` thì ra `2026-09-13 10:00:00.123456+00`,
 * nhưng đổi DateStyle session (vd `Postgres, MDY`) ra `Sun Sep 13 …` thì
 * `NOP_LUC_THO_RE` ở formPhanHoi.ts từ chối cursor do chính server phát ra).
 * Giữ nguyên micro giây (`.US`); `$3::timestamptz` ở dưới parse lại được.
 */
export const NOP_LUC_THO_SQL = `to_char(nop_luc AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`

/**
 * WHERE/ORDER/LIMIT chung cho hai bản list, trả SQL và tham số CÙNG MỘT chỗ để
 * chỉ số `$n` không phải khớp tay giữa hai hàm. So tuple
 * `(nop_luc, id) < ($3, $4)` khớp index `(owner, doc_name, nop_luc DESC)`;
 * LIMIT gioiHan + 1 để biết còn trang sau mà không đếm lại. `::timestamptz`
 * nhận nguyên chuỗi `nop_luc_tho` Postgres đã trả — không đi qua Date của JS
 * (mất micro giây).
 *
 * `gioiHan` phải là số nguyên ≥ 1: 0 trả trang rỗng kèm `tiep: null` (nói dối
 * "hết"), âm thì Postgres ném lỗi LIMIT khó hiểu — route đã kẹp 1..200, đây là
 * hàng rào cho người gọi tiếp theo.
 */
export function dieuKienTrang(owner: string, docName: string, t: TuyChonTrangPhanHoi): { sql: string; gia: unknown[] } {
  if (!Number.isInteger(t.gioiHan) || t.gioiHan < 1) throw new RangeError(`gioiHan phải là số nguyên ≥ 1, nhận ${t.gioiHan}`)
  const gia: unknown[] = [owner, docName]
  let sau = ''
  if (t.sau !== null) {
    gia.push(t.sau.nopLucTho, t.sau.id)
    sau = `AND (nop_luc, id) < ($${gia.length - 1}::timestamptz, $${gia.length})`
  }
  gia.push(t.gioiHan + 1)
  return { sql: `WHERE owner = $1 AND doc_name = $2 ${sau} ORDER BY nop_luc DESC, id DESC LIMIT $${gia.length}`, gia }
}
export function catTrang<R extends { id: string; nop_luc_tho: string }, T>(rows: R[], t: TuyChonTrangPhanHoi, map: (r: R) => T): TrangPhanHoi<T> {
  const conNua = rows.length > t.gioiHan
  const trang = conNua ? rows.slice(0, t.gioiHan) : rows
  const cuoi = trang[trang.length - 1]
  return { phanHoi: trang.map(map), tiep: conNua && cuoi !== undefined ? { nopLucTho: cuoi.nop_luc_tho, id: cuoi.id } : null }
}

export interface AgentTaskGonDbRow {
  id: string
  page_id: string
  loai: string
  trang_thai: 'cho' | 'dang_chay' | 'xong' | 'loi'
  loi: string | null
  created_at: Date
}
export interface AgentTaskDbRow extends AgentTaskGonDbRow {
  prompt: string
  du_lieu: DuLieuTask | null
  bang_hash: string | null
  /** Absent from `layTasksCho`, which only returns `cho` rows. */
  ket_qua_tam?: unknown | null
}

/** Thông báo thay thế khi hàng ở trạng thái 'loi' mà cột `loi` rỗng. Không
 *  nhánh nào của code hiện tại tạo ra hàng như vậy (sửa tay trong DB, hoặc bản
 *  server cũ hơn thì có), nhưng kiểu `AgentTask` đã hứa là luôn có thông báo. */
export const LOI_KHONG_RO = 'không rõ'

/**
 * Ranh giới DUY NHẤT giữa hàng thô Postgres và `AgentTaskGon` — và vì thế là
 * nơi duy nhất ép được invariant của union: 'loi' thì luôn có thông báo, trạng
 * thái khác thì `loi` luôn null (cột còn sót giá trị cũng bỏ, vì ở trạng thái
 * đó nó không có nghĩa gì).
 */
export const mapAgentTaskGon = (r: AgentTaskGonDbRow): AgentTaskGon => {
  const chung: AgentTaskGonChung = {
    id: r.id,
    loai: r.loai,
    pageId: r.page_id,
    createdAt: r.created_at.toISOString(),
  }
  return r.trang_thai === 'loi'
    ? { ...chung, trangThai: 'loi', loi: r.loi !== null && r.loi !== '' ? r.loi : LOI_KHONG_RO }
    : { ...chung, trangThai: r.trang_thai, loi: null }
}
export interface TaskWebhookDbRow {
  id: string
  username: string
  loai: string
  page_id: string
  prompt: string
  created_at: Date
  webhook_lan_thu: number
  /** node-postgres returns `bigint` as a string. */
  webhook_ky_luc: string | null
}
export const mapTaskWebhook = (r: TaskWebhookDbRow): TaskWebhook => ({
  id: r.id, username: r.username, loai: r.loai, pageId: r.page_id, prompt: r.prompt,
  createdAt: r.created_at.toISOString(), lanThu: r.webhook_lan_thu,
  kyLuc: r.webhook_ky_luc === null ? null : Number(r.webhook_ky_luc),
})
export const COT_TASK_WEBHOOK = 'id, username, loai, page_id, prompt, created_at, webhook_lan_thu, webhook_ky_luc'
export const LOC_TASK_WEBHOOK = "loai = 'viet_bai' AND trang_thai = 'cho' AND webhook_gui_luc IS NULL"

export const mapAgentTask = (r: AgentTaskDbRow): AgentTask => ({
  ...mapAgentTaskGon(r), prompt: r.prompt, duLieu: r.du_lieu ?? null, bangHash: r.bang_hash ?? null,
  ketQuaTam: r.ket_qua_tam ?? null,
})

/**
 * ROLLBACK một transaction đã lỗi rồi nhả `client` về pool — dùng bởi MỌI hàm
 * transaction trong file này (grep `ROLLBACK`). Nếu chính ROLLBACK
 * cũng ném (kết nối đã chết giữa chừng — VPS/DB rớt mạng), nhả kèm lỗi đó
 * (`client.release(err)`) để `pg` LOẠI BỎ kết nối hỏng khỏi pool thay vì tái
 * dùng nó cho request kế tiếp; không nhả kèm lỗi thì `pg` coi connection còn
 * tốt và phát nó lại, request sau dính transaction dở/kết nối chết.
 *
 * KHÔNG tự ném lại lỗi của transaction gốc — nơi gọi giữ nguyên
 * `catch (err) { await rollbackVaNha(client); throw err }` (hoặc dịch `err`
 * sang giá trị khác như `insertPhanHoi` làm với lock_timeout) để lỗi ROLLBACK
 * không che mất lỗi gốc.
 */
export async function rollbackVaNha(client: pg.PoolClient): Promise<void> {
  try {
    await client.query('ROLLBACK')
    client.release()
  } catch (rollbackErr) {
    client.release(rollbackErr instanceof Error ? rollbackErr : new Error(String(rollbackErr)))
  }
}

/** `<owner>/page:<id>` → { owner, pageId }; anything else (workspace, malformed) → null.
 *  Deliberately a 5-line local copy of the `page:` half of `collab.parseDocumentName`:
 *  importing collab.js here would pull Hocuspocus into seed/backfill/tests. */
export function docIdTrang(name: string): { owner: string; pageId: string } | null {
  const m = /^([^/]+)\/page:([A-Za-z0-9_-]{1,64})$/.exec(name)
  return m === null ? null : { owner: m[1], pageId: m[2] }
}
