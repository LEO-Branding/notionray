import type { GiongLocal } from '../giongLocal.js'

export interface DocumentStore {
  fetchDocument(name: string): Promise<Uint8Array | null>
  storeDocument(name: string, data: Uint8Array): Promise<void>
}
export interface KeyRow {
  id: string
  label: string
  createdAt: string
}
export interface ThietBiChoMoi { deviceHash: string; userCode: string; hostname: string; taoLuc: Date; hetHan: Date }
export type KetQuaLayKeyThietBi =
  | { trangThai: 'cho' }
  /** `id` is the api_keys id, so the receiving client can revoke this key itself. */
  | { trangThai: 'san_sang'; key: string; label: string; id: string }
  /** The key already left in an earlier poll whose response never reached the CLI; `label` names it so the user can revoke it. */
  | { trangThai: 'da-giao'; label: string }
  | { trangThai: 'khong-thay' }
/**
 * Approve pushes `het_han` to at least now + this: approving at T+599 s with
 * the CLI polling at T+601 s would otherwise turn a browser "đã cấp" into a
 * CLI 404 and an orphan key. The CLI keeps polling until `hetHanSauMs` + this
 * for the same reason.
 */
export const GIA_HAN_DUYET_MS = 60_000
export type VaiTro = 'admin' | 'user'
export interface NguoiDungRow {
  id: string
  email: string
  role: VaiTro
  taoLuc: Date
  dangNhapCuoi: Date
}
export interface DocumentRow {
  name: string
  updatedAt: Date
}
export interface SnapshotSlot {
  kind: 'hourly' | 'daily'
  name: string
}
export interface SnapshotDocInfo {
  docName: string
  bytes: number
  /**
   * Thời điểm CHỤP THẬT. Với slot 'daily' đây là lần chụp ĐẦU TIÊN trong ngày
   * (insert dùng ON CONFLICT DO NOTHING), không phải cuối ngày — người khôi
   * phục cần con số này để biết mình đang lấy về trạng thái lúc nào.
   */
  takenAt: string
}
/** Một bản chụp của MỘT tài liệu — dùng cho UI lịch sử phiên bản theo trang. */
export interface MocSnapshot {
  kind: 'hourly' | 'daily'
  name: string
  /** ISO. Với 'daily' là lần chụp ĐẦU TIÊN trong ngày (xem SnapshotDocInfo.takenAt). */
  takenAt: string
  bytes: number
  /** md5(data) hex — UI gộp các mốc liên tiếp có cùng hash thành một dòng. */
  hash: string
}
export interface StoredFile {
  mime: string
  name: string
  data: Uint8Array
}
/** Một ref `/xong`, quét trang, hay backfill muốn gắn vào `file_refs`. */
export interface FileRefMoi {
  fileId: string
  owner: string
  pageId: string
  videoId: string | null
  giong: string | null
  taskId: string | null
  nguon: 'xong' | 'quet' | 'backfill'
}
/** Một dòng "quản lý audio" — file kèm mọi trang đang tham chiếu nó. */
export interface FileAudioRow {
  id: string
  name: string
  mime: string
  size: number
  sha256: string | null
  createdAt: Date
  lastSeenAt: Date
  refs: { pageId: string; videoId: string | null; giong: string | null }[]
}
/** Một dòng `documents` kèm blob — dùng bởi backfill quét theo mẫu tên + mốc. */
export interface DocumentDataRow {
  name: string
  data: Uint8Array
  updatedAt: Date
}
export type CheDoLink = 'trang' | 'form'

/** F2: phạm vi của MỘT link — `cong_khai` = ai có link; `dich_danh` = chỉ email được mời (+ chủ). */
export type PhamVi = 'cong_khai' | 'dich_danh'

/**
 * Một dòng của panel "Form" (F3). `slug`/`cheDo`/`createdAt` null = doc chỉ còn
 * phản hồi, link đã thu hồi. Suy từ `PublicLinkRow` để trường mới
 * của link tự đỏ ở `listForms()` thay vì âm thầm vắng mặt trong `GET /api/form`.
 */
export type FormRow = Omit<PublicLinkRow, 'slug' | 'createdAt' | 'cheDo'> & {
  slug: string | null
  createdAt: string | null
  cheDo: CheDoLink | null
  soPhanHoi: number
}

export interface PublicLinkRow {
  slug: string
  docName: string
  title: string
  icon: string | null
  createdAt: string
  /** F1: 'form' = trang được phát hành làm form, KHÔNG suy cây con. */
  cheDo: CheDoLink
  yeuCauDanhTinh: boolean
  dongNhan: boolean
  thongBao: boolean
  phamVi: PhamVi
}

export interface CauHinhLinkPatch {
  /** title/icon ghi đè CẢ HAI khi có mặt — đi cùng câu UPDATE với cấu hình để PATCH nguyên tử. */
  meta?: { title: string; icon: string | null }
  cheDo?: CheDoLink
  yeuCauDanhTinh?: boolean
  dongNhan?: boolean
  thongBao?: boolean
  phamVi?: PhamVi
}

