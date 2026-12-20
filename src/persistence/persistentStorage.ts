/**
 * Xin trình duyệt giữ dữ liệu của site này ở chế độ BỀN VỮNG.
 *
 * Vì sao cần: toàn bộ nội dung trang sống trong IndexedDB (`notion-test:<doc>`,
 * qua y-indexeddb). Lưu trữ mặc định là "best-effort" — trình duyệt được phép
 * dọn nó khi máy thiếu đĩa, không hỏi ai. Với dữ liệu người dùng tự gõ ra thì
 * đó là mất trắng, nên một lời gọi là đáng.
 *
 * Không phải bảo đảm: Chrome tự quyết theo mức độ gắn bó của người dùng với
 * site, Firefox HỎI người dùng, Safari phần lớn từ chối. Đây là tăng cường,
 * không phải cơ chế mà dữ liệu dựa vào — nên mọi nhánh hỏng đều trả `false`
 * lặng lẽ thay vì ném ra ngoài.
 */
export async function requestPersistentStorage(): Promise<boolean> {
  const storage = navigator?.storage as StorageManager | undefined
  if (typeof storage?.persist !== 'function') return false

  try {
    // Hỏi trạng thái TRƯỚC: `persist()` là thứ bật hộp thoại xin quyền trên
    // Firefox, và hỏi lại khi đã có quyền chỉ tổ phiền — tệ hơn, một cú bấm
    // "chặn" là mất luôn thứ ta đang bảo vệ.
    if (typeof storage.persisted === 'function' && (await storage.persisted())) return true
    return await storage.persist()
  } catch {
    return false
  }
}
