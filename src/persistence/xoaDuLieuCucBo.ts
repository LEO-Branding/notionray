import { STORAGE_BACKUP_KEY, STORAGE_KEY } from './storage'

/**
 * Xoá dữ liệu cục bộ của tài khoản CŨ khi máy ĐỔI CHỦ.
 *
 * Hai kho phải đi cùng nhau:
 * - IndexedDB `notion-test:*` (Y.Doc — docManager/rescue): tên KHÔNG mang owner
 *   (một profile trình duyệt phục vụ một tài khoản), còn
 *   tên trên dây là `${owner}/${name}`. Giữ nguyên thì ở lượt tải lại Y.Doc của
 *   chủ cũ được đẩy lên namespace chủ mới.
 * - localStorage `notion-test:app-state` (+ `:corrupt`), ghi chú thời tiền-CRDT:
 *   `migrateLegacyIfNeeded` (App.tsx) thấy workspace chủ
 *   MỚI trống (marker `migratedFrom` nằm trong chính Y.Doc vừa xoá) sẽ đẩy trang
 *   của chủ cũ từ đây vào workspace chủ mới. Cùng lối rò, kho thứ hai.
 *
 * Hai pha cố ý: SyncSection chỉ ĐÁNH DẤU rồi `reloadApp()`; `main.tsx` gọi
 * `xoaDuLieuCucBoNeuDanhDau()` TRƯỚC khi render (chưa doc nào mở). Xoá ngay
 * trong SyncSection không được: docManager đang giữ kết nối IndexedDB của mọi
 * doc mở, `deleteDatabase` bị `blocked` và treo tới khi các kết nối đó đóng.
 *
 * Dấu chỉ được gỡ khi XOÁ XONG THẬT: bị `blocked` (tab khác còn mở db) hay lỗi
 * thì giữ dấu để lượt mở sau thử lại. Hàm KHÔNG BAO GIỜ reject — main.tsx
 * render sau nó, một storage bị chặn không được thành trang trắng.
 */
export const CO_XOA_DU_LIEU_KEY = 'notion-test:xoa-du-lieu-cuc-bo'
const TIEN_TO = 'notion-test:'

export function danhDauXoaDuLieuCucBo(): void {
  localStorage.setItem(CO_XOA_DU_LIEU_KEY, '1')
}

class BiChan extends Error {}

function xoaMotDb(name: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.deleteDatabase(name)
    req.onsuccess = () => resolve()
    req.onerror = () => reject(req.error)
    // Tab khác đang giữ kết nối: request chờ tới khi tab đó đóng, và chết
    // theo tab này nếu tab này đóng trước — không coi là xong.
    req.onblocked = () => reject(new BiChan(`deleteDatabase("${name}") blocked by an open connection`))
  })
}

/** Tên mọi db cần xoá. Thiếu `indexedDB.databases()` thì suy từ workspace doc như rescue.ts. */
async function tenCacDbCanXoa(): Promise<string[]> {
  if (typeof indexedDB.databases === 'function') {
    return (await indexedDB.databases())
      .map((d) => d.name)
      .filter((n): n is string => typeof n === 'string' && n.startsWith(TIEN_TO))
  }
  const { listRescueDocNames } = await import('../collab/rescue')
  return (await listRescueDocNames()).map((n) => `${TIEN_TO}${n}`)
}

export async function xoaDuLieuCucBoNeuDanhDau(): Promise<void> {
  try {
    if (localStorage.getItem(CO_XOA_DU_LIEU_KEY) === null) return
    // localStorage trước: đồng bộ, không thể "bị chặn", và là kho nhỏ hơn —
    // xoá xong dù IndexedDB bên dưới có kẹt.
    localStorage.removeItem(STORAGE_KEY)
    localStorage.removeItem(STORAGE_BACKUP_KEY)
    await Promise.all((await tenCacDbCanXoa()).map(xoaMotDb))
    localStorage.removeItem(CO_XOA_DU_LIEU_KEY)
  } catch (error) {
    console.error('[sync] Clearing the previous account\'s local data did not finish — keeping the marker, will retry on the next open.', error)
  }
}
