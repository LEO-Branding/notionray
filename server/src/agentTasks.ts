// server/src/agentTasks.ts
//
// Hàng đợi task cho worker: editor bỏ task vào, worker
// poll về (hoặc được đẩy sang qua webhook — `viet_bai` sang worker workflow) rồi nhận
// việc, trả kết quả bằng /xong — server ghi vào trang qua đúng đường ghi
// debounce sẵn có. `phu_de` APPEND (không đụng bẫy mất-mát
// markdown). `viet_bai` THAY nội dung trang bằng bài viết, giữ nội dung cũ ở
// một trang con "Bản trước — …" và điền title/SEO còn trống từ front matter;
// trang có thứ markdown không giữ được (`matMat`), hoặc bị sửa trong lúc ghi,
// thì APPEND.
// `long_tieng` THAY khối `dubtrack` cùng
// (videoId, giong) — cùng lượt re-dub không được phép cộng dồn khối mới, nếu
// không sprite cũ còn bị trang tham chiếu mãi và GC file không bao giờ dọn
// được (`thayDubtrackUpdate` ở
// chuyenDoiHeadless.ts). Sau khi ghi doc xong, `long_tieng` còn ghi `file_refs`
// đọc được từ manifest `dubtrack` trong markdown.
import type { Context, Hono } from 'hono'
import * as Y from 'yjs'
import { TRAN_TITLE, docUpdate, taoGhiDoc, taoTrangMoi, type AgentDeps, type BoChuyenDoi, type DuLieuLongTieng, type HangLongTieng, type SeoTrang } from './agentApi.js'
import { bamBang } from './bangHash.js'
import { LOI_QUET_TREO_CHAP_NHAN, type AgentTask, type ChuyenTrangThaiTask, type Db, type FileRefMoi, type TaskMoi } from './db.js'
import { docDubtrackTuBlocks, docManifestDubtrack, type ThongTinDubtrack } from './dubtrackRef.js'
import { laPhanMoRong } from './manifestTungPhan.js'
import { refsTuThamChieu } from './fileGc.js'
import { THONG_DIEP_CHI_ADMIN } from './chiAdmin.js'
import type { TranNguoiDung } from './config.js'
import { kiemTask, laGiongMienPhi, type KetQuaKiemTask } from './duLieuTask.js'
import { THONG_DIEP_HET_LUOT_NGAY } from './tran.js'
import { laIdGiongLocal } from './giongLocal.js'
import { tachFrontMatter, type MetaBai } from './frontMatterBai.js'
import type { Env } from './env.js'
import type { TaskWebhookSender } from './taskWebhook.js'

// A `phu_de` that chains a dub must pass the same voice gates as the `long_tieng`
// it will later spawn, otherwise a rejected voice would surface only after the subtitles ran.
const giongCanKiem = (h: KetQuaKiemTask): string | null =>
  h.loai === 'long_tieng' ? h.duLieu.giong : h.loai === 'phu_de' ? (h.duLieu.longTiengSau?.giong ?? null) : null

// Khớp TRAN_NGU_CANH của /api/ai/stream: prompt "Viết bản đầy đủ" mang markdown toàn trang.
const TRAN_PROMPT = 24_000
const TRAN_MARKDOWN_BYTES = 1024 * 1024
/** One worker posts sequentially; overlap is a timed-out post still in flight, so two is the realistic worst case. */
const SO_LAN_GHI_TAM = 3
/**
 * The shared dub store reuses only dubs at least this `phienBan`: the table hash ignores how a dub was
 * made, so without this an identical table would keep replaying an older pipeline's dub. Absent counts as 1.
 * 3: v2 sprites put clip k ~20 ms × k after its `offset`, which cuts the end of every line (dub-worker gomFile).
 */
const PHIEN_BAN_DUNG_LAI = 3

/**
 * Strips ONE fence that wraps the whole result (```markdown, ```md or a bare
 * ```): LLM output often arrives that way and the workflow worker delivers it as-is. Only when
 * the text has exactly two fence lines, the first line opening and the last
 * closing; with more, the inner pair would be orphaned and swallow the body, so
 * a leftover wrapper is the lesser harm. A fenced language such as ```python is
 * content and stays.
 */
