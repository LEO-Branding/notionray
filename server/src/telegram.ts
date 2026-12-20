/**
 * Adapter Telegram Bot API (F4). Chỉ một việc: gửi một
 * tin văn bản tới một chat. `fetchFn` tiêm được để test (cùng khuôn
 * `llmOpenAi.ts`).
 *
 * `guiTin` KHÔNG BAO GIỜ ném ra ngoài và KHÔNG log/trả thông điệp lỗi thô:
 * undici nhét nguyên URL vào `err.message`, mà URL Telegram chứa token bot
 * (`/bot<token>/sendMessage`) — bẫy này đã đo được với header.
 *
 * Lời hứa "không bao giờ ném" chỉ ĐÚNG vì `taoTelegram` (dưới
 * đây) đã kiểm `timeoutMs` NGAY LÚC DỰNG (`RangeError` nổ ở boot nếu cấu hình
 * hỏng), và `AbortSignal.timeout(timeoutMs)` trong `guiTin` đứng NGOÀI khối
 * `try` — một `timeoutMs` lọt qua guard đó mà vẫn khiến `AbortSignal.timeout`
 * ném là lỗi LẬP TRÌNH/CẤU HÌNH, phải nổi lên nguyên vẹn, không được hoá trang
 * thành `ma: 'mang'`. Route gọi `guiTin` (`POST /api/thong-bao/telegram/thu`,
 * `formPhanHoi.ts`) vì vậy không cần bọc try riêng.
 */
export type KetQuaGui = { ok: true } | { ok: false; ma: 'telegram' | 'mang' }

export interface Telegram {
  guiTin(chatId: string, text: string): Promise<KetQuaGui>
}

export const TELEGRAM_API = 'https://api.telegram.org'
const TIMEOUT_MAC_DINH_MS = 10_000

export function taoTelegram(token: string, fetchFn: typeof fetch = fetch, timeoutMs = TIMEOUT_MAC_DINH_MS): Telegram {
  // Lỗi CẤU HÌNH phải nổ lúc dựng (boot), không đội lốt `ma: 'mang'` ở từng lượt gửi.
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) throw new RangeError(`timeoutMs phải là số dương hữu hạn, nhận ${timeoutMs}`)
  const url = `${TELEGRAM_API}/bot${token}/sendMessage`
  return {
    async guiTin(chatId, text) {
      // NGOÀI `try`: chỉ lỗi từ `fetchFn` (mạng/timeout) mới là `mang`; signal
      // ném là lỗi lập trình/cấu hình và phải nổi lên nguyên vẹn.
      const signal = AbortSignal.timeout(timeoutMs)
      let res: Response
      try {
        res = await fetchFn(url, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          // Không `parse_mode`: tiêu đề form là chuỗi tự do, escape Markdown/HTML là nguồn lỗi 400 vô ích.
          body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true }),
          signal,
        })
      } catch {
        console.error('[telegram] gửi thất bại', { ma: 'mang' })
        return { ok: false, ma: 'mang' }
      }
      let than: { ok?: unknown; description?: unknown } | null = null
      try {
        than = (await res.json()) as { ok?: unknown; description?: unknown }
      } catch {
        than = null
      }
      if (!res.ok || than === null || than.ok !== true) {
        // `description` nằm trong BODY JSON Telegram trả về (vd "chat not
        // found") — KHÔNG phải `err.message` của undici (nhánh mạng ở trên,
        // chứa nguyên URL kèm token). Cắt 200 ký tự đề phòng body dài bất
        // thường lọt vào log.
        const moTa = typeof than?.description === 'string' ? than.description.slice(0, 200) : undefined
        console.error('[telegram] gửi thất bại', { ma: 'telegram', status: res.status, moTa })
        return { ok: false, ma: 'telegram' }
      }
      return { ok: true }
    },
  }
}
