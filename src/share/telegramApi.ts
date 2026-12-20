/**
 * API cấu hình Telegram theo USER — TÁCH KHỎI `formPhanHoiApi.ts` có chủ
 * đích: `formPhanHoiApi` nằm trong bao đóng tải-ngay
 * của app (App → `useChuaXem` → `layChuaXem`), nên mọi hàm trong đó — kể cả
 * ba hàm Telegram chỉ chunk lazy PanelForm dùng — đều đội `bundleEntrySize`
 * (trần 193 000 B, main chỉ còn dư ~110 B). Module này chỉ được import từ
 * chunk lazy (`CauHinhTelegram`, `PanelFormNoiDung`); KHÔNG re-export từ
 * `formPhanHoiApi` — re-export là kéo nó về lại bundle tải-ngay.
 */
import { urlServer } from '../lib/gocServer'
import { goiChiaSe, PublicLinkError } from './publicLinksApi'
import { readSyncSettings } from '../sync/syncStore'
import { t } from '../i18n/dich'

export interface CauHinhTelegram {
  chatId: string | null
  botSanSang: boolean
}

// Cache theo KHOÁ API: panel Form là instance mới mỗi lần mở, nên không cache thì GET
// cấu hình mỗi lần mở dù `botSanSang` là env server (không đổi
// giữa hai lần mở) và chat_id chỉ đổi qua chính PUT bên dưới. Khoá đổi = chủ
// khác hoặc khoá mới → cấu hình khác, không dùng lại. Chỉ cache promise ĐÃ
// thành công: lỗi nạp thì lần mở kế phải thử lại.
let cacheCauHinhTelegram: { apiKey: string; promise: Promise<CauHinhTelegram> } | null = null

/** Chỉ cho test (và nơi nào cần ép nạp lại) — code sản phẩm đi qua PUT để cập nhật. */
export function xoaCacheCauHinhTelegram(): void {
  cacheCauHinhTelegram = null
}

async function napCauHinhTelegram(): Promise<CauHinhTelegram> {
  const b = (await goiChiaSe(urlServer('/api/thong-bao/telegram'))) as { chatId?: unknown; botSanSang?: unknown }
  return { chatId: typeof b.chatId === 'string' ? b.chatId : null, botSanSang: b.botSanSang === true }
}

export function docCauHinhTelegram(): Promise<CauHinhTelegram> {
  // Chưa có khoá (`null`): `goiChiaSe` reject ngay → nhánh catch dọn cache, không có gì bị giữ.
  const apiKey = readSyncSettings().apiKey ?? ''
  if (cacheCauHinhTelegram?.apiKey !== apiKey) {
    const promise = napCauHinhTelegram()
    cacheCauHinhTelegram = { apiKey, promise }
    promise.catch(() => { if (cacheCauHinhTelegram?.promise === promise) cacheCauHinhTelegram = null })
  }
  return cacheCauHinhTelegram.promise
}

export async function luuChatIdTelegram(chatId: string | null): Promise<void> {
  await goiChiaSe(urlServer('/api/thong-bao/telegram'), { method: 'PUT', body: JSON.stringify({ chatId }) })
  // Cache của khoá khác (nếu có) vẫn bị `docCauHinhTelegram` bỏ qua vì lệch khoá — cập nhật mù là vô hại.
  const cu = cacheCauHinhTelegram
  if (cu !== null) cacheCauHinhTelegram = { apiKey: cu.apiKey, promise: cu.promise.then((c) => ({ ...c, chatId })) }
}

/** `unavailable` = 503 chung của `chuaLoi` (DB rớt/server bận) — khác hẳn `bot-chua-cau-hinh` cùng mã HTTP. */
export type MaLoiTinThu = 'bot-chua-cau-hinh' | 'chua-co-chat-id' | 'telegram' | 'unavailable' | 'khac'
// Suy `MA_TIN_THU` từ CHÍNH union `MaLoiTinThu` (trừ `khac`, ma dự phòng khi
// server trả mã lạ) — thêm mã mới vào union mà quên khai ở đây là lỗi kiểu ở
// đây, không còn là mảng chép tay lặng lẽ trôi khỏi union.
const MA_TIN_THU_TAP: Record<Exclude<MaLoiTinThu, 'khac'>, true> = {
  'bot-chua-cau-hinh': true,
  'chua-co-chat-id': true,
  telegram: true,
  unavailable: true,
}
const MA_TIN_THU = Object.keys(MA_TIN_THU_TAP) as readonly MaLoiTinThu[]

/** Lỗi gửi tin thử có mã để UI phân nhánh câu hướng dẫn; 401/chưa có khoá vẫn là `PublicLinkError`. */
export class LoiTinThu extends Error {
  readonly ma: MaLoiTinThu
  constructor(ma: MaLoiTinThu, message: string, cause?: unknown) {
    super(message, cause === undefined ? undefined : { cause })
    this.name = 'LoiTinThu'
    this.ma = ma
  }
}

export async function guiTinThuTelegram(): Promise<void> {
  try {
    await goiChiaSe(urlServer('/api/thong-bao/telegram/thu'), { method: 'POST' })
  } catch (error) {
    if (error instanceof PublicLinkError) {
      // Chưa có khoá / 401: câu hướng dẫn của `goiChiaSe` đúng hơn mọi câu ở đây.
      if (error.status === null || error.status === 401) throw error
      const ma = MA_TIN_THU.find((m) => m === error.ma) ?? 'khac'
      throw new LoiTinThu(ma, error.message)
    }
    // `goiChiaSe` gọi `fetch` trần: mất mạng là TypeError thô ("Failed to fetch")
    // — bọc lại để UI có câu dịch được thay vì thông điệp trình duyệt.
    throw new LoiTinThu('khac', t('khung.form.telegram.thu.matKetNoi'), error)
  }
}