/** Một dòng "Được chia sẻ với tôi" (F2) — `chuEmail` null khi chủ là namespace cũ không có hàng `nguoi_dung`. */
export interface ChiaSeVoiToiRow {
  slug: string
  docName: string
  title: string
  icon: string | null
  cheDo: CheDoLink
  chuEmail: string | null
}

/** Số người điền liệt kê trong một tin Telegram — phần dư gom thành "+k người khác". */
export const SO_NGUOI_TRONG_TIN = 5

/** Một form cần gửi tin Telegram ở lượt quét này. */
export interface ThongBaoCho {
  docName: string
  title: string
  owner: string
  chatId: string
  so: number
  nguoi: { ten: string | null; email: string | null }[]
  /**
   * `nop_luc` THÔ (to_char micro giây) của phản hồi mới nhất — job ghi ngược
   * vào `thong_bao_gui_luc` khi gửi xong. KHÔNG phải Date: pg cắt về mili
   * giây ở cả hai chiều, mốc `.123456` thành `.123` → `nop_luc > mốc` khớp lại
   * đúng dòng vừa gửi → tin lặp mỗi phút.
   */
  mocMoiTho: string
}

/** Snapshot một câu hỏi lúc nộp — chép từ `FormQuestionModel` phía client, bỏ `answer`/`note`. */
export interface CauHoiSnapshot {
  blockId: string
  key: string
  prompt: string
  kind: 'single' | 'multi' | 'text' | 'select' | 'number' | 'date' | 'scale' | 'check'
  options: { id: string; label: string }[]
  unit: string
  scaleMax: number
  /** F3: server ép lúc nộp (`thieu-bat-buoc`). Hàng cũ trong DB THIẾU trường này — client đọc `undefined` là false. */
  batBuoc: boolean
}

/**
 * Hậu tố `Server`: client có `PhanHoiGon` riêng ở
 * `src/share/formPhanHoiApi.ts` với `nguoiDungId`/`phamViLucNop` TUỲ CHỌN (server
 * cũ không trả) — hai kiểu KHÔNG liên hệ tĩnh, trùng tên chỉ khiến tưởng nhầm.
 */
export interface PhanHoiGonServer {
  id: string
  ten: string | null
  email: string | null
  nopLuc: string
  /** F2: user SSO đã nộp (dich_danh, hoặc cong_khai có Bearer). null = khách vãng lai / hàng cũ. */
  nguoiDungId: string | null
  /** F2: phạm vi link LÚC NỘP (snapshot). "(xác minh)" chỉ có nghĩa khi 'dich_danh' — cong_khai + Bearer vẫn là email tự khai. */
  phamViLucNop: PhamVi
}

export interface PhanHoiRow extends PhanHoiGonServer {
  docName: string
  cauHoi: CauHoiSnapshot[]
  traLoi: Record<string, string[]>
}

/** Cursor phân trang phản hồi — `nopLucTho` là `nop_luc::text` THÔ của Postgres (giữ micro giây). */
export interface CursorPhanHoi { nopLucTho: string; id: string }
export interface TuyChonTrangPhanHoi { gioiHan: number; sau: CursorPhanHoi | null }
export interface TrangPhanHoi<T> { phanHoi: T[]; tiep: CursorPhanHoi | null }
export type TrangThaiTask = 'cho' | 'dang_chay' | 'xong' | 'loi'
/** Phần không phụ thuộc trạng thái của một task, KHÔNG có `prompt`. */
export interface AgentTaskGonChung {
  id: string
  loai: string
  pageId: string
  createdAt: string
}
/**
 * Task KHÔNG mang `prompt` — hình dạng cho đường chip (`GET /api/ai/tasks`,
 * poll 10 giây): `prompt` tới 24.000 ký tự × 20 hàng là ~480 KB rác mỗi lượt
 * poll nếu SELECT rồi vứt.
 *
 * Ở dạng union theo `trangThai`: `loi` chỉ TỒN TẠI (và luôn khác null) ở
 * nhánh `'loi'`.
 *
 * Nếu `loi: string | null` cho mọi trạng thái thì mỗi nơi tiêu thụ phải tự
 * chống null lấy — `src/ai/guiTaskNen.ts` viết `kq.loi ?? 'không rõ'` — và
 * không gì bắt được nơi thứ hai quên làm vậy. Với union, `if (t.trangThai ===
 * 'loi')` là đủ để `t.loi` thành `string`.
 *
 * Nơi DUY NHẤT dựng giá trị này từ hàng Postgres là `mapAgentTaskGon`, nên đó
 * cũng là nơi duy nhất phải giữ lời hứa trên.
 */
