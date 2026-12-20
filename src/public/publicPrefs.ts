/** Sở thích bố cục của TRANG CÔNG KHAI — cùng triết lý components/sidebarPrefs.ts:
 * là sở thích THIẾT BỊ của người xem, không phải dữ liệu tài liệu. Người xem là
 * khách vãng lai nên đây là nơi duy nhất trạng thái này được lưu.
 *
 * Key ĐỘC LẬP với sidebarPrefs: cùng một trình duyệt có thể vừa là chủ trang
 * (app) vừa là người xem (trang công khai), hai vai không được giẫm sở thích
 * của nhau. */

export const PUBLIC_WIDTH_KEY = 'notion-test:public-width'

/** try/catch ở MỌI lời gọi localStorage: Safari chế độ riêng tư và trình duyệt
 * chặn cookie bên thứ ba đều ném ngay ở getItem/setItem. Mất sở thích chỉ là
 * bất tiện; ném ra ngoài là trắng trang cho người xem không liên quan. */
function readRaw(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function writeRaw(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  } catch {
    // Sở thích chỉ sống trong phiên này — không đáng chặn thao tác.
  }
}

export function readPublicFullWidth(): boolean {
  return readRaw(PUBLIC_WIDTH_KEY) === 'full'
}

export function writePublicFullWidth(full: boolean): void {
  writeRaw(PUBLIC_WIDTH_KEY, full ? 'full' : null)
}
