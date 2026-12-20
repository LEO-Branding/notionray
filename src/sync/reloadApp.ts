/**
 * Bọc riêng ra file này để test spy được: `vi.spyOn` không spy được một hàm
 * export gọi NỘI BỘ trong cùng module đang test (lời gọi đã bind cứng lúc
 * biên dịch) — tách sang module riêng rồi `vi.mock('../sync/reloadApp')` thì
 * SyncSection gọi qua import, mock mới chặn được.
 */
export function reloadApp(den = '/'): void {
  window.location.replace(den)
}
