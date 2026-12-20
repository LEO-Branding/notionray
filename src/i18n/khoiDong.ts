import { napNgonNgu } from './dich'
import type { NapVung, Vung } from './kieu'
import { chonNgonNgu } from './ngonNgu'

/** Không bao giờ reject: entry cần quyết định render gì khi catalog hỏng, và một
 * reject chưa bắt ở trước `createRoot` là trang trắng không lỗi. */
export async function khoiDongNgonNgu(
  cacVung: Partial<Record<Vung, NapVung>>,
): Promise<{ loi: unknown | null }> {
  try {
    await napNgonNgu(chonNgonNgu(), cacVung)
    return { loi: null }
  } catch (loi) {
    return { loi }
  }
}
