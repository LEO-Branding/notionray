// src/ai/taskApi.ts
//
// Gửi task "AI viết bài (chạy nền)" (worker qua webhook workflow) và theo dõi trạng thái bằng
// poll — đối xứng `goiAiStream.ts` (key lấy từ cài đặt sync sẵn có) nhưng
// KHÔNG streaming: worker chạy nền, kết quả tự về trang qua
// sync, client chỉ cần biết XONG hay LỖI để đẩy toast.
import { urlServer } from '../lib/gocServer'
import { t } from '../i18n/dich'
import { readSyncSettings } from '../sync/syncStore'
// `LoiAi` DÙNG CHUNG với `goiAiStream.ts`, không định nghĩa lại: hai file này
// đã cùng nằm trên nhánh "cần sync" của đồ thị import (cả hai import
// `readSyncSettings`), import thêm `LoiAi` từ đó không chạm module cấm nào
// mới — khác `Editor.tsx` (xem comment `YeuCauAiEditor` ở đó), nơi TUYỆT ĐỐI
// không được import bất kỳ export nào của file này lẫn `goiAiStream.ts`.
import { LoiAi } from './goiAiStream'
// Chỉ lấy KIỂU, và lấy từ `guiTaskNen.ts` chứ không khai lại: đó là nơi DUY
// NHẤT giữ `KetQuaTask` (xem docstring ở đó — nó phải sống ở một file mà
// `Editor.tsx` import được).
import type { KetQuaTask, LyDoMatTheoDoi } from './guiTaskNen'
// `docTaskTrang`/`TaskTrang` sống ở `taskTrang.ts` (file thuần, không import
// `sync/`) vì `ChipTaskAi.tsx` cũng cần kiểu này mà không được kéo theo
// `taskApi.ts` (module có side effect `fetch`).
import { chuHienThiLoiTask, docTaskTrang, type TaskTrang } from './taskTrang'

const MAC_DINH_INTERVAL_MS = 30_000

/** HTTP status KHÔNG BAO GIỜ tự khỏi — thử lại bao nhiêu lượt cũng vô ích, nên
 *  phải dừng và báo thay vì nuốt như lỗi mạng. Ca thật hay gặp nhất: người dùng
 *  tắt Đồng bộ (= THU HỒI khoá) trong lúc worker còn đang chạy → 401 mãi mãi. */
const STATUS_VINH_VIEN = new Set([400, 401, 403, 404])

/** Số lượt poll hỏng LIÊN TIẾP (mạng chập, 5xx, hoặc response lệch hình dạng)
 *  trước khi bỏ theo dõi và báo ra ngoài. Không có trần này thì một response sai
 *  hình dạng lặp lại (bug server, proxy chèn HTML) làm `setInterval` quay vĩnh
 *  viễn — không log, không lỗi, không ai biết. */
const TRAN_HONG_LIEN_TIEP = 10

const TRANG_THAI_HOP_LE = new Set(['cho', 'dang_chay', 'xong', 'loi'])

export type LoaiTask = 'viet_bai' | 'phu_de' | 'long_tieng'

/**
 * `duLieu` gắn theo ĐÚNG `loai`: mỗi nhánh `loai` chỉ nhận đúng
 * hình dạng `duLieu` của nó, nên gọi lệch cặp (`chayTask('phu_de', {videoId,
 * giong})`) đỏ ngay ở typecheck. Server không import được kiểu client
 * (`kiemTask` ở `server/src/duLieuTask.ts` validate runtime, không sinh type)
 * nên hợp đồng chỉ khoá được ở tầng này — một lệch cặp lọt qua đây chỉ lộ ra
 * ở HTTP 400 lúc chạy.
 */
export type YeuCauTask =
  | { loai: 'viet_bai'; pageId: string; prompt: string }
  | { loai: 'phu_de'; pageId: string; duLieu: { url: string; videoId: string; longTiengSau?: { giong: string } } }
  | { loai: 'long_tieng'; pageId: string; duLieu: { videoId: string; giong: string } }