export type AgentTaskGon =
  | (AgentTaskGonChung & { trangThai: 'cho' | 'dang_chay' | 'xong'; loi: null })
  | (AgentTaskGonChung & { trangThai: 'loi'; loi: string })
/** Per-type payload of a task. `viet_bai` has none. */
export type DuLieuTask = Record<string, unknown>
/** Task đầy đủ cho worker (`layTasksCho`, `layTask`): thêm `prompt`.
 *  Giữ docstring cũ về bất biến `loi` — nay bất biến sống ở `mapAgentTaskGon`. */
export type AgentTask = AgentTaskGon & {
  prompt: string
  duLieu: DuLieuTask | null
  /** Subtitle-table fingerprint taken at task creation (`bamBang`);
   *  null for other task types, a page without a table, and tasks created before it. */
  bangHash: string | null
  /** Growing partial manifest a long_tieng worker posts while it runs; null otherwise.
   *  Cleared on every exit from `dang_chay` so the final manifest is the only truth. */
  ketQuaTam: unknown | null
}

export interface TaskMoi {
  id: string; username: string; loai: string; pageId: string; prompt: string; duLieu?: DuLieuTask | null
  trangThai?: 'cho' | 'dang_chay'; bangHash?: string | null; dungLaiTu?: string | null
}

/**
 * Chuyển trạng thái HỢP LỆ của hàng đợi. Gói `tu`/`den`/`loi` vào một union
 * thay vì ba tham số rời: dạng cũ `doiTrangThaiTask(u, id, 'xong', 'cho',
 * null)` biên dịch sạch dù không có đường nào trong hàng đợi đi ngược như vậy.
 *
 * `xong → loi` KHÔNG phải nhầm lẫn: `/xong` đổi trạng thái atomic TRƯỚC khi
 * append (chống gọi trùng), nên khi append hỏng phải có đường lùi lại.
 *
 * `loi → xong` chỉ đi khi cột `loi` đang ĐÚNG bằng `loiHienTai`: đường này
 * dành cho task bị job quét treo gán lỗi theo TTL (một phỏng đoán) mà worker
 * vẫn về đích sau đó. Lỗi do chính worker báo qua `/loi` không được lật lại.
 */
export type ChuyenTrangThaiTask =
  | { tu: 'cho'; den: 'dang_chay' }
  | { tu: 'cho'; den: 'loi'; loi: string }
  | { tu: 'dang_chay'; den: 'xong' }
  | { tu: 'dang_chay'; den: 'loi'; loi: string }
  | { tu: 'xong'; den: 'loi'; loi: string }
  | { tu: 'loi'; den: 'xong'; loiHienTai: string }

/** A `viet_bai` task still waiting to be pushed to the workflow worker, with its webhook bookkeeping. */
export interface TaskWebhook {
  id: string
  username: string
  loai: string
  pageId: string
  prompt: string
  /** ISO string, read back from Postgres so every attempt signs the same body. */
  createdAt: string
  /** Attempts made so far (`webhook_lan_thu`). */
  lanThu: number
  /** Unix seconds signed by the current delivery window (`webhook_ky_luc`), `null` before the first attempt. */
  kyLuc: number | null
}

/** Chuỗi `loi` job quét gán cho task `dang_chay` quá TTL — `/xong` tới muộn được phép lật lại đúng chuỗi này. */
export const LOI_QUET_TREO = 'Worker không phản hồi'
/** Chuỗi `loi` job quét gán cho task `cho` quá TTL. */
export const LOI_CHUA_NHAN = 'Chưa có worker nhận việc'
/**
 * Every string the sweeper ever wrote for a stale `dang_chay`: rows flipped
 * before the messages became worker-neutral still carry the Flywheel text, and `/xong`
 * must keep reviving them.
 */
export const LOI_QUET_TREO_CHAP_NHAN: readonly string[] = [LOI_QUET_TREO, 'Flywheel không phản hồi']
/**
 * Whether the worker may still act for a task (`?taskId=` on uploads and page
 * reads): a sweeper flip is only a guess from elapsed time and `/xong` still
 * revives it, so refusing here would drop a long dub that is about to finish.
 */
export function workerConLamDuoc(task: Pick<AgentTask, 'trangThai' | 'loi'>): boolean {
  return task.trangThai === 'dang_chay' || (task.trangThai === 'loi' && task.loi !== null && LOI_QUET_TREO_CHAP_NHAN.includes(task.loi))
}
export interface DemoRow {
  id: string
  owner: string
  pageId: string
  videoId: string
  thuTu: number
}

