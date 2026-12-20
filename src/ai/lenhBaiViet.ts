// src/ai/lenhBaiViet.ts
//
// Hai hành động tầng nhanh của nút "AI bài viết":
// "Lên dàn ý" và "Điền SEO". Hàm thuần, deps TIÊM VÀO (khuôn `guiTaskNen.ts`)
// nên test không cần DOM/fetch; KHÔNG import `sync/`. Hợp đồng: LUÔN resolve —
// mọi lỗi được bắt và báo qua `onThongBao`, caller không cần try/catch.
import { t } from '../i18n/dich'
import type { ApiBaiViet } from './apDungDanY'
import type { KetQuaApDung } from './apDungKetQua'
import type { SeoBai } from '../collab/baiBlog'
import { docSeoTuAi } from './seoTuAi'
// `LoiAiDaDung` DÙNG CHUNG với `goiAiStream.ts`, không định nghĩa lại — cùng
// lý do `LoiAi` ở `taskApi.ts`. Import này KÉO THEO `sync/syncStore` (module
// đó có ở đầu `goiAiStream.ts`) nên câu "KHÔNG import sync/" ở docstring trên
// không còn tuyệt đối, NHƯNG chỉ là import KIỂU/CLASS ở cấp module — không
// module nào trong file này tự gọi `readSyncSettings`, `goiAi` vẫn TIÊM VÀO
// như cũ. Khác `Editor.tsx` (xem comment `YeuCauAiEditor` ở đó): nó nằm trên
// đồ thị bundle công khai nên TUYỆT ĐỐI không được import bất cứ gì từ đây
// lẫn `goiAiStream.ts`; `lenhBaiViet.ts`/`MenuAiBaiViet.tsx` thì không.
import { LoiAiDaDung } from './goiAiStream'
import type { ToneThongBao } from './tone'

export interface YeuCauAiBaiViet {
  cheDo: 'dan_y' | 'seo'
  yeuCau: ''
  noiDung: string
  tieuDe?: string
}
export type GoiAiBaiViet = (
  body: YeuCauAiBaiViet, onToken: (t: string) => void, signal?: AbortSignal,
) => Promise<string>

// Khai ở file LÁ `./tone` chứ không ở đây: `Editor.tsx` cũng cần kiểu này mà
// không được chạm file này (nó kéo `collab/`+`sync/` vào đồ thị bundle công
// khai). Re-export để mọi caller sẵn có — `MenuAiBaiViet`, `Main`, `App` —
// không phải đổi đường import.
export type { ToneThongBao } from './tone'

export interface LenhBaiVietDeps {
  goiAi: GoiAiBaiViet
  api: ApiBaiViet
  tieuDe: string
  onThongBao: (message: string, tone: ToneThongBao) => void
  signal?: AbortSignal
}

/** Cùng `TRAN_NGU_CANH` server; cắt GIỮ ĐẦU — ý tưởng nằm đầu trang. */
export const TRAN_NOI_DUNG_AI = 24_000

const thongBaoLoi = (error: unknown): string =>
  error instanceof Error && error.message !== '' ? error.message : t('editor.ai.card.thatBai')

/** Dừng chủ động là thông tin, mọi thứ khác là lỗi. Chỉ có nghĩa ở chỗ
 *  thấy được `LoiAiDaDung` — catch quanh `goiAi` (và lưới cuối của
 *  `MenuAiBaiViet`); ba lời gọi vào editor/Y.Doc (`docMarkdown`, `chenDanY`,
 *  `ghiSeo`) không bao giờ ném lớp này nên báo thẳng tone 'loi'. */
export const toneCuaLoi = (error: unknown): ToneThongBao => (error instanceof LoiAiDaDung ? 'tin' : 'loi')