/**
 * Mã lỗi từ server (`error` field của response, hoặc `task.loi` khi task kết
 * thúc ở trạng thái `loi`) → câu theo ngôn ngữ UI cho toast — cùng khuôn `copyLoi`
 * của `goiAiStream.ts`. Danh sách khớp `MaLoi` của `server/src/agentTasks.ts`
 * (cả route tạo task LẪN `/xong`/`/nhan` mà worker gọi) cộng `trang_da_xoa`
 * (chỉ xuất hiện trong `task.loi`, không phải mã HTTP — xem `agentTasks.ts`).
 * Getter chứ không phải chuỗi: tra lúc đọc để theo ngôn ngữ hiện hành.
 */
export const COPY_LOI_TASK: Record<string, string> = {
  get invalid_body() { return t('loiServer.invalid_body') },
  get not_found() { return t('loiServer.not_found') },
  get da_nhan() { return t('loiServer.da_nhan') },
  get sai_trang_thai() { return t('loiServer.sai_trang_thai') },
  get store_failed() { return t('loiServer.store_failed') },
  get payload_too_large() { return t('loiServer.payload_too_large') },
  get file_khong_ton_tai() { return t('loiServer.file_khong_ton_tai') },
  get trang_da_xoa() { return t('loiServer.trang_da_xoa') },
  get giong_local_khong_con() { return t('loiServer.giong_local_khong_con') },
  get het_luot_ngay() { return t('loiServer.het_luot_ngay') },
  get giong_chi_admin() { return t('loiServer.giong_chi_admin') },
  get dubbing_tat() { return t('loiServer.dubbing_tat') },
  get forbidden() { return t('loiServer.forbidden') },
}

/** Tra `COPY_LOI_TASK` AN TOÀN: object literal vẫn kế thừa `Object.prototype`,
 *  nên `COPY_LOI_TASK['constructor']`/`['toString']` trả về HÀM của prototype
 *  thay vì `undefined` — một mã lỗi trùng tên thuộc tính có sẵn sẽ qua lọt
 *  `?? …` (hàm là giá trị truthy) và biến thông báo `LoiAi` thành một Function
 *  thay vì chuỗi. `Object.hasOwn` chỉ nhìn thuộc tính CỦA CHÍNH object này. */
function layCopyLoiTask(ma: string): string | undefined {
  return Object.hasOwn(COPY_LOI_TASK, ma) ? COPY_LOI_TASK[ma] : undefined
}

/** `{ error?: string }` của thân response, khoan dung với thân không phải JSON. */
async function docMaLoi(res: Response): Promise<string | null> {
  try {
    const than = (await res.json()) as { error?: unknown }
    return typeof than.error === 'string' && than.error !== '' ? than.error : null
  } catch {
    return null
  }
}

/** Shared sender behind `guiTask` and `guiTaskPhuDeChuoi`: one error mapping, one shape check.
 *  Returns the parsed 201 body (`id` already validated); throws `LoiAi`. */
async function guiTaskTho(yeuCau: YeuCauTask): Promise<{ id: string; longTiengSau?: unknown }> {
  const { apiKey } = readSyncSettings()
  if (apiKey === null) throw new LoiAi(t('khung.ai.chuaKetNoi'))
  let res: Response
  try {
    res = await fetch(urlServer('/api/agent/tasks'), {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify(yeuCau),
    })
  } catch (error) {
    // `fetch` tự ném khi mất mạng/DNS hỏng — `TypeError('Failed to fetch')`,
    // chuỗi tiếng Anh của trình duyệt lọt thẳng ra toast nếu không bọc ở đây.
    // Log lỗi GỐC: CSP chặn request hay header hỏng ném ĐÚNG CÙNG `TypeError`
    // này, và câu tiếng Việt phía trên không phân biệt được hai ca — không có
    // dòng console này thì không cách nào chẩn đoán ngoài đoán.
    console.error('guiTask: fetch failed', error)
    throw new LoiAi(t('khung.ai.khongGoiDuocMayChu'))
  }
  if (!res.ok) {
    if (res.status === 401) throw new LoiAi(t('khung.chiaSe.api.keyHetHan'))
    const ma = await docMaLoi(res)
    throw new LoiAi((ma !== null ? layCopyLoiTask(ma) : undefined) ?? t('khung.ai.guiHttp', { ma: res.status }), ma)
  }
  // Kiểm hình dạng thay vì ép kiểu trần: `id` không phải chuỗi thì `guiTaskNen`
  // sẽ đi theo dõi một task `undefined` và poll mãi không bao giờ kết thúc.
  let than: { id?: unknown; longTiengSau?: unknown }
  try {
    than = (await res.json()) as { id?: unknown; longTiengSau?: unknown }
  } catch {
    throw new LoiAi(t('khung.ai.phanHoiKhongDoc'))
  }
  if (typeof than.id !== 'string' || than.id === '')
    throw new LoiAi(t('khung.ai.phanHoiKhongHopLe'))
  return { id: than.id, longTiengSau: than.longTiengSau }
}