export interface Db extends DocumentStore {
  /**
   * Mốc sửa đổi của một document, KHÔNG kéo theo blob.
   *
   * Tồn tại để `docCay` biết bản cây đã cache còn dùng được không mà không phải
   * tải cả workspace doc (có thể vài MB) qua dây rồi decode lại mỗi request.
   *
   * Cố ý đặt ở `Db` chứ KHÔNG ở `DocumentStore`: `DocumentStore` là bề mặt hẹp
   * mà tầng collab (và các fake store trong test phía client) implement — chúng
   * chỉ cần đọc/ghi blob, bắt chúng biết tới `updated_at` là nới bề mặt vô cớ.
   */
  fetchDocumentUpdatedAt(name: string): Promise<Date | null>
  /**
   * Mốc sửa đổi của NHIỀU document trong một truy vấn (`WHERE name = ANY($1)`)
   * — gộp N lời gọi `fetchDocumentUpdatedAt` tuần tự của tìm toàn văn (`timToanVan.ts`)
   * thành một round-trip Postgres mỗi request thay vì một cho mỗi trang. `names` rỗng → trả Map rỗng, KHÔNG query (tránh `= ANY('{}')`
   * đi vào Postgres vô ích). Tên vắng trong kết quả nghĩa là document đó chưa
   * tồn tại — người gọi tự suy `null` từ việc thiếu khoá trong Map.
   */
  fetchDocumentsUpdatedAt(names: string[]): Promise<Map<string, Date>>
  /** Blob upload của người dùng (ảnh/video/đính kèm) — id là capability token. `sha256` null khi chưa băm (backfill điền sau). */
  insertFile(id: string, owner: string, mime: string, name: string, data: Uint8Array, sha256: string | null): Promise<void>
  readFile(id: string): Promise<StoredFile | null>
  /** Tổng byte đã dùng của owner — cho quota (files.ts). */
  sumFileBytes(owner: string): Promise<number>
  /** Khớp dedupe theo (owner, sha256) — `null` khi chưa có file cùng hash của owner đó. */
  timFileTheoHash(owner: string, sha256: string): Promise<{ id: string; name: string; mime: string; size: number } | null>
  /** Tổng byte TOÀN HỆ THỐNG, không lọc owner — cho quota hệ thống. */
  sumFileBytesToanBo(): Promise<number>
  /**
   * `/xong` phải từ chối manifest trỏ vào file không phải của owner đang gọi —
   * đây là hàng rào duy nhất chặn một task chiếm ref lên file của người khác.
   * Trả về id tồn tại VÀ thuộc owner (tập con của ids truyền vào).
   */
  locFileCuaOwner(owner: string, ids: string[]): Promise<string[]>
  /**
   * Chèn theo (file_id, page_id), `ON CONFLICT DO NOTHING`. Luôn
   * `INSERT … SELECT … FROM files`: một ref có thể trỏ vào file đã bị xoá
   * (trang còn giữ block `dubtrack` mồ côi) — INSERT thẳng sẽ ném lỗi
   * FK, SELECT rỗng thì bỏ qua êm.
   *
   * BẤT BIẾN: hàng ĐÃ CÓ không bao giờ bị ghi đè — `task_id`/`nguon` của nó
   * giữ nguyên. Nhờ đó `xoaFileRefsTheoTask` chỉ bao giờ xoá đúng những hàng
   * CHÍNH task đó chèn ra. Nếu hàm này dời `task_id` sang task mới thì một
   * lượt re-dub trúng dedupe sha256 (cùng file id, cùng trang) rồi `ghiDoc`
   * hỏng sẽ để rollback xoá mất ref hợp lệ — trang vẫn hiện file, nhưng
   * `updated_at` không đổi nên GC tăng dần không bao giờ suy lại ref đó và
   * file chết sau 30 ngày.
   */
  ghiFileRefs(refs: FileRefMoi[]): Promise<void>
  /** Vế undo của `ghiFileRefs`. An toàn nhờ bất biến DO NOTHING ở trên: chỉ
   *  những hàng do CHÍNH task này chèn mới mang `task_id` của nó. */
  xoaFileRefsTheoTask(taskId: string): Promise<void>
  /**
   * GC/backfill đồng bộ toàn bộ ref của một trang với danh sách quét được: xoá
   * ref thừa, chèn ref thiếu (chỉ file còn tồn tại), nhưng KHÔNG đụng ref đã có
   * — `task_id` của nó phải sống sót để `store_failed` còn rollback được.
   */
  dongBoFileRefsCuaTrang(owner: string, pageId: string, refs: FileRefMoi[]): Promise<void>
  /** Giọng TTS local theo thứ tự worker gửi (`thu_tu`). */
  docGiongLocal(): Promise<GiongLocal[]>
  /** Thay TOÀN BỘ danh sách (xoá rồi chèn, một transaction) — không merge. */
  thayGiongLocal(ds: GiongLocal[]): Promise<void>
  coGiongLocal(id: string): Promise<boolean>
  /** Pinned demos by `thu_tu`, then pin time. */
  listDemo(gioiHan: number): Promise<DemoRow[]>
  docDemo(id: string): Promise<DemoRow | null>
  listDemoCuaChu(owner: string): Promise<DemoRow[]>
  /** Idempotent per (owner, pageId): an existing pin keeps its id and its original `videoId` (a re-pin with another `videoId` does not change it) and returns `moi: false`. */
  ghimDemo(r: { id: string; owner: string; pageId: string; videoId: string }): Promise<{ id: string; moi: boolean }>
  /** Only the pin's owner can remove it; false when nothing matched. */
  boGhimDemo(owner: string, id: string): Promise<boolean>
  /**
   * Shared dub store: pages of `owner`, other than `truPageId`,
   * whose refs for (videoId, giong) carry `bangHash` — newest first, at most 3,
   * each with its file ids sorted. Joins `files` on the owner, so a ref to a
   * deleted or foreign file never counts. The caller still checks each page's
   * manifest against these ids before reusing it.
   */
  timNguonDubtrack(owner: string, videoId: string, giong: string, bangHash: string, truPageId: string): Promise<{ pageId: string; fileIds: string[] }[]>
  /**
   * Overwrites `bang_hash` of the refs of one page — an UPDATE, not part of the
   * DO NOTHING writers above, so a re-dub that hits the sha256 dedupe (same file
   * id, same page) cannot keep the hash of the table it was first built from.
   * `null` marks the refs as not shareable.
   */
  datBangHashChoRefs(owner: string, pageId: string, fileIds: string[], bangHash: string | null): Promise<void>
  layMoiFileRefs(): Promise<{ fileId: string; owner: string; pageId: string }[]>
  layFileAudio(owner: string): Promise<FileAudioRow[]>
  layAudioKhongRef(): Promise<{ id: string; owner: string; name: string; size: number }[]>
  /** Trả id đã xoá thật (đã lọc theo owner) — cascade xoá luôn file_refs của chúng. */
  xoaFiles(owner: string, ids: string[]): Promise<string[]>
  danhDauDaThay(fileIds: string[], luc: Date): Promise<void>
  /** GC file audio quá hạn — chỉ `mime LIKE 'audio/%'`: ảnh/video đính kèm khác không tự dọn theo mốc này. */
  xoaFileAudioCu(truoc: Date): Promise<{ id: string; size: number }[]>
  docMocGc(ten: string): Promise<Date | null>
  ghiMocGc(ten: string, moc: Date): Promise<void>
  /**
   * MỘT LÔ document khớp mẫu tên (`LIKE`), từ mốc `updated_at` trở đi, sắp theo
   * `(updated_at, name)` — `moc` null nghĩa là quét từ đầu. Luôn có `LIMIT`:
   * lượt GC đầu và backfill nếu không sẽ kéo blob của MỌI trang về RAM một lần
   * (máy chủ 2 GB RAM).
   *
   * Mốc so bằng `>=`, KHÔNG phải `>`: `moc` là một JS Date đọc lại từ lô trước
   * nên chỉ giữ mili giây, còn `updated_at` lưu micro giây. Với `>` (kể cả
   * kèm `date_trunc`), một trang persist ĐÚNG mili giây của max lô nhưng SAU
   * lượt SELECT sẽ nằm ngoài mọi lô về sau — mất hẳn khỏi GC. Cái giá của
   * `>=` là lô sau lặp lại các hàng biên; người gọi
   * (`duyetTrangTheoMoc`, fileGc.ts) bỏ trùng theo `name`.
   */
  listDocumentsSau(moc: Date | null, mau: string, limit: number): Promise<DocumentDataRow[]>
  /** Lô file chưa có `sha256`, BỎ QUA `boQua` (id đã băm lỗi ở lượt này). Loại
   *  chúng ngay trong truy vấn là cách duy nhất để vòng lặp backfill vừa tiến
   *  qua file hỏng vừa quét hết phần còn lại của bảng. */
  layFileChuaHash(limit: number, boQua: string[]): Promise<{ id: string; data: Uint8Array }[]>
  ghiHashFile(id: string, sha256: string): Promise<void>
  hasApiKey(username: string, hash: string): Promise<boolean>
  insertApiKey(username: string, id: string, hash: string, label: string, createdAt: Date): Promise<void>
  listApiKeys(username: string): Promise<KeyRow[]>
  deleteApiKey(username: string, id: string): Promise<boolean>
  upsertNguoiDung(u: { id: string; email: string; role: VaiTro }, now: Date): Promise<void>
  docNguoiDung(id: string): Promise<NguoiDungRow | null>
  /** Ghi jti đã dùng. `false` = jti này đã có (token bị dùng lại). */
  ghiJti(jti: string, hetHan: Date): Promise<boolean>
  donJtiHetHan(now: Date): Promise<number>
  taoThietBiCho(r: ThietBiChoMoi): Promise<void>
  /** Row by user code, only if not expired. */
  docThietBiCho(userCode: string, now: Date): Promise<{ deviceHash: string; hostname: string; daDuyet: boolean } | null>
  /**
   * Attach the issued key and extend `het_han` by `GIA_HAN_DUYET_MS`. `false` =
   * no pending, unexpired, un-approved row with this user code. `keyId`/`owner`
   * are stored alongside so `donThietBiChoHetHan` can reclaim the
   * `api_keys` row if the code expires before the CLI ever polls it.
   */
  duyetThietBiCho(userCode: string, key: string, keyId: string, owner: string, label: string, now: Date): Promise<boolean>
  /** One-shot: the key is nulled (`da_giao = true`) in the same statement that returns it; a re-poll gets `da-giao`. */
  layKeyThietBiCho(deviceHash: string, now: Date): Promise<KetQuaLayKeyThietBi>
  /**
   * Deletes expired mailbox rows. A row approved but never
   * polled (CLI killed after the browser click) still has a live `api_keys`
   * row nobody can reach; that row is deleted too (best-effort, logged), but
   * ONLY when `da_giao` is false — a delivered key already lives on a real
   * machine and must never be touched here.
   */
  donThietBiChoHetHan(now: Date): Promise<number>
  /** Số doc `<owner>/page:*` — trần số trang mỗi user. */
  demLinkCongKhai(owner: string): Promise<number>
  listDocumentNames(): Promise<string[]>
  listDocuments(): Promise<DocumentRow[]>
  deleteDocumentWithSnapshots(name: string): Promise<void>
  insertSnapshotIfMissing(
    docName: string,
    kind: 'hourly' | 'daily',
    name: string,
    data: Uint8Array,
  ): Promise<void>
  listSnapshotSlots(owner: string): Promise<SnapshotSlot[]>
  listSnapshotDocs(kind: 'hourly' | 'daily', name: string, owner: string): Promise<SnapshotDocInfo[]>
  readSnapshotDoc(
    kind: 'hourly' | 'daily',
    name: string,
    docName: string,
    owner: string,
  ): Promise<Uint8Array | null>
  /** Mọi bản chụp của một doc, mới nhất trước. `owner` là hàng rào thứ hai dù
   *  `docName` đã mang owner — phòng caller ghép tên từ dữ liệu người dùng. */
  listSnapshotsForDoc(docName: string, owner: string): Promise<MocSnapshot[]>
  pruneSnapshots(kind: 'hourly' | 'daily', keep: number): Promise<void>
  insertPublicLink(
    slug: string,
    docName: string,
    owner: string,
    title: string,
    icon: string | null,
    cheDo?: CheDoLink,
    /** F2: tạo thẳng `dich_danh`, không đi qua cửa sổ công khai rồi PATCH. Vắng = `cong_khai`. */
    phamVi?: PhamVi,
  ): Promise<boolean>
  readPublicLinkBySlug(slug: string): Promise<PublicLinkRow | null>
  readPublicLinkByDoc(docName: string): Promise<PublicLinkRow | null>
  /**
   * F2 — `doc_name` của mọi link `dich_danh` của owner: trang
   * có link riêng CẮT nhánh cây công khai của tổ tiên (xem `trongCayCongKhai`).
   * Một query/request trên đường đọc công khai; owner có vài link nên rẻ.
   */
  listDocNameLinkRieng(owner: string): Promise<string[]>
  listPublicLinks(owner: string): Promise<PublicLinkRow[]>
  /** Link form + mọi doc có phản hồi của owner (UNION). */
  listForms(owner: string): Promise<FormRow[]>
  /** Chỉ cập nhật trường CÓ MẶT trong patch — không có quy ước "rỗng = xoá". Patch rỗng → true nếu hàng của owner tồn tại, false nếu không. */
  updatePublicLinkCauHinh(slug: string, owner: string, patch: CauHinhLinkPatch): Promise<boolean>
  deletePublicLink(slug: string, owner: string): Promise<boolean>
  insertPhanHoi(r: {
    id: string
    docName: string
    owner: string
    ten: string | null
    email: string | null
    cauHoi: CauHoiSnapshot[]
    traLoi: Record<string, string[]>
    /** F2: user SSO đã nộp; vắng/null = khách vãng lai. Vi phạm unique → ném lỗi pg `code === '23505'`. */
    nguoiDungId?: string | null
    /** F2: phạm vi link lúc nộp; vắng = 'cong_khai'. Unique một-lần chỉ áp khi 'dich_danh'. */
    phamViLucNop?: PhamVi
    /**
     * Trần CỨNG theo `docName`: đếm + INSERT trong một transaction giữ
     * advisory lock theo doc, nên N lượt song song không bao giờ vượt. Vắng =
     * không chặn (seed, test). Trả `false` khi đầy — route dịch thành 429.
     *
     * Chờ khoá quá `TRAN_KHOA_PHAN_HOI_MS` (`SET LOCAL lock_timeout`)
     * cũng trả `false` — cùng đường 429 — thay vì giữ connection vô thời hạn;
     * KHÔNG ném lỗi 503, vì đây không phải sự cố DB.
     */
    tranMoiForm?: number
  }): Promise<boolean>
  listPhanHoi(owner: string, docName: string, tuyChon: TuyChonTrangPhanHoi): Promise<TrangPhanHoi<PhanHoiGonServer>>
  listPhanHoiChiTiet(owner: string, docName: string, tuyChon: TuyChonTrangPhanHoi): Promise<TrangPhanHoi<PhanHoiRow>>
  readPhanHoi(owner: string, docName: string, id: string): Promise<PhanHoiRow | null>
  deletePhanHoi(owner: string, docName: string, id: string): Promise<boolean>
  demPhanHoi(docName: string): Promise<number>
  /**
   * Xoá vĩnh viễn trang (client bấm tay ở Thùng rác): dọn phản hồi + mốc đã xem
   * của cả lô docName trong một transaction, chỉ của `owner`. Trả số hàng
   * `form_phan_hoi` đã xoá. Doc/snapshot để orphan GC lo như cũ.
   */
  xoaPhanHoiCuaDocs(owner: string, docNames: readonly string[]): Promise<number>
  /** F2 — danh sách email được mời của một link, theo thứ tự mảng lúc PUT gần nhất (`thu_tu`). */
  docDanhSachMoi(docName: string): Promise<string[]>
  /** Thay CẢ mảng trong một transaction (LWW, cùng khuôn `setNhan`). `emails` đã chuẩn hoá + dedupe. */
  datDanhSachMoi(docName: string, emails: string[]): Promise<void>
  /** `email` đã chuẩn hoá (`chuanHoaEmail`). */
  duocMoi(docName: string, email: string): Promise<boolean>
  /** Link `dich_danh` có mời `email`, mới mời trước, kèm email chủ. */
  listChiaSeVoiToi(email: string): Promise<ChiaSeVoiToiRow[]>
  /** Mọi user đã từng đăng nhập — CHỈ route admin gọi. */
  listNguoiDung(): Promise<{ id: string; email: string }[]>
  /** Đã có phản hồi của user này trên form — chỉ tính phản hồi nộp lúc dich_danh, cùng vị từ với unique index `form_phan_hoi_mot_lan_idx`. */
  daNop(docName: string, nguoiDungId: string): Promise<boolean>
  /** Form có phản hồi mới hơn mốc gửi, chủ đã nối Telegram, công tắc bật. */
  layThongBaoCho(): Promise<ThongBaoCho[]>
  /** Đẩy mốc gửi lên `mocTho` (chuỗi to_char micro giây) — không bao giờ lùi. */
  datMocThongBao(docName: string, mocTho: string): Promise<void>
  docTelegramChatId(owner: string): Promise<string | null>
  /** `null` = gỡ. Đặt/đổi chat_id reset mốc gửi MỌI form của owner về now() (không hồi tố). */
  luuTelegramChatId(owner: string, chatId: string | null): Promise<void>
  /** Số phản hồi có `nop_luc` > mốc đã xem, theo doc — chỉ trả doc có số > 0. */
  demChuaXem(owner: string): Promise<{ docName: string; so: number }[]>
  danhDauDaXem(owner: string, docName: string): Promise<void>
  /** Tổng token (input + output) đã dùng trong một ngày — cho gate trần AI_TRAN_TOKEN_NGAY. */
  tongTokenNgay(ngay: string): Promise<number>
  /** Cộng dồn token đã dùng của một ngày (upsert). */
  congTokenNgay(ngay: string, inputTokens: number, outputTokens: number): Promise<void>
  /** Tạo một task agent mới, mặc định ở 'cho'. `trangThai: 'dang_chay'` chỉ
   *  dành cho lượt dùng lại kho lồng tiếng: server tự làm thay worker,
   *  task không bao giờ hiện trong hàng chờ. `dungLaiTu` = trang nguồn (audit). */
  taoTask(t: TaskMoi): Promise<void>
  /** Chèn task chỉ khi user còn dưới `gioiHan` task worker trong 24 giờ (cùng bộ lọc `demTaskWorker24h`), đếm + chèn trong một transaction dưới advisory lock theo user nên các lượt song song không vượt trần. Trả false khi hết lượt. */
  taoTaskTrongTranNgay(t: TaskMoi, gioiHan: number): Promise<boolean>
  /** Các task đang chờ xử lý của một user, cũ nhất trước. */
  layTasksCho(username: string): Promise<AgentTask[]>
  /** Mọi task đang chờ của MỌI user, cũ nhất trước — worker khoá admin nhận việc hộ user khác. */
  layTasksChoMoiChu(): Promise<AgentTask[]>
  /** Chủ và trạng thái của một task theo id (không lọc user), null nếu không tồn tại. */
  layChuTask(id: string): Promise<{ username: string; trangThai: AgentTask['trangThai'] } | null>
  /** Số task long_tieng do user tự tạo trong 24 giờ qua (không tính lượt dùng lại kho, không tính task lỗi trừ lỗi quét treo `LOI_QUET_TREO_CHAP_NHAN`) — nuôi trần lượt ngày. */
  demTaskWorker24h(username: string): Promise<number>
  /** Task của MỘT trang, mới nhất trước, tối đa 20 — nuôi chip "Agent đang
   *  viết…". Scope theo username ở SQL như mọi hàm task khác. */
  layTasksTheoTrang(username: string, pageId: string): Promise<AgentTaskGon[]>
  /** Một task cụ thể của user, null nếu không tồn tại. */
  layTask(username: string, id: string): Promise<AgentTask | null>
  /** Nhận một task đang 'cho' sang 'dang_chay'. Trả false nếu task không còn ở trạng thái 'cho' (đã bị nhận trước). */
  nhanTask(username: string, id: string): Promise<boolean>
  /**
   * Chuyển ATOMIC một task từ trạng thái `tu` sang `den` (`UPDATE ... WHERE
   * trang_thai = tu`) — chỉ thắng khi hàng ĐANG ở đúng `tu` lúc UPDATE chạy,
   * không phải lúc code đọc trạng thái trước đó. Ngăn TOCTOU giữa lượt đọc
   * trạng thái và lượt ghi kết quả: hai request chồng nhau lên CÙNG một task
   * (vd worker gọi lại `/xong` vì timeout dù lượt đầu vẫn đang chạy) chỉ
   * đúng một lượt thắng UPDATE, lượt còn lại nhận `false` ngay — không có cửa
   * sổ nào để cả hai đều đi tiếp. Trả false nếu task không tồn tại hoặc không
   * còn ở `tu`.
   */
  doiTrangThaiTask(username: string, id: string, chuyen: ChuyenTrangThaiTask): Promise<boolean>
  /**
   * Quét task treo → chuyển sang 'loi', trả TỔNG số task đã dọn ở cả hai
   * nhóm. Hai nhóm ĐỘC LẬP, mỗi nhóm một trần phút riêng:
   * - 'dang_chay' quá `phutDangChay` phút chưa thấy `/xong` hoặc `/loi`
   *   (worker nhận việc rồi treo — mất mạng, crash) → loi `LOI_QUET_TREO`.
   * - 'cho' quá `phutCho` phút chưa ai `/nhan` (worker không poll được,
   *   webhook không giao được, hoặc worker đã tắt hẳn) → loi `LOI_CHUA_NHAN`. Giảm hại tầng
   *   nặng: không để task nằm 'cho' vĩnh viễn mà người dùng không biết.
   */
  /** Sweep stale tasks. `phutDangChayTheoLoai` overrides the `dang_chay` TTL per `loai`
   *  (long_tieng runs TTS for an hour-long video); unlisted `loai` use `phutDangChay`. */
  quetTaskTreo(phutDangChay: number, phutCho: number, phutDangChayTheoLoai?: Readonly<Partial<Record<string, number>>>): Promise<number>
  /** Overwrite the partial manifest of a running long_tieng task, only while it still holds
   *  `cu` (the value the caller read; null = none). False when no row is `dang_chay` +
   *  `long_tieng` for this owner (also the guard against late writes after /xong) or when
   *  another post changed it since the read. */
  ghiKetQuaTam(username: string, id: string, manifest: unknown, cu: unknown): Promise<boolean>
  /** `viet_bai` tasks still `cho` and not yet delivered to the worker, oldest first. */
  layTasksChoGuiWebhook(gioiHan: number): Promise<TaskWebhook[]>
  /** One task under the same filter as `layTasksChoGuiWebhook`, else `null`. */
  layTaskChoGuiWebhook(id: string): Promise<TaskWebhook | null>
  /**
   * Claims one webhook attempt: bumps `webhook_lan_thu` and stores the signed
   * timestamp, only while the counter is still `lanThuCu` and the task is
   * still `cho` and undelivered. The on-create send and the scan can race on a
   * fresh task; exactly one of them wins and sends.
   */
  nhanLuotWebhook(id: string, lanThuCu: number, kyLuc: number): Promise<boolean>
  /** `daGui` sets `webhook_gui_luc = now()`; `loi` replaces `webhook_loi` (null clears it). */
  ghiKetQuaWebhook(id: string, kq: { daGui: boolean; loi: string | null }): Promise<void>
  /**
   * DB có trả lời không. KHÔNG BAO GIỜ ném VÀ luôn trả lời trong PING_TIMEOUT_MS
   * — nuốt lỗi ở đây là có chủ đích: người gọi duy nhất là /api/health, và một
   * endpoint sức khoẻ ném ra ngoài sẽ thành 500 trần, không phân biệt được với
   * "server chết hẳn"; treo im lặng còn tệ hơn nữa vì nó không phân biệt được
   * với "đang xử lý".
   */
  ping(): Promise<boolean>
  end(): Promise<void>
}