/** Đọc toàn trang; rỗng → báo và trả `null` (không tốn một lượt AI cho trang
 *  trắng). `docMarkdown` là exporter BlockNote — nó NÉM khi gặp block thiếu
 *  dictionary, và lỗi đó thoát ra ngoài thì không gì báo cho người dùng
 *  (`MenuAiBaiViet` gọi bằng `void chay(...)`, không có handler
 *  `unhandledrejection` nào trong app). Export ĐƯỢC vì nhánh "Viết bản đầy đủ"
 *  cũng phải đi qua cùng cửa này. */
export function docNoiDungTrang(api: ApiBaiViet, onThongBao: LenhBaiVietDeps['onThongBao']): string | null {
  let md: string
  try {
    md = api.docMarkdown()
  } catch (error) {
    onThongBao(thongBaoLoi(error), 'loi')
    return null
  }
  if (md.trim() === '') {
    onThongBao(t('khung.ai.lenh.trangRong'), 'loi')
    return null
  }
  return md
}

const docNoiDung = (deps: LenhBaiVietDeps): string | null => {
  const md = docNoiDungTrang(deps.api, deps.onThongBao)
  return md === null ? null : md.slice(0, TRAN_NOI_DUNG_AI)
}

async function goi(deps: LenhBaiVietDeps, cheDo: 'dan_y' | 'seo', noiDung: string): Promise<string | null> {
  try {
    const kq = await deps.goiAi({ cheDo, yeuCau: '', noiDung, tieuDe: deps.tieuDe }, () => {}, deps.signal)
    // Bấm Dừng đúng lúc token cuối vừa về: stream đã đóng nên `goiAi` resolve
    // bình thường thay vì reject — không kiểm ở đây thì dàn ý/SEO vẫn được
    // ghi kèm toast thành công, ngược với điều người dùng vừa bảo.
    if (deps.signal?.aborted) throw new LoiAiDaDung()
    if (kq.trim() === '') {
      deps.onThongBao(t('khung.ai.lenh.aiRong'), 'loi')
      return null
    }
    return kq
  } catch (error) {
    deps.onThongBao(thongBaoLoi(error), toneCuaLoi(error))
    return null
  }
}

export async function lenDanY(deps: LenhBaiVietDeps): Promise<void> {
  const noiDung = docNoiDung(deps)
  if (noiDung === null) return
  const kq = await goi(deps, 'dan_y', noiDung)
  if (kq === null) return
  // Chèn SAU khi stream xong — một lời gọi BlockNote cho trọn dàn ý.
  // 'vung-chon-mat' = block neo đã bị máy khác xoá trong lúc AI viết (guard của apDungKetQua).
  // `try` vì `chenDanY` parse markdown THÔ của model rồi ghi vào editor — hai
  // bước đều ném được, xem docstring `docNoiDungTrang`.
  let ket: KetQuaApDung
  try {
    ket = await deps.api.chenDanY(kq)
  } catch (error) {
    deps.onThongBao(thongBaoLoi(error), 'loi')
    return
  }
  if (ket !== 'ok') {
    deps.onThongBao(t('khung.ai.lenh.khongChenDanY'), 'loi')
    return
  }
  deps.onThongBao(t('khung.ai.lenh.daChenDanY'), 'ok')
}

export async function dienSeo(deps: LenhBaiVietDeps & { ghiSeo: (seo: SeoBai) => void }): Promise<void> {
  const noiDung = docNoiDung(deps)
  if (noiDung === null) return
  const kq = await goi(deps, 'seo', noiDung)
  if (kq === null) return
  const seo = docSeoTuAi(kq)
  // Không parse được → báo lỗi, KHÔNG ghi gì vào `seo`.
  if (seo === null) {
    deps.onThongBao(t('khung.ai.lenh.saiDinhDang'), 'loi')
    return
  }
  // Cùng lý do `chenDanY` ở trên: `ghiSeo` đi tới Y.Doc, ném thì không ai báo.
  try {
    deps.ghiSeo(seo)
  } catch (error) {
    deps.onThongBao(thongBaoLoi(error), 'loi')
    return
  }
  deps.onThongBao(t('khung.ai.lenh.daDienSeo'), 'ok')
}