/** Send any task type to the queue (`POST /api/agent/tasks`). Returns the task id; throws `LoiAi`. */
export async function guiTask(yeuCau: YeuCauTask): Promise<string> {
  return (await guiTaskTho(yeuCau)).id
}

/** One `phu_de` task that makes the server chain the dub after the subtitles land. An old server
 *  ignores `longTiengSau` and answers `{ id }` without the echo, so `longTiengSau: false` means
 *  "subtitles only, no dub will follow". */
export async function guiTaskPhuDeChuoi(
  pageId: string, url: string, videoId: string, giong: string,
): Promise<{ id: string; longTiengSau: boolean }> {
  const than = await guiTaskTho({ loai: 'phu_de', pageId, duLieu: { url, videoId, longTiengSau: { giong } } })
  return { id: than.id, longTiengSau: than.longTiengSau === true }
}

/** Server error code (or stored `task.loi`) → sentence in the UI language; unknown codes pass through. */
export function thongDiepLoiTask(ma: string): string {
  return layCopyLoiTask(ma) ?? chuHienThiLoiTask(ma)
}

/** Danh sách giọng local (`GET /api/agent/giong-local`, chỉ admin). KHÔNG BAO GIỜ
 *  ném hay toast: bộ chọn giọng vẫn dùng được với giọng có sẵn khi danh sách
 *  này không lấy được (không phải admin, server cũ, mất mạng) → trả `[]`. */
export async function docGiongLocal(): Promise<{ id: string; ten: string }[]> {
  return (await docGiongLocalKemTrangThai()).ds
}

/** Như `docGiongLocal` nhưng nói rõ danh sách có lấy được không: `taiDuoc: false` (chưa có key,
 *  mất mạng, server từ chối, body hỏng) khác với một danh sách rỗng thật, nên nơi gọi không được
 *  kết luận "không có giọng nào" từ nó. */
export async function docGiongLocalKemTrangThai(): Promise<{ ds: { id: string; ten: string }[]; taiDuoc: boolean }> {
  const hong = { ds: [], taiDuoc: false }
  const { apiKey } = readSyncSettings()
  if (apiKey === null) return hong
  let res: Response
  try {
    res = await fetch(urlServer('/api/agent/giong-local'), { headers: { Authorization: `Bearer ${apiKey}` } })
  } catch (error) {
    console.error('docGiongLocal: fetch failed', error)
    return hong
  }
  if (!res.ok) return hong
  let than: { giong?: unknown } | null
  try {
    than = (await res.json()) as { giong?: unknown } | null
  } catch {
    return hong
  }
  if (!Array.isArray(than?.giong)) return hong
  const ds: { id: string; ten: string }[] = []
  for (const m of than.giong) {
    const g = m as { id?: unknown; ten?: unknown } | null
    if (typeof g?.id === 'string' && typeof g.ten === 'string') ds.push({ id: g.id, ten: g.ten })
  }
  return { ds, taiDuoc: true }
}

/** Gửi một task "viết bài" cho worker. Trả `id` task; ném `LoiAi` khi hỏng. */
export function guiTaskAi(pageId: string, yeuCau: string): Promise<string> {
  return guiTask({ loai: 'viet_bai', pageId, prompt: yeuCau })
}

