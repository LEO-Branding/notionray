import type { KetQuaTask } from '../../../ai/guiTaskNen'
import type { ToneThongBao } from '../../../ai/tone'

/**
 * Gửi một task nền cho worker. Kiểu khai LẠI ở đây thay vì import `YeuCauTask`
 * từ `src/ai/taskApi.ts` một cách CỐ Ý: `taskApi.ts` import `sync/syncStore`,
 * thư mục CẤM trên đồ thị bundle trang công khai (`publicBundleIsolation.test.ts`)
 * — mà block này nằm trong `schema.ts`, thứ `Editor.tsx` (trên đúng đồ thị ấy)
 * import. Cùng lý do với `YeuCauAiEditor` trong `Editor.tsx`.
 *
 * Hẹp hơn `YeuCauTask` ở một chỗ (chỉ hai `loai` mà block này gửi được, không
 * có `viet_bai`) nhưng khớp `duLieu` theo TỪNG `loai` giống `YeuCauTask`:
 * mỗi nhánh `loai` chỉ nhận đúng hình dạng `duLieu` của nó, nên
 * gọi lệch cặp (`loai: 'phu_de'` với `duLieu` của `long_tieng`) đỏ ngay ở
 * typecheck thay vì lộ ra ở HTTP 400 lúc bấm nút.
 * Union hẹp hơn vẫn gán được cho hàm nhận `YeuCauTask` (tham số hàm so kiểu
 * PHẢN BIẾN): `taskApi.guiTask` là superset nên luôn gán được vào đây.
 */
export type GuiTask = (
  y:
    | { loai: 'phu_de'; pageId: string; duLieu: { url: string; videoId: string } }
    | { loai: 'long_tieng'; pageId: string; duLieu: { videoId: string; giong: string } },
) => Promise<string>

export interface YoutubeContext {
  pageId: string
  guiTask: GuiTask
  /**
   * `intervalMs` có mặt ở đây vì block gọi với 5 000 ms chứ không phải mặc định
   * 30 000 ms của `theoDoiTaskAi`: phụ đề của một video ngắn về sau vài chục
   * giây, chờ nửa phút mới biết là quá chậm cho một nút bấm tay.
   */
  theoDoiTaskAi: (
    id: string,
    onKetThuc: (kq: KetQuaTask) => void,
    intervalMs?: number,
    onTienDo?: (ketQuaTam: unknown) => void,
  ) => () => void
  thongBao: (message: string, tone: ToneThongBao) => void
  /**
   * Danh sách giọng VieNeu chạy local. TIÊM VÀO (từ `Main.tsx`, chỉ cho admin)
   * cùng lý do `GuiTask` ở trên: `taskApi.ts` bị cấm trên đồ thị bundle công khai.
   * Vắng mặt = không có nhóm giọng local.
   */
  docGiongLocal?: () => Promise<{ id: string; ten: string }[]>
  /**
   * Id of this page's running dub task for `videoId`, else null. Injected like `guiTask`; absent = a reloaded
   * block does not pick a running dub back up (it only hears it once /xong writes the page block).
   */
  timTaskLongTiengDangChay?: (videoId: string) => Promise<string | null>
  /** true = hide the paid OpenAI voices (the server refuses them for non-admins). Absent = shown. */
  anGiongOpenai?: boolean
}

/**
 * Cầu nối cấp module giữa `Editor.tsx` và render của block `youtube` — cùng
 * khuôn `cot/cotContext.ts`, `pageLinkBridge.ts`, `setHighlighterErrorHandler`.
 *
 * VÌ SAO KHÔNG PHẢI PROP: render của một custom block do BlockNote gọi, không
 * do cây React của app dựng — `Editor.tsx` không có đường nào truyền prop
 * xuống đó. Và schema (nơi khai block) được dựng MỘT LẦN ở cấp module, trước
 * khi biết trang nào đang mở hay người dùng có phải admin không.
 *
 * `null` = không có quyền gửi task (trang công khai, user thường, bản xem lịch
 * sử). Block đọc `null` thì chỉ hiện video, không nút nào.
 *
 * Một biến toàn cục cho cả app là ĐỦ vì mỗi lúc chỉ có một trang đang mở.
 */
let hienTai: YoutubeContext | null = null

/**
 * Danh sách người nghe — thứ `cot/cotContext.ts` không cần mà ở đây thì CÓ.
 *
 * Lý do: phía đọc context kia là một plugin ProseMirror chạy lại ở MỌI lượt vẽ,
 * còn phía đọc ở đây là một component React chỉ vẽ lại khi có lý do. Effect
 * `setYoutubeContext` của `Editor.tsx` chạy SAU khi BlockNoteView (component
 * con) đã mount và đã dựng node view của các block — effect con chạy trước
 * effect cha. Không có kênh báo, block đã render xong với `null` và đứng im:
 * trang vừa mở là không có nút nào cho tới khi người dùng gõ một phím.
 */
const nguoiNghe = new Set<() => void>()

/**
 * Giải URL file (/api/files/<id> trong Y.Doc luôn tương đối) ra URL tải được.
 * TIÊM VÀO từ `Editor.tsx` thay vì import `lib/gocServer.ts`: block này nằm
 * trong `schema.ts` nên bundle agent chạy ở server cũng kéo nó, mà bundle đó
 * không được chạm `gocServer.ts` (`khongGoiServerTuongDoi.test.ts`). Tách khỏi
 * `YoutubeContext` vì context là `null` với người xem thường, còn họ vẫn phải
 * tải được file lồng tiếng. Mặc định giữ nguyên URL.
 */
let giaiUrlTepHienTai: (url: string) => string = (url) => url

export function setGiaiUrlTep(fn: (url: string) => string): void {
  giaiUrlTepHienTai = fn
}

export function giaiUrlTep(url: string): string {
  return giaiUrlTepHienTai(url)
}

export function setYoutubeContext(ctx: YoutubeContext | null): void {
  if (ctx === hienTai) return
  hienTai = ctx
  // Chép trước khi lặp: người nghe được phép huỷ đăng ký ngay trong callback
  // (React làm đúng thế khi component unmount vì chính thay đổi này).
  for (const fn of [...nguoiNghe]) fn()
}

export function getYoutubeContext(): YoutubeContext | null {
  return hienTai
}

/** Đăng ký nghe context đổi; trả hàm huỷ. Dùng với `useSyncExternalStore`. */
export function onYoutubeContextDoi(fn: () => void): () => void {
  nguoiNghe.add(fn)
  return () => {
    nguoiNghe.delete(fn)
  }
}
