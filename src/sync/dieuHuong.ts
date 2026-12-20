/**
 * Bọc `window.location.assign` ra module riêng để test spy được (cùng lý do
 * `reloadApp.ts`: jsdom không cho ghi đè `location`, và một hàm export gọi nội
 * bộ trong cùng module thì `vi.spyOn` không chặn được).
 */
export function dieuHuongToi(url: string): void {
  window.location.assign(url)
}
