/**
 * Ép App ghi localStorage NGAY, không chờ hết debounce: giả lập tab bị ẩn
 * (visibilitychange → 'hidden') — đúng đường flush mà App đăng ký. Dùng trong
 * test thay cho việc chờ/tua 400ms. Prop `visibilityState` được định nghĩa đè
 * ở cấp instance rồi xóa ngay để không rò sang test khác.
 */
export function flushPendingSave(): void {
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: () => 'hidden',
  })
  document.dispatchEvent(new Event('visibilitychange'))
  Reflect.deleteProperty(document, 'visibilityState')
}
