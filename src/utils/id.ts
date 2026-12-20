/**
 * Sinh id mới an toàn ở MỌI ngữ cảnh — dùng cho cả page lẫn block, nên tiền tố
 * phải trung tính.
 *
 * `crypto.randomUUID` chỉ tồn tại trong secure context (https hoặc localhost).
 * Mở app qua LAN — `npm run dev -- --host` rồi vào `http://192.168.x.x:5173` —
 * là non-secure context, `crypto.randomUUID` là `undefined`. Gọi thẳng ở đó sẽ
 * ném: giữa migration thì hỏng cả lần mở app, còn trong `createPage()` thì nút
 * "+ Trang mới" im lặng không làm gì (lỗi chết trong event handler của React,
 * người dùng chỉ thấy bấm mãi không lên trang).
 *
 * Nhánh fallback BẮT BUỘC phải sinh giá trị phân biệt: id trùng nhau làm React key
 * đụng nhau và khiến `activePage`/`handleDeletePage` (tra theo id) trúng nhầm page.
 *
 * Sống ở `utils/` chứ không ở `persistence/storage.ts` hay `models/factory.ts`:
 * cả hai tầng đó đều cần đúng hàm này: mỗi bên một chuẩn riêng thì migration
 * sống sót được trên LAN còn tạo trang mới thì không.
 */
export function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
