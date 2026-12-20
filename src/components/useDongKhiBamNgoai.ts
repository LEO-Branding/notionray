import { useEffect, useRef, type RefObject } from 'react'

/**
 * Đóng một popover/menu khi mousedown NGOÀI `goc` hoặc nhấn Escape. Chỉ gắn
 * listener khi `mo === true` và gỡ ngay khi đóng. Gộp từ hai bản sao y hệt ở
 * `MenuAiBaiViet` và `BadgeTrangThaiBai`. `dong` không cần ổn định
 * tham chiếu: luôn gọi qua ref bản MỚI NHẤT, nên effect chỉ phụ thuộc `mo`
 * (không gắn/gỡ listener lại mỗi render vì caller truyền arrow inline) mà
 * cũng không dùng closure cũ nếu `dong` đóng gói state đổi giữa lúc mở.
 */
export function useDongKhiBamNgoai(goc: RefObject<HTMLElement | null>, mo: boolean, dong: () => void): void {
  const dongRef = useRef(dong)
  useEffect(() => {
    dongRef.current = dong
  }, [dong])
  useEffect(() => {
    if (!mo) return
    function bamNgoai(e: MouseEvent) {
      // `goc.current === null` (gốc đã rời DOM) ⇒ ĐÓNG, cùng luật với Escape.
      // Hai bản sao trước khi gộp hook giữ menu mở trong ca này; với
      // `BadgeTrangThaiBai` đó là bug thật: máy khác xoá `trangThai` qua Y.Doc
      // khi menu đang mở → nhánh render không có `ref={goc}` → không mousedown
      // nào đóng được nữa, `mo` kẹt true và menu tự bật lại khi `trangThai`
      // được hoàn. `MenuAiBaiViet` luôn render gốc khi mở nên không đổi gì.
      if (goc.current === null || !goc.current.contains(e.target as Node)) dongRef.current()
    }
    function phim(e: KeyboardEvent) {
      if (e.key === 'Escape') dongRef.current()
    }
    document.addEventListener('mousedown', bamNgoai)
    document.addEventListener('keydown', phim)
    return () => {
      document.removeEventListener('mousedown', bamNgoai)
      document.removeEventListener('keydown', phim)
    }
  }, [mo, goc])
}