export function goFenceBao(markdown: string): string {
  const dong = markdown.trim().split(/\r?\n/)
  if (dong.length < 2) return markdown
  const dau = dong[0].trim()
  const cuoi = dong[dong.length - 1].trim()
  if (!dau.startsWith('```') || cuoi !== '```') return markdown
  if (!['', 'markdown', 'md'].includes(dau.replace(/^`+/, '').trim())) return markdown
  if (dong.filter((d) => d.trim().startsWith('```')).length !== 2) return markdown
  return dong.slice(1, -1).join('\n').trim()
}

export interface TaskDb {
  taoTask(t: TaskMoi): Promise<void>
  layTasksCho(username: string): Promise<AgentTask[]>
  layTask(username: string, id: string): Promise<AgentTask | null>
  nhanTask(username: string, id: string): Promise<boolean>
  /** Xem docstring `Db.doiTrangThaiTask` (db.ts) — cùng ngữ nghĩa ATOMIC
   *  `WHERE trang_thai = tu`, dùng để chặn TOCTOU ở `/xong`. */
  doiTrangThaiTask(username: string, id: string, chuyen: ChuyenTrangThaiTask): Promise<boolean>
  /** Xem docstring `Db.ghiKetQuaTam` (db.ts). */
  ghiKetQuaTam(username: string, id: string, manifest: unknown, cu: unknown): Promise<boolean>
  /** Xem docstring `Db.locFileCuaOwner` (db.ts) — id tồn tại VÀ thuộc owner. */
  locFileCuaOwner(owner: string, ids: string[]): Promise<string[]>
  /**
   * Xem docstring `Db.ghiFileRefs` (db.ts). Ở `/xong`, hàm này được gọi GIỮA
   * CAS 'dang_chay'→'xong' và `ghiDoc` — không có transaction chung giữa
   * Postgres và Y.Doc, nên `store_failed` phải tự undo bằng
   * `xoaFileRefsTheoTask` chứ không rollback được bằng ROLLBACK SQL. Hàng đã
   * có KHÔNG bị ghi đè (`ON CONFLICT DO NOTHING`), nên lượt re-dub trúng
   * dedupe sha256 không kéo ref hợp lệ của trang sang task mới.
   */
  ghiFileRefs(refs: FileRefMoi[]): Promise<void>
  /** Xem docstring `Db.xoaFileRefsTheoTask` (db.ts) — vế undo của `ghiFileRefs`
   *  ở trên khi `ghiDoc` hỏng sau khi refs đã ghi. Chỉ xoá đúng hàng do CHÍNH
   *  task này chèn ra, nhờ bất biến DO NOTHING của `ghiFileRefs`. */
  xoaFileRefsTheoTask(taskId: string): Promise<void>
  /** Xem docstring `Db.dongBoFileRefsCuaTrang` (db.ts) — dùng ở `/xong` ngay
   *  sau khi `ghiDoc` thành công để đồng bộ refs với bytes CUỐI của trang. */
  dongBoFileRefsCuaTrang(owner: string, pageId: string, refs: FileRefMoi[]): Promise<void>
  layTasksChoMoiChu: Db['layTasksChoMoiChu']
  layChuTask: Db['layChuTask']
  timNguonDubtrack: Db['timNguonDubtrack']
  datBangHashChoRefs: Db['datBangHashChoRefs']
  danhDauDaThay: Db['danhDauDaThay']
  coGiongLocal: Db['coGiongLocal']
  docNguoiDung: Db['docNguoiDung']
  taoTaskTrongTranNgay: Db['taoTaskTrongTranNgay']
}

export interface TaskDeps {
  agent: AgentDeps
  taskDb: TaskDb
  tran: TranNguoiDung
  /** Cờ `NOTIONRAY_DUBBING`; vắng mặt = bật. Tắt thì `long_tieng` và `phu_de` mang `longTiengSau` bị từ chối. */
  dubbing?: boolean
  /** Cờ `DUBBING_MO_CHO_USER`: tắt thì user thường nhận 403 như chiAdmin. */
  dubbingMoChoUser: boolean
  /** Push of new `viet_bai` tasks to a workflow worker; absent/null = polling only. */
  taskWebhook?: Pick<TaskWebhookSender, 'guiNen'> | null
}

type MaLoi = 'invalid_body' | 'not_found' | 'da_nhan' | 'sai_trang_thai' | 'store_failed' | 'payload_too_large' | 'file_khong_ton_tai' | 'giong_local_khong_con' | 'khong_dang_chay' | 'khong_noi_tiep'

const baoTask = (t: AgentTask) => ({
  id: t.id, loai: t.loai, pageId: t.pageId, prompt: t.prompt, duLieu: t.duLieu,
  trangThai: t.trangThai, loi: t.loi, createdAt: t.createdAt,
  // Partial dub manifest: meaningful only while the worker is still running.
  ...(t.trangThai === 'dang_chay' && t.ketQuaTam !== null ? { ketQuaTam: t.ketQuaTam } : {}),
})

const NGAY_GIO_VN = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
})

/**
 * `Bản trước — <old title> — <dd/MM HH:mm>` (`Bản trước — <dd/MM HH:mm>` for an untitled page).
 * The old title is clipped so the whole stays within TRAN_TITLE.
 */
export function tenBanTruoc(tieuDeCu: string, luc: Date): string {
  const p = Object.fromEntries(NGAY_GIO_VN.formatToParts(luc).map((x) => [x.type, x.value]))
  const gio = `${p.day}/${p.month} ${p.hour === '24' ? '00' : p.hour}:${p.minute}`
  const dau = 'Bản trước — '
  if (tieuDeCu.trim() === '') return dau + gio
  const duoi = ` — ${gio}`
  // Budget in UTF-16 units, the unit TRAN_TITLE is checked in, but cut between code points so
  // an emoji is never split into a lone surrogate.
  let cat = ''
  for (const kyTu of tieuDeCu) {
    if (dau.length + cat.length + kyTu.length + duoi.length > TRAN_TITLE) break
    cat += kyTu
  }
  return dau + cat + duoi
}

const seoTrong = (v: string | string[] | undefined): boolean => v === undefined || v.length === 0

/** True when the document `hienTai` holds exactly the edits of the snapshot `truoc` (`null` = no doc yet). */
export function docKhongDoi(hienTai: Uint8Array, truoc: Uint8Array | null): boolean {
  const a = Y.decodeStateVector(Y.encodeStateVectorFromUpdate(hienTai))
  const b = truoc === null ? new Map<number, number>() : Y.decodeStateVector(Y.encodeStateVectorFromUpdate(truoc))
  if (a.size !== b.size) return false
  for (const [client, clock] of a) if (b.get(client) !== clock) return false
  return true
}

/** Fills only the empty fields of `hienTai` (absent, '' or []) — a value the user set is never overwritten. */
function dienSeoTrong(hienTai: SeoTrang | undefined, moi: MetaBai['seo']): SeoTrang | null {
  const ket: SeoTrang = { ...hienTai }
  let doi = false
  for (const k of ['title', 'description', 'tuKhoa', 'tags'] as const) {
    if (moi[k] !== undefined && seoTrong(ket[k])) {
      ;(ket as Record<string, unknown>)[k] = moi[k]
      doi = true
    }
  }
  return doi ? ket : null
}

export function registerTaskRoutes(app: Hono<Env>, deps: TaskDeps): void {
  const { agent, taskDb } = deps
  const ghiDoc = taoGhiDoc(agent.collab, agent.db)
  const tenTrang = (user: string, id: string) => `${user}/page:${id}`

  const loi = (c: Context<Env>, ma: MaLoi, status: 400 | 404 | 409 | 413 | 503) =>
    c.json({ error: ma }, status)

  // Chép từ agentApi.ts (docJson/chuoiHopLe khuôn tương tự) — trùng lặp CÓ
  // CHỦ ĐÍCH, như helper test.
  const docJson = async (c: Context<Env>): Promise<Record<string, unknown> | null> => {
    try {
      const body: unknown = await c.req.json()
      return typeof body === 'object' && body !== null && !Array.isArray(body)
        ? (body as Record<string, unknown>)
        : null
    } catch {
      return null
    }
  }

  const danhSachSong = async (user: string) => {
    const chuyenDoi = agent.layChuyenDoi()
    if (chuyenDoi === null) return []
    const trongRam = agent.collab.documents.get(`${user}/workspace`)
    const update = trongRam !== undefined
      ? Y.encodeStateAsUpdate(trongRam)
      : await agent.db.fetchDocument(`${user}/workspace`)
    if (update === null) return []
    return chuyenDoi.docDanhSachTrang(update).filter((p) => p.deletedAt === undefined)
  }

  /** Subtitle table + dubtracks of `videoId` on a page. `null` when the
   *  page cannot be read; never throws, so a hashing problem only costs the
   *  reuse, never the task. */
  const docDuLieuTrang = async (
    chuyenDoi: BoChuyenDoi, user: string, pageId: string, videoId: string,
  ): Promise<DuLieuLongTieng | null> => {
    try {
      const bytes = await docUpdate(agent, tenTrang(user, pageId))
      return bytes === null ? null : chuyenDoi.docDuLieuLongTieng(bytes, videoId)
    } catch (e) {
      console.error('[agent-tasks] không đọc được bảng phụ đề của trang', tenTrang(user, pageId), e)
      return null
    }
  }

  /**
   * A page of the same owner whose dubbing of (videoId, giong) can stand in for
   * a worker run on `pageId`, or `null`. The hash match from
   * `file_refs` is only a lead: the source page's LAST dubtrack of that voice
   * must pass the /xong validator, list exactly the files its refs list (a
   * page edited since its refs were written fails here; the lookup already
   * joined them to the owner's files, and `ghiKetQua` checks that again), and
   * every segment must land on a row of this table — `batDauMs`,
   * when the manifest has it, equal to that row's start — and the dub must come
   * from the current pipeline (`PHIEN_BAN_DUNG_LAI`).
   */
  const timNguonDungLai = async (
    chuyenDoi: BoChuyenDoi, username: string, pageId: string, videoId: string, giong: string,
    bangHash: string, bang: HangLongTieng[],
  ): Promise<{ pageId: string; source: string; fileIds: string[] } | null> => {
    // The store is an optimisation: a failed lookup must cost a worker run, not the POST.
    let ungVien: Awaited<ReturnType<TaskDb['timNguonDubtrack']>>
    try {
      ungVien = await taskDb.timNguonDubtrack(username, videoId, giong, bangHash, pageId)
    } catch (e) {
      console.error('[agent-tasks] shared dub lookup failed, falling back to the worker', e)
      return null
    }
    for (const ung of ungVien) {
      const nguon = (await docDuLieuTrang(chuyenDoi, username, ung.pageId, videoId))?.dubtracks
        .filter((d) => d.giong === giong).at(-1)
      if (nguon === undefined) continue
      const thongTin = docDubtrackTuBlocks([{ type: 'dubtrack', props: { source: nguon.source } }])
      if (thongTin === null || thongTin.videoId !== videoId || thongTin.giong !== giong) continue
      if ((thongTin.phienBan ?? 1) < PHIEN_BAN_DUNG_LAI) continue
      // Sets, not sorted arrays: the SQL sorts by the database collation.
      const theoRefs = new Set(ung.fileIds)
      if (thongTin.fileIds.length !== theoRefs.size || !thongTin.fileIds.every((f) => theoRefs.has(f))) continue
      const khop = nguon.segments.every((s) =>
        s.i < bang.length && (s.batDauMs === undefined || s.batDauMs === bang[s.i].batDauMs))
      if (!khop) continue
      return { pageId: ung.pageId, source: nguon.source, fileIds: thongTin.fileIds }
    }
    return null
  }

  /**
   * Everything `/xong` does once the markdown is parsed — validation of a
   * `long_tieng` manifest, the CAS, refs, the page write with its rollback, and
   * the bookkeeping after it (for `viet_bai`, the child page and title/SEO
   * steps). Returns `{ ma, status }` to report, otherwise `{ canhBao }`.
   * The reuse path at POST runs a copied manifest through this same
   * function, so a reused dubbing gets exactly the guarantees of a worker's.
   */
  const ghiKetQua = async (
    chuyenDoi: BoChuyenDoi, username: string, task: AgentTask, blocks: unknown[], metaBai?: MetaBai,
  ): Promise<{ ma: MaLoi; status: 400 | 404 | 409 | 503 } | { canhBao: string[] }> => {
    const canhBao: string[] = []
    const id = task.id
    // long_tieng: manifest dubtrack chỉ được trỏ vào file CỦA OWNER ĐANG GỌI —
    // hàng rào duy nhất chặn một task chiếm ref lên file người khác (xem
    // docstring `Db.locFileCuaOwner`, db.ts). So bằng Set (membership), KHÔNG
    // phải length: `docManifest` (dubtrackRef.ts) đã dedupe id trong manifest,
    // nhưng `locFileCuaOwner` (SELECT … WHERE id = ANY($2) trên PK) vẫn là
    // nguồn dữ liệu bên ngoài — so length dễ vỡ nếu implementation đổi. CAS
    // 'dang_chay'→'loi' bên dưới có thể THUA nếu job quét treo đã lật task này
    // trước (worker gọi muộn) — `ChuyenTrangThaiTask` không có đường
    // 'loi'→'loi' nên khi đó giữ nguyên lý do của job quét, task vẫn terminal
    // ở cả hai trường hợp, vẫn trả 400.
    let dubtrack: ThongTinDubtrack | null = null
    if (task.loai === 'long_tieng') {
      dubtrack = docDubtrackTuBlocks(blocks)
      const coSan = dubtrack === null ? new Set<string>() : new Set(await taskDb.locFileCuaOwner(username, dubtrack.fileIds))
      if (dubtrack === null || !dubtrack.fileIds.every((fid) => coSan.has(fid))) {
        await taskDb.doiTrangThaiTask(username, id, { tu: 'dang_chay', den: 'loi', loi: 'file_khong_ton_tai' })
        return { ma: 'file_khong_ton_tai', status: 400 }
      }
      // A player that was playing the partial manifest jumps when the final one rewrites
      // earlier segments. Logged, not refused: /xong is the worker's last call, so a 4xx
      // would throw a finished dub away.
      if (task.ketQuaTam !== null) {
        const nguon = (blocks as ({ type?: unknown; props?: { source?: unknown } } | null)[])
          .find((b) => b?.type === 'dubtrack')?.props?.source
        if (!laPhanMoRong(task.ketQuaTam, JSON.parse(nguon as string)))
          console.warn('[agent-tasks] long_tieng: final manifest does not extend the partial one', { task: id })
      }
    }
    // `duLieu` của task (POST /api/agent/tasks) là nguồn videoId/giong ưu
    // tiên — dubtrack chỉ là dự phòng khi task cũ không mang `duLieu`. Không
    // cần ép kiểu: `DuLieuTask` (db.ts) đã là `Record<string, unknown>`.
    const refVideoId = typeof task.duLieu?.videoId === 'string' ? task.duLieu.videoId : dubtrack?.videoId ?? null
    const refGiong = typeof task.duLieu?.giong === 'string' ? task.duLieu.giong : dubtrack?.giong ?? null

    // Chuyển trạng thái ATOMIC 'dang_chay' → 'xong' TRƯỚC khi ghi, KHÔNG phải
    // sau. Bản cũ kiểm `trangThai === 'dang_chay'` rồi mới ghiDoc — khoảng
    // trống giữa hai bước đó (direct connection + xác nhận persist, có thể vài
    // giây) đủ để một lượt /xong THỨ HAI của CÙNG task (worker gọi lại vì
    // timeout dù lượt đầu vẫn đang chạy) đi qua cùng nhánh kiểm và append
    // TRÙNG. `doiTrangThaiTask` biến bước này thành single-writer: chỉ đúng
    // một lượt gọi thắng UPDATE ... WHERE trang_thai = 'dang_chay', lượt còn
    // lại nhận 409 ngay, KHÔNG chạm tới ghiDoc.
    // Nhánh hai: task đã bị job quét treo lật sang 'loi' theo TTL nhưng
    // worker vẫn về đích. Phán quyết của job quét chỉ là phỏng đoán theo thời
    // gian; bỏ kết quả lúc này là mất ở CẢ hai phía, vì hợp đồng bảo worker
    // coi 409 là thành công. Chỉ lật lại đúng chuỗi lỗi của job quét — lỗi do
    // chính worker báo qua /loi vẫn là phán quyết cuối.
    let daNhanXong = await taskDb.doiTrangThaiTask(username, id, { tu: 'dang_chay', den: 'xong' })
    for (const loiHienTai of LOI_QUET_TREO_CHAP_NHAN) {
      if (daNhanXong) break
      daNhanXong = await taskDb.doiTrangThaiTask(username, id, { tu: 'loi', den: 'xong', loiHienTai })
    }
    if (!daNhanXong) return { ma: 'sai_trang_thai', status: 409 }

    // Đánh đổi ĐÃ CHẤP NHẬN: nếu process chết đúng giữa hai bước dưới (ngay
    // sau UPDATE ở trên, trước khi ghiDoc kịp chạy/xác nhận), task kẹt ở
    // 'xong' nhưng trang KHÔNG có nội dung mới — `quetTaskTreo` (index.ts)
    // không bắt được ca này vì trạng thái không còn 'dang_chay'. Cửa sổ crash
    // rất hẹp (một lượt ghi Postgres), chấp nhận được so với rủi ro append
    // trùng nếu đổi thứ tự ngược lại.
    // BẮT throw, không chỉ nhận `false`: `taoGhiDoc` (agentApi.ts) gọi callback
    // trong `try/finally` chỉ để `disconnect`, nên lỗi từ callback lọt thẳng ra
    // ngoài — và `suaNoiDungUpdate` NÉM tường minh khi gốc fragment không phải
    // `blockGroup` (khe đã biết, chưa heal — xem chuyenDoiHeadless.ts). Không
    // bắt thì task vừa CAS sang 'xong' ở trên nằm lại VĨNH VIỄN với `loi = null`
    // (`quetTaskTreo` chỉ quét 'cho'/'dang_chay', không ai dọn ca này), client
    // poll thấy 'xong' và báo "Agent đã viết xong" trong khi trang trống
    // trơn — đúng khuôn "201 giả" mà repo đã dính một lần với Hocuspocus.
    // `ghiFileRefs` nằm TRONG cùng try này (không phải bước tách rời trước
    // đó): một throw ở đây (Postgres đầy đĩa, pool cạn, …) phải rơi vào đúng
    // nhánh rollback bên dưới như ghiDoc hỏng, chứ không được lọt thẳng ra
    // khỏi handler và để task kẹt ở 'xong' như đoạn trên vừa giải thích.
    let oke: boolean
    // Chỉ set khi `dubtrack !== null` — bắt bytes CUỐI của trang (SAU
    // Y.applyUpdate) để đồng bộ file_refs bên dưới đọc đúng khối `dubtrack`
    // vừa ghi, không phải bytes trước lượt ghi này.
    let bytesCuoi: Uint8Array | null = null
    let daThay = false
    let trangDaXoa = false
    try {
      if (dubtrack !== null) {
        await taskDb.ghiFileRefs(dubtrack.fileIds.map((fileId): FileRefMoi => ({
          fileId, owner: username, pageId: task.pageId, taskId: id, nguon: 'xong', videoId: refVideoId, giong: refGiong,
        })))
      }
      if (metaBai !== undefined) {
        const ket = await ghiVietBai(chuyenDoi, username, task, blocks)
        oke = ket.oke
        daThay = ket.oke && ket.lyDo === null
        trangDaXoa = ket.trangDaXoa
        if (ket.oke && ket.lyDo !== null) canhBao.push(ket.lyDo)
      } else {
        oke = await ghiDoc(tenTrang(username, task.pageId), (d) => {
          const delta = dubtrack !== null && refVideoId !== null && refGiong !== null
            ? chuyenDoi.thayDubtrackUpdate(Y.encodeStateAsUpdate(d), blocks, { videoId: refVideoId, giong: refGiong })
            : chuyenDoi.suaNoiDungUpdate(Y.encodeStateAsUpdate(d), blocks, 'append')
          Y.applyUpdate(d, delta)
          if (dubtrack !== null) bytesCuoi = Y.encodeStateAsUpdate(d)
        })
      }
    } catch (e) {
      console.error('[agent-tasks] ghiFileRefs/ghiDoc ném khi /xong', e)
      oke = false
    }
    if (!oke) {
      // Best-effort: xoá refs vừa ghi (nếu ghiFileRefs đã chạy được TRƯỚC khi
      // ghiDoc hỏng) có thể TỰ nó cũng ném (cùng lớp lỗi Postgres như ở trên).
      // Nuốt lỗi đó thay vì để nó chặn CAS `store_failed` bên dưới — nếu
      // không, worker nhận throw lọt ra ngoài (500 mờ mịt) thay vì 503
      // store_failed rõ ràng, VÀ task kẹt ở 'xong' y hệt ca không bắt throw ở
      // trên. Ref còn sót lại khi đó là rác THẬT (trỏ vào manifest chưa từng
      // được ghi vào trang vì ghiDoc hỏng) — `dongBoFileRefsCuaTrang` (db.ts)
      // cố ý không đụng ref đã có task_id nên KHÔNG tự dọn ca này; chấp nhận
      // đây là nợ vận hành hiếm gặp (hai lỗi Postgres liên tiếp), không phải
      // đường dọn tự động.
      if (dubtrack !== null) {
        try {
          await taskDb.xoaFileRefsTheoTask(id)
        } catch (e) {
          console.error('[agent-tasks] xoaFileRefsTheoTask ném khi rollback /xong', e)
        }
      }
      // Same answer as the liveness check at the top of /xong: the page was deleted in between.
      if (trangDaXoa) {
        await taskDb.doiTrangThaiTask(username, id, { tu: 'xong', den: 'loi', loi: 'trang_da_xoa' })
        return { ma: 'not_found', status: 404 }
      }
      await taskDb.doiTrangThaiTask(username, id, { tu: 'xong', den: 'loi', loi: 'store_failed' })
      return { ma: 'store_failed', status: 503 }
    }
    // Title/SEO live in the workspace doc, a separate write after the content. Its failure
    // is a warning, never a rollback: the article is already on the page, and a rerun of
    // the task would file a second "Bản trước" child page.
    if (metaBai !== undefined && daThay && !(await ghiMetaBai(chuyenDoi, username, task.pageId, metaBai))) {
      canhBao.push('meta_failed')
    }
    // `thayDubtrackUpdate` REPLACES the page's old `dubtrack` block(s) — nothing
    // above removes the file_refs rows the superseded block pointed at. GET
    // /api/files derives `moCoi` from file_refs (files.ts), so the superseded
    // sprite would still read "Đang dùng" until the 15-minute file-GC tick
    // re-derives refs from the page. Sync
    // right away from the FINAL bytes; best-effort by design — the document is
    // already persisted, so a failure here only delays the orphan label to the
    // next GC tick, it must never turn into `store_failed`.
    if (dubtrack !== null && bytesCuoi !== null) {
      try {
        const thamChieu = chuyenDoi.docThamChieuFile(bytesCuoi)
        // `null` = bundle không đọc được trang (xem docstring
        // `docThamChieuFile`). BỎ QUA hẳn bước đồng bộ: một danh sách RỖNG ở
        // đây nghĩa là "trang không trỏ vào file nào" và sẽ xoá cả ref của
        // sprite vừa ghi ngay phía trên.
        if (thamChieu === null) {
          console.error('[agent-tasks] không đọc được khối của trang sau /xong, bỏ qua đồng bộ file_refs', tenTrang(username, task.pageId))
        } else {
          await taskDb.dongBoFileRefsCuaTrang(username, task.pageId, refsTuThamChieu(username, task.pageId, thamChieu, 'quet'))
        }
      } catch (e) {
        console.error('[agent-tasks] không đồng bộ được file_refs sau /xong (GC sẽ dọn ở tick sau)', e)
      }
    }
    // Shared dub store: the refs become reusable only when the table the
    // task was created against is still the table on the page — otherwise the
    // manifest's segments may describe neither. An UPDATE, so a re-dub that hits
    // the sha256 dedupe replaces the hash instead of keeping the old table's.
    // Best-effort like the sync above: the page is already written.
    if (dubtrack !== null && bytesCuoi !== null && refVideoId !== null) {
      try {
        const hXong = bamBang(chuyenDoi.docDuLieuLongTieng(bytesCuoi, refVideoId)?.bang ?? null)
        const h = task.bangHash !== null && task.bangHash === hXong ? hXong : null
        if (h === null && task.bangHash !== null) {
          console.info('[agent-tasks] subtitle table changed before /xong, dubbing not shared', { task: id, pageId: task.pageId })
        }
        await taskDb.datBangHashChoRefs(username, task.pageId, dubtrack.fileIds, h)
      } catch (e) {
        console.error('[agent-tasks] không ghi được bang_hash sau /xong', e)
      }
    }
    return { canhBao }
  }

  /**
   * `viet_bai` content write: keep the old content in a child page, then replace. Blocks
   * markdown cannot keep (`matMat`) would be lost by both the copy and the replace, so such a
   * page gets the article appended instead (`lyDo: 'matMat_append'`). An empty page gets no
   * child page. A failed replace leaves the child page in place: it is an exact copy of the
   * untouched page, and a retry of the same task gets 409, so copies do not pile up.
   */
  const ghiVietBai = async (
    chuyenDoi: BoChuyenDoi, username: string, task: AgentTask, blocks: unknown[],
  ): Promise<{ oke: boolean; lyDo: 'matMat_append' | 'doi_trong_luc_ghi' | null; trangDaXoa: boolean }> => {
    const ten = tenTrang(username, task.pageId)
    const trang = await docUpdate(agent, ten)
    const matMat = trang !== null && chuyenDoi.docLoaiMatMat(trang).length > 0
    if (!matMat) {
      const ws = await docUpdate(agent, `${username}/workspace`)
      const cu = trang === null ? '' : chuyenDoi.docMarkdownTuUpdate(trang, ws ?? undefined)
      if (cu.trim() !== '') {
        const tieuDeCu = ws === null ? '' : chuyenDoi.docDanhSachTrang(ws).find((p) => p.id === task.pageId)?.title ?? ''
        const ban = await taoTrangMoi(ghiDoc, chuyenDoi, username, {
          title: tenBanTruoc(tieuDeCu, new Date()), parentId: task.pageId, blocks: chuyenDoi.markdownToBlocks(cu),
        })
        if ('loi' in ban) {
          console.error('[agent-tasks] /xong viet_bai: could not create the "Bản trước" child page', { task: task.id, loi: ban.loi })
          return { oke: false, lyDo: null, trangDaXoa: ban.loi === 'cha_khong_ton_tai' }
        }
      }
    }
    // Replace only the exact state the child page copied: an edit made since the snapshot (the
    // user often has the page open while the article is written) is in no copy, so the article is
    // appended instead and nothing on the page is lost.
    let lyDo: 'matMat_append' | 'doi_trong_luc_ghi' | null = null
    const oke = await ghiDoc(ten, (d) => {
      const hienTai = Y.encodeStateAsUpdate(d)
      lyDo = matMat ? 'matMat_append' : docKhongDoi(hienTai, trang) ? null : 'doi_trong_luc_ghi'
      Y.applyUpdate(d, chuyenDoi.suaNoiDungUpdate(hienTai, blocks, lyDo === null ? 'replace' : 'append'))
    })
    if (!oke) console.error('[agent-tasks] /xong viet_bai: page write not stored', { task: task.id, pageId: task.pageId })
    return { oke, lyDo, trangDaXoa: false }
  }

  /** Sets the title and fills empty SEO fields. `true` when written or nothing to change. */
  const ghiMetaBai = async (chuyenDoi: BoChuyenDoi, username: string, pageId: string, meta: MetaBai): Promise<boolean> => {
    let khongCanGhi = false
    try {
      const oke = await ghiDoc(`${username}/workspace`, (d) => {
        const hienTai = Y.encodeStateAsUpdate(d)
        const trang = chuyenDoi.docDanhSachTrang(hienTai).find((p) => p.id === pageId)
        if (trang === undefined) return false
        const seo = dienSeoTrong(trang.seo, meta.seo)
        const title = meta.title !== undefined && meta.title !== trang.title ? meta.title : undefined
        if (title === undefined && seo === null) {
          khongCanGhi = true
          return false
        }
        Y.applyUpdate(d, chuyenDoi.suaMetaUpdate(hienTai, pageId, {
          ...(title !== undefined ? { title } : {}), ...(seo !== null ? { seo } : {}),
        }))
      })
      if (!oke && !khongCanGhi) {
        console.error('[agent-tasks] /xong viet_bai: title/SEO not written (page left the workspace or write not stored)', { pageId })
      }
      return oke || khongCanGhi
    } catch (e) {
      console.error('[agent-tasks] ghi title/SEO sau /xong viet_bai ném', e)
      return false
    }
  }

  type KetQuaTaoLongTieng = { ket: 'tao'; id: string } | { ket: 'dung_lai'; id: string } | { ket: 'het_luot' }

  /** The single creation path for `long_tieng`, so reuse, the daily cap and the admin
   *  exemption cannot diverge between the POST route and the phu_de chain. */
  const taoTaskLongTieng = async (
    chuyenDoi: BoChuyenDoi, username: string, pageId: string,
    duLieu: { videoId: string; giong: string }, laAdmin: boolean,
  ): Promise<KetQuaTaoLongTieng> => {
    const id = chuyenDoi.createId()
    const { videoId, giong } = duLieu
    const duLieuTrang = await docDuLieuTrang(chuyenDoi, username, pageId, videoId)
    const bangHash = bamBang(duLieuTrang?.bang ?? null)
    const bang = duLieuTrang?.bang ?? null
    if (bangHash !== null && bang !== null) {
      const nguon = await timNguonDungLai(chuyenDoi, username, pageId, videoId, giong, bangHash, bang)
      if (nguon !== null) {
        // Shared dub store: the owner already has this dubbing on another
        // page. The task is born `dang_chay` so no worker ever sees it, then the
        // copied manifest goes through the very pipeline of /xong. A write
        // failure ends the task in `loi` (`store_failed`, or `file_khong_ton_tai`
        // when a source file vanished since the lookup); no worker fallback.
        await taskDb.taoTask({
          id, username, loai: 'long_tieng', pageId, prompt: '', duLieu,
          trangThai: 'dang_chay', bangHash, dungLaiTu: nguon.pageId,
        })
        console.info('[agent-tasks] long_tieng reuses the dubbing of another page', { task: id, pageId, dungLaiTu: nguon.pageId, videoId, giong })
        const task: AgentTask = {
          id, loai: 'long_tieng', pageId, prompt: '', duLieu, bangHash, ketQuaTam: null,
          trangThai: 'dang_chay', loi: null, createdAt: new Date().toISOString(),
        }
        // The file GC deletes audio by `last_seen_at` alone; when the source page
        // is no longer live, a tick between its ref scan and its delete would
        // remove the files this write is about to point at. Best-effort.
        try {
          await taskDb.danhDauDaThay(nguon.fileIds, new Date())
        } catch (e) {
          console.error('[agent-tasks] danhDauDaThay failed before reuse', e)
        }
        // A throw (parser, Postgres) must not leave the task `dang_chay` until the
        // sweep: the task already exists, so the caller still gets its task id and sees `loi`.
        let ma: string | null
        try {
          const blocks = chuyenDoi.markdownToBlocks('## Lồng tiếng\n\n```dubtrack\n' + nguon.source + '\n```\n')
          const ket = await ghiKetQua(chuyenDoi, username, task, blocks)
          ma = 'ma' in ket ? ket.ma : null
        } catch (e) {
          console.error('[agent-tasks] long_tieng reuse threw', e)
          ma = 'store_failed'
          try {
            await taskDb.doiTrangThaiTask(username, id, { tu: 'dang_chay', den: 'loi', loi: 'store_failed' })
          } catch (e2) {
            console.error('[agent-tasks] could not mark the reuse task loi; the sweep will', e2)
          }
        }
        if (ma !== null) {
          console.error('[agent-tasks] long_tieng reuse failed', { task: id, pageId, dungLaiTu: nguon.pageId, ma })
        }
        return { ket: 'dung_lai', id }
      }
    }
    // After the reuse branch on purpose: a reused dub costs the worker nothing, so it
    // neither counts toward the cap nor is blocked by it. Non-admins insert through the
    // atomic cap check so parallel posts cannot slip past the limit; admins are exempt.
    const taoMoi = { id, username, loai: 'long_tieng' as const, pageId, prompt: '', duLieu, bangHash }
    if (laAdmin) {
      await taskDb.taoTask(taoMoi)
    } else if (!(await taskDb.taoTaskTrongTranNgay(taoMoi, deps.tran.longTiengNgay))) {
      return { ket: 'het_luot' }
    }
    return { ket: 'tao', id }
  }

  /** After a `phu_de` that carries `longTiengSau` finishes, creates the dubbing for the
   *  task's owner: the standalone /dubbing app has no mounted block to chain it client-side.
   *  Never throws: the subtitles are already written, so /xong's answer must not depend on the chain. */
  const chuoiLongTieng = async (chuyenDoi: BoChuyenDoi, username: string, task: AgentTask): Promise<void> => {
    try {
      const sau = task.duLieu?.longTiengSau
      const giong = typeof sau === 'object' && sau !== null ? (sau as { giong?: unknown }).giong : undefined
      const videoId = task.duLieu?.videoId
      if (typeof giong !== 'string' || typeof videoId !== 'string') {
        // kiemTask validated this at submit time, so stored data without string voice and video id is corrupt.
        console.error('[agent-tasks] chain long_tieng skipped: stored longTiengSau.giong or videoId is not a string', { task: task.id, username, pageId: task.pageId })
        return
      }
      const duLieu = { videoId, giong }
      // A visible failed row, so the owner's poll shows why no dubbing followed.
      const hangLoi = async (ma: string) => {
        const id = chuyenDoi.createId()
        await taskDb.taoTask({ id, username, loai: 'long_tieng', pageId: task.pageId, prompt: '', duLieu, trangThai: 'dang_chay' })
        await taskDb.doiTrangThaiTask(username, id, { tu: 'dang_chay', den: 'loi', loi: ma })
      }
      // The module may have been switched off after the submit; the POST route's gate does not run for the chain.
      if (deps.dubbing === false) return await hangLoi('dubbing_tat')
      if (laIdGiongLocal(giong) && !(await taskDb.coGiongLocal(giong))) return await hangLoi('giong_local_khong_con')
      const laAdmin = (await taskDb.docNguoiDung(username))?.role === 'admin'
      // The operator may have switched the feature off for non-admins since the submit; the POST route's
      // gate does not run for the chain, so without this a paid worker job would still start.
      if (!laAdmin && !deps.dubbingMoChoUser) return await hangLoi('forbidden')
      // The owner may have been demoted since the submit-time check; a paid voice must not ride the user cap.
      if (!laAdmin && !laGiongMienPhi(giong)) return await hangLoi('giong_chi_admin')
      const r = await taoTaskLongTieng(chuyenDoi, username, task.pageId, duLieu, laAdmin)
      if (r.ket === 'het_luot') await hangLoi('het_luot_ngay')
    } catch (e) {
      console.error('[agent-tasks] chain long_tieng failed', { task: task.id, username, pageId: task.pageId }, e)
    }
  }

  app.post('/api/agent/tasks', async (c) => {
    const chuyenDoi = agent.layChuyenDoi()
    if (chuyenDoi === null) return loi(c, 'not_found', 404)
    const body = await docJson(c)
    if (body === null) return loi(c, 'invalid_body', 400)
    const { pageId } = body
    const hopLe = kiemTask({ loai: body.loai, prompt: body.prompt, duLieu: body.duLieu }, TRAN_PROMPT)
    if (hopLe === null) return loi(c, 'invalid_body', 400)
    if (typeof pageId !== 'string' || pageId.length === 0) return loi(c, 'invalid_body', 400)
    const username = c.get('username')
    if (!(await danhSachSong(username)).some((p) => p.id === pageId)) return loi(c, 'not_found', 404)
    // Route này rời cổng chiAdmin (app.ts), nên quyền của user thường được chốt
    // ở đây: cờ bật, chỉ phụ đề/lồng tiếng, chỉ giọng miễn phí.
    const laAdmin = (await taskDb.docNguoiDung(username))?.role === 'admin'
    const giongKiem = giongCanKiem(hopLe)
    // Before the role gate on purpose: a disabled module answers the same to everyone,
    // and no row is written for work no worker is meant to take.
    const taoLongTieng = hopLe.loai === 'long_tieng' || (hopLe.loai === 'phu_de' && hopLe.duLieu.longTiengSau !== undefined)
    if (deps.dubbing === false && taoLongTieng) {
      return c.json({ error: 'dubbing_tat', message: 'Dubbing is turned off on this server.' }, 404)
    }
    if (!laAdmin) {
      if (!deps.dubbingMoChoUser || hopLe.loai === 'viet_bai') {
        return c.json({ error: 'forbidden', message: THONG_DIEP_CHI_ADMIN }, 403)
      }
      if (giongKiem !== null && !laGiongMienPhi(giongKiem)) {
        return c.json({ error: 'giong_chi_admin', message: 'OpenAI voices are for administrators only.' }, 403)
      }
    }
    // Danh sách giọng local do dub-worker sở hữu và có thể co lại bất kỳ lúc nào:
    // task trỏ vào giọng đã xoá phải chết ở đây, không xếp hàng rồi hỏng ở worker.
    if (giongKiem !== null && laIdGiongLocal(giongKiem) && !(await taskDb.coGiongLocal(giongKiem))) {
      return loi(c, 'giong_local_khong_con', 400)
    }
    if (hopLe.loai === 'long_tieng') {
      const r = await taoTaskLongTieng(chuyenDoi, username, pageId, hopLe.duLieu, laAdmin)
      if (r.ket === 'het_luot') return c.json({ error: 'het_luot_ngay', message: THONG_DIEP_HET_LUOT_NGAY }, 429)
      return c.json({ id: r.id }, 201)
    }
    const id = chuyenDoi.createId()
    const taoMoi = { id, username, loai: hopLe.loai, pageId, prompt: hopLe.prompt, duLieu: hopLe.duLieu, bangHash: null }
    if (laAdmin) {
      await taskDb.taoTask(taoMoi)
    } else if (!(await taskDb.taoTaskTrongTranNgay(taoMoi, deps.tran.longTiengNgay))) {
      return c.json({ error: 'het_luot_ngay', message: THONG_DIEP_HET_LUOT_NGAY }, 429)
    }
    // Background push to the worker, after the row exists; the task is already stored,
    // so nothing here may delay or fail the 201 (the 20 s scan resends).
    if (hopLe.loai === 'viet_bai' && deps.taskWebhook != null) {
      try {
        deps.taskWebhook.guiNen(id)
      } catch (e) {
        console.error('[agent-tasks] task webhook send could not start; the scan will send', { task: id }, e)
      }
    }
    return c.json(hopLe.loai === 'phu_de' && hopLe.duLieu.longTiengSau !== undefined ? { id, longTiengSau: true } : { id }, 201)
  })

  const laAdminGoi = async (c: Context<Env>) => (await taskDb.docNguoiDung(c.get('username')))?.role === 'admin'

  // The dub-worker polls with one admin key, so an admin acts on the task's owner
  // (their pages, files and refs); any other caller stays on their own tasks.
  const chuHieuLuc = async (c: Context<Env>, id: string): Promise<string> => {
    const username = c.get('username')
    if (!(await laAdminGoi(c))) return username
    return (await taskDb.layChuTask(id))?.username ?? username
  }

  app.get('/api/agent/tasks', async (c) => {
    const trangThai = c.req.query('trangThai')
    if (trangThai !== 'cho') return loi(c, 'invalid_body', 400)
    const tasks = await laAdminGoi(c) ? await taskDb.layTasksChoMoiChu() : await taskDb.layTasksCho(c.get('username'))
    return c.json({ tasks: tasks.map(baoTask) })
  })

  app.get('/api/agent/tasks/:id', async (c) => {
    const task = await taskDb.layTask(c.get('username'), c.req.param('id'))
    if (task === null) return loi(c, 'not_found', 404)
    return c.json({ task: baoTask(task) })
  })

  app.post('/api/agent/tasks/:id/nhan', async (c) => {
    const id = c.req.param('id')
    const username = await chuHieuLuc(c, id)
    const task = await taskDb.layTask(username, id)
    if (task === null) return loi(c, 'not_found', 404)
    const oke = await taskDb.nhanTask(username, id)
    if (!oke) return loi(c, 'da_nhan', 409)
    return c.json({})
  })

  // The worker publishes each finished chunk as a cumulative manifest so the owner's
  // player can start before /xong. Only a manifest that extends the stored one is
  // accepted, otherwise the player could not extend playback in place.
  app.post('/api/agent/tasks/:id/tien-do', async (c) => {
    const id = c.req.param('id')
    const username = await chuHieuLuc(c, id)
    try {
      let task = await taskDb.layTask(username, id)
      if (task === null) return loi(c, 'not_found', 404)
      if (task.loai !== 'long_tieng' || task.trangThai !== 'dang_chay') return loi(c, 'khong_dang_chay', 409)

      const body = await docJson(c)
      if (body === null || body.manifest === undefined) return loi(c, 'invalid_body', 400)
      if (Buffer.byteLength(JSON.stringify(body.manifest), 'utf8') > TRAN_MARKDOWN_BYTES) return loi(c, 'payload_too_large', 413)
      const dubtrack = docManifestDubtrack(body.manifest)
      if (dubtrack === null) return loi(c, 'invalid_body', 400)

      const coSan = new Set(await taskDb.locFileCuaOwner(username, dubtrack.fileIds))
      if (!dubtrack.fileIds.every((f) => coSan.has(f))) return loi(c, 'file_khong_ton_tai', 400)

      // The write is a compare-and-set on the value read. When it loses, another post
      // landed in between: judge this manifest again against that one, so only a real
      // non-extension gets the 4xx (the worker stops posting for the rest of the dub on it).
      for (let lan = 0; lan < SO_LAN_GHI_TAM; lan++) {
        if (task.ketQuaTam !== null && !laPhanMoRong(task.ketQuaTam, body.manifest)) return loi(c, 'khong_noi_tiep', 409)
        if (await taskDb.ghiKetQuaTam(username, id, body.manifest, task.ketQuaTam)) return c.json({})
        task = await taskDb.layTask(username, id)
        if (task === null || task.loai !== 'long_tieng' || task.trangThai !== 'dang_chay') return loi(c, 'khong_dang_chay', 409)
      }
      // Still contended: a 5xx is "skip this one" for the worker, the next chunk repairs it.
      return loi(c, 'store_failed', 503)
    } catch (e) {
      console.error('[agent-tasks] tien-do: Postgres threw', { task: id }, e)
      return loi(c, 'store_failed', 503)
    }
  })

  app.post('/api/agent/tasks/:id/xong', async (c) => {
    const chuyenDoi = agent.layChuyenDoi()
    if (chuyenDoi === null) return loi(c, 'not_found', 404)
    const id = c.req.param('id')
    const username = await chuHieuLuc(c, id)
    const task = await taskDb.layTask(username, id)
    if (task === null) return loi(c, 'not_found', 404)

    const body = await docJson(c)
    const markdown = body?.markdown
    if (body === null || typeof markdown !== 'string' || markdown.trim() === '')
      return loi(c, 'invalid_body', 400)
    if (Buffer.byteLength(markdown, 'utf8') > TRAN_MARKDOWN_BYTES) return loi(c, 'payload_too_large', 413)
    const noiDung = goFenceBao(markdown)
    if (noiDung.trim() === '') return loi(c, 'invalid_body', 400)

    // Trang có thể đã bị xoá SAU khi task được tạo/nhan — ghiDoc không biết
    // trang đã rời workspace nên vẫn "ghi thành công" vào một doc mồ côi.
    // Kiểm tường minh TRƯỚC khi đụng gì, khớp khuôn liveness của
    // agentApi.ts (404 not_found khi trang không sống).
    if (!(await danhSachSong(username)).some((p) => p.id === task.pageId)) {
      await taskDb.doiTrangThaiTask(username, id, { tu: 'dang_chay', den: 'loi', loi: 'trang_da_xoa' })
      return loi(c, 'not_found', 404)
    }

    // Phân tích markdown TRƯỚC bước chuyển trạng thái. `markdownToBlocks` là
    // hàm THUẦN (không side-effect) nhưng CÓ THỂ NÉM — nó là parser markdown
    // của BlockNote, ăn tới 1 MiB do LLM sinh ra. Chạy sau CAS thì một lỗi
    // phân tích sẽ tiêu mất task ở trạng thái 'xong' rỗng ruột; chạy trước thì
    // worker nhận 400 và gửi lại được vì task vẫn nguyên ở 'dang_chay'.
    //
    // Từ chỗ parse markdown này tới CAS 'dang_chay'→'xong' dưới đây, đoạn code
    // có ĐÚNG MỘT side effect: cú lật `file_khong_ton_tai` của nhánh
    // `long_tieng` ngay sau đây (kiểm `trang_da_xoa` ở TRÊN markdownToBlocks
    // là một CAS khác, tách biệt, không tính vào đoạn này). Không phải ngoại
    // lệ tình cờ với "thuần" ở trên — worker coi `/xong` là bước CUỐI và không
    // bao giờ gọi lại, nên nếu không lật ngay tại đây, một manifest trỏ file
    // lạ chỉ kẹt task ở 'dang_chay' cho tới khi job quét treo dọn theo TTL 90
    // phút; lật sớm để worker nhận 400 rõ ràng và có thể sửa/gửi
    // lại ngay thay vì chờ TTL.
    const tach = task.loai === 'viet_bai' ? tachFrontMatter(noiDung) : null
    const baiViet = tach?.baiViet ?? noiDung
    if (baiViet.trim() === '') return loi(c, 'invalid_body', 400)
    let blocks: unknown[]
    try {
      blocks = chuyenDoi.markdownToBlocks(baiViet)
    } catch (e) {
      console.error('[agent-tasks] markdownToBlocks ném khi /xong', e)
      return loi(c, 'invalid_body', 400)
    }

    const ketQua = await ghiKetQua(chuyenDoi, username, task, blocks, tach?.meta)
    if ('ma' in ketQua) return loi(c, ketQua.ma, ketQua.status)
    // Only the call that won the CAS reaches here; a retried /xong got 409 above.
    if (task.loai === 'phu_de') await chuoiLongTieng(chuyenDoi, username, task)
    return c.json(tach === null ? {} : { canhBao: [...tach.canhBao, ...ketQua.canhBao] })
  })

  app.post('/api/agent/tasks/:id/loi', async (c) => {
    const id = c.req.param('id')
    const username = await chuHieuLuc(c, id)
    const task = await taskDb.layTask(username, id)
    if (task === null) return loi(c, 'not_found', 404)
    const body = await docJson(c)
    const thongBao = body?.thongBao
    if (body === null || typeof thongBao !== 'string' || thongBao.length === 0)
      return loi(c, 'invalid_body', 400)
    const oke = await taskDb.doiTrangThaiTask(username, id, { tu: 'dang_chay', den: 'loi', loi: thongBao })
    if (!oke) return loi(c, 'sai_trang_thai', 409)
    return c.json({})
  })
}
