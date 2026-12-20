// src/ai/guiTaskNen.ts
//
// Logic thuần cho nhánh 'nen' của card AI (gửi task viết bài + bắt đầu theo
// dõi) — tách khỏi Editor.tsx để test không cần dựng DOM/BlockNote thật,
// cùng lý do `aiTrigger.ts`. `guiTaskAi`/`theoDoiTaskAi` được TIÊM qua tham số
// (không tự import) nên file này KHÔNG chạm `sync/syncStore` — Editor.tsx
// (nằm trên đồ thị bundle công khai, xem comment `YeuCauAiEditor` trong đó)
// import file này AN TOÀN dù không được import `taskApi.ts`/`goiAiStream.ts`.
import { t } from '../i18n/dich'
import type { ToneThongBao } from './tone'
/**
 * Kết cục của một task nền, nhìn từ phía client. Ba nhánh chứ không phải hai:
 *
 * - `xong` — worker viết xong, bài đã vào trang (thường là THAY nội dung, bản
 *   cũ ở trang con "Bản trước").
 * - `loi` — **worker báo lỗi**; `thongBao` là lời của nó (hoặc của job quét
 *   task treo ở server), luôn có chữ.
 * - `boTheoDoi` — client KHÔNG THỂ biết kết quả nữa (khoá bị thu hồi, mạng
 *   hỏng kéo dài). Task vẫn có thể đang chạy tốt ở server.
 *
 * Gộp hai nhánh cuối làm một là lý do toast từng đọc thành *"Agent báo lỗi:
 * không theo dõi được task nữa…"* — nghịch nghĩa, vì worker không báo gì cả.
 *
 * Kiểu này sống ở đây, KHÔNG phải ở `taskApi.ts`: file này không chạm
 * `sync/syncStore` nên `Editor.tsx` (trên đồ thị bundle công khai) import được,
 * còn `taskApi.ts` thì không. Trước đó nó bị chép tay ở cả ba nơi, và không gì
 * bắt được khi ba bản trôi khỏi nhau.
 */
export type KetQuaTask =
  | { loai: 'xong' }
  | { loai: 'loi'; thongBao: string }
  | { loai: 'boTheoDoi'; viSao: LyDoMatTheoDoi; maHttp?: number }

/** Vì sao client bỏ theo dõi, dạng mã để chữ dịch theo ngôn ngữ UI lúc hiện. */
export type LyDoMatTheoDoi = 'tat_dong_bo' | 'key_het_han' | 'http' | 'trang_thai_hong' | 'mang'

const KHOA_LY_DO = {
  tat_dong_bo: 'editor.ai.lyDo.tatDongBo',
  key_het_han: 'editor.ai.lyDo.keyHetHan',
  http: 'editor.ai.lyDo.http',
  trang_thai_hong: 'editor.ai.lyDo.trangThaiHong',
  mang: 'editor.ai.lyDo.mang',
} as const

/** Lý do mất theo dõi bằng chữ. Nằm ở đây, không ở `taskApi.ts`, vì file này thuộc đồ thị `/p/` (khoá `editor.*`). */
export function moTaLyDo(kq: { viSao: LyDoMatTheoDoi; maHttp?: number }): string {
  return t(KHOA_LY_DO[kq.viSao], { ma: kq.maHttp ?? '' })
}

export interface GuiTaskNenDeps {
  guiTaskAi: (pageId: string, yeuCau: string) => Promise<string>
  theoDoiTaskAi: (id: string, onKetThuc: (kq: KetQuaTask) => void) => () => void
  onThongBao: (message: string, tone: ToneThongBao) => void
  /**
   * Đọc CÒN TƯƠI (không snapshot ở đầu hàm) tại mỗi mốc SAU một `await` và
   * trong CHÍNH callback `onKetThuc` — component gọi hàm này (Editor.tsx) có
   * thể unmount (đổi trang, `key={pageMeta.id}` remount CHỦ Ý — xem Main.tsx)
   * ngay trong lúc `guiTaskAi` còn đang bay hoặc trong lúc một lượt poll đang
   * bay. Không guard: cleanup effect của component chạy TRƯỚC khi promise
   * resolve (ref theo dõi task lúc đó còn null nên cleanup không huỷ được
   * gì), rồi promise resolve muộn mới bắt đầu poll — không còn ai cầm handle
   * để huỷ nữa, `setInterval` rò vĩnh viễn, và toast bật trễ cho một trang
   * người dùng đã rời khỏi.
   */
  daThao: () => boolean
}

/**
 * Gửi task nền rồi bắt đầu theo dõi. Trả hàm huỷ theo dõi (để lưu vào ref của
 * component), hoặc `null` nếu không bắt đầu theo dõi được (gửi lỗi, hoặc
 * component đã unmount trước khi kịp làm gì thêm — xem `daThao` ở trên).
 */
export async function guiTaskNen(
  pageId: string,
  yeuCau: string,
  deps: GuiTaskNenDeps,
): Promise<(() => void) | null> {
  const { guiTaskAi, theoDoiTaskAi, onThongBao, daThao } = deps
  let id: string
  try {
    id = await guiTaskAi(pageId, yeuCau)
  } catch (error) {
    if (daThao()) return null
    onThongBao(error instanceof Error ? error.message : t('editor.ai.task.guiThatBai'), 'loi')
    return null
  }
  if (daThao()) return null
  onThongBao(t('editor.ai.task.daGui'), 'ok')
  return theoDoiTaskAi(id, (kq) => {
    if (daThao()) return
    if (kq.loai === 'xong') {
      onThongBao(t('editor.ai.task.daXong'), 'ok')
    } else if (kq.loai === 'loi') {
      onThongBao(t('editor.ai.task.agentLoi', { thongBao: kq.thongBao }), 'loi')
    } else {
      // Tone vẫn là 'loi' (có chuyện không ổn), nhưng câu chữ phải nói đúng ai
      // hỏng: task có thể vẫn đang chạy, nội dung vẫn có thể tự về.
      onThongBao(
        t('editor.ai.task.matTheoDoi', { lyDo: moTaLyDo(kq) }),
        'loi',
      )
    }
  })
}