/**
 * Poll `GET /api/agent/tasks/:id` mỗi `intervalMs` (mặc định 30s) cho tới khi
 * task kết thúc (`xong`/`loi`), rồi gọi `onKetThuc` đúng MỘT LẦN và tự dừng.
 * Trả về hàm huỷ theo dõi (`clearInterval`).
 *
 * Lỗi TẠM THỜI (mạng chập, 5xx, response lệch hình dạng) bị nuốt và thử lại ở
 * lượt sau — khác `guiTaskAi`: đây không phải lượt gọi có người chờ kết quả
 * ngay, ném ra chỉ làm mất theo dõi một task vẫn đang chạy tốt ở server. Nhưng
 * "nuốt" KHÔNG có nghĩa là im vĩnh viễn: hỏng liên tiếp quá `TRAN_HONG_LIEN_TIEP`
 * lượt, hoặc gặp lỗi VĨNH VIỄN (401/403/404, tắt đồng bộ) thì dừng poll và báo
 * qua `onKetThuc` — im lặng mãi mãi trông y hệt "task vẫn đang chạy".
 */
export function theoDoiTaskAi(
  id: string,
  onKetThuc: (kq: KetQuaTask) => void,
  intervalMs: number = MAC_DINH_INTERVAL_MS,
  onTienDo?: (ketQuaTam: unknown) => void,
): () => void {
  let hongLienTiep = 0
  let tamCuoi: string | null = null
  let daBao = false
  // Polls overlap (async fetch per tick), so a response can land after the end or
  // after the caller cancelled; both must silence every callback.
  let daHuy = false
  const dung = (): void => clearInterval(handle)
  const ketThuc = (kq: KetQuaTask): void => {
    if (daBao || daHuy) return
    daBao = true
    dung()
    onKetThuc(kq)
  }
  /** Bỏ theo dõi vì KHÔNG THỂ biết kết quả nữa — nhánh RIÊNG, không phải
   *  "Agent báo lỗi": chính client mới là bên mất dấu, còn task có thể vẫn
   *  đang chạy tốt. Vẫn đi qua `onKetThuc` vì đó là kênh báo duy nhất người
   *  gọi có. */
  const boTheoDoi = (viSao: LyDoMatTheoDoi, maHttp?: number): void => ketThuc({ loai: 'boTheoDoi', viSao, maHttp })
  const demHong = (viSao: LyDoMatTheoDoi, maHttp?: number): void => {
    hongLienTiep += 1
    if (hongLienTiep >= TRAN_HONG_LIEN_TIEP) boTheoDoi(viSao, maHttp)
  }

  const handle = setInterval(() => {
    void (async () => {
      const { apiKey } = readSyncSettings()
      // Tắt Đồng bộ giữa chừng = thu hồi khoá; mọi lượt sau đều vô vọng.
      if (apiKey === null) {
        boTheoDoi('tat_dong_bo')
        return
      }
      try {
        const res = await fetch(urlServer(`/api/agent/tasks/${id}`), {
          headers: { Authorization: `Bearer ${apiKey}` },
        })
        if (!res.ok) {
          if (STATUS_VINH_VIEN.has(res.status)) {
            if (res.status === 401) boTheoDoi('key_het_han')
            else boTheoDoi('http', res.status)
          } else {
            demHong('http', res.status)
          }
          return
        }
        const { task } = (await res.json()) as {
          task?: { trangThai?: unknown; loi?: unknown; ketQuaTam?: unknown }
        }
        const trangThai = task?.trangThai
        // Kiểm hình dạng thay vì tin ép kiểu: `trangThai` lệch (bug server,
        // proxy chèn HTML) từng làm vòng poll quay vĩnh viễn trong im lặng.
        if (typeof trangThai !== 'string' || !TRANG_THAI_HOP_LE.has(trangThai)) {
          demHong('trang_thai_hong')
          return
        }
        hongLienTiep = 0
        // Only a running task carries a partial result; after `ketThuc` the final
        // result is read from the page, so a late partial must never reach the caller.
        if (!daBao && !daHuy && trangThai === 'dang_chay' && onTienDo !== undefined && task?.ketQuaTam != null) {
          const dang = JSON.stringify(task.ketQuaTam)
          if (dang !== tamCuoi) {
            tamCuoi = dang
            onTienDo(task.ketQuaTam)
          }
        }
        if (trangThai === 'xong') ketThuc({ loai: 'xong' })
        // Server hứa task 'loi' luôn kèm thông báo (`mapAgentTask` ép), nhưng
        // đây là ranh giới mạng — hàng cũ, proxy lạ, bản server cũ hơn đều có
        // thể trả thiếu. Chỗ này là nơi cuối cùng còn vá được.
        else if (trangThai === 'loi') {
          const maLoi = typeof task?.loi === 'string' && task.loi !== '' ? task.loi : null
          // Dịch mã (`store_failed`/`trang_da_xoa`…) qua `COPY_LOI_TASK` — mã lạ
          // (hàng cũ, worker khác) giữ NGUYÊN VĂN thay vì rơi về "không rõ": ít
          // nhất còn cái để người dùng dán vào issue.
          ketThuc({ loai: 'loi', thongBao: maLoi === null ? chuHienThiLoiTask(null) : layCopyLoiTask(maLoi) ?? chuHienThiLoiTask(maLoi) })
        }
      } catch {
        // Lỗi mạng — im lặng thử lượt sau, nhưng vẫn đếm để không im vĩnh viễn.
        demHong('mang')
      }
    })()
  }, intervalMs)
  return () => {
    daHuy = true
    dung()
  }
}

/** Task của một trang cho chip header — `GET /api/ai/tasks?pageId=`.
 *  Ném `LoiAi` như `guiTaskAi`; caller (ChipTaskAi) nuốt và thử lượt sau. */
export async function layTasksTrang(pageId: string): Promise<TaskTrang[]> {
  const { apiKey } = readSyncSettings()
  if (apiKey === null) throw new LoiAi(t('khung.ai.chuaKetNoi'))
  const res = await fetch(urlServer(`/api/ai/tasks?pageId=${encodeURIComponent(pageId)}`), {
    headers: { Authorization: `Bearer ${apiKey}` },
  })
  if (!res.ok) {
    // Cùng luật với `guiTaskAi`: 401 là khoá bị thu hồi/hết hạn — poll lại
    // không tự khỏi, phải nói rõ nguyên nhân. Caller ChipTaskAi
    // vẫn nuốt để chip không toast dồn dập, nhưng thông điệp đúng khi nó nổi lên.
    if (res.status === 401) throw new LoiAi(t('khung.chiaSe.api.keyHetHan'))
    throw new LoiAi(t('khung.ai.docHttp', { ma: res.status }))
  }
  const than = (await res.json()) as { tasks?: unknown }
  if (!Array.isArray(than.tasks)) throw new LoiAi(t('khung.ai.danhSachKhongHopLe'))
  return than.tasks.map(docTaskTrang).filter((t): t is TaskTrang => t !== null)
}

const CON_SONG = new Set(['cho', 'dang_chay'])
const laObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null

/** The page's running `long_tieng` task for `videoId`, so a reloaded YouTube block can poll it again.
 *  The page list (`/api/ai/tasks`, newest first, at most 20) carries no `duLieu`, so each running dub is read
 *  until one matches; a page rarely has more than one. Best effort: any failure is `null`, the block only
 *  loses the progressive part, the page block still lands on /xong. */
export async function timTaskLongTiengDangChay(pageId: string, videoId: string): Promise<string | null> {
  const { apiKey } = readSyncSettings()
  if (apiKey === null) return null
  const headers = { Authorization: `Bearer ${apiKey}` }
  try {
    const res = await fetch(urlServer(`/api/ai/tasks?pageId=${encodeURIComponent(pageId)}`), { headers })
    if (!res.ok) return null
    const than = (await res.json()) as { tasks?: unknown }
    if (!Array.isArray(than.tasks)) return null
    const ungVien = than.tasks.filter(
      (t): t is { id: string } =>
        laObject(t) && typeof t.id === 'string' && t.loai === 'long_tieng' && CON_SONG.has(t.trangThai as string),
    )
    for (const { id } of ungVien) {
      const r = await fetch(urlServer(`/api/agent/tasks/${encodeURIComponent(id)}`), { headers })
      if (!r.ok) continue
      const task = ((await r.json()) as { task?: unknown }).task
      if (laObject(task) && CON_SONG.has(task.trangThai as string) && laObject(task.duLieu) && task.duLieu.videoId === videoId)
        return id
    }
    return null
  } catch (error) {
    console.error('timTaskLongTiengDangChay: fetch failed', error)
    return null
  }
}
