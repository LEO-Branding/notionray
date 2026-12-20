import { useEffect } from 'react'

/**
 * Ctrl/Cmd+K toàn cục — cần CẢ BA lời gọi, không cái nào thay được cái nào:
 * - `capture: true` trên window: chỉ đảm bảo handler này chạy TRƯỚC (đầu
 *   pha capture), KHÔNG tự động chặn gì cả.
 * - `stopPropagation()`: mới là thứ THẬT SỰ chặn — event dừng ngay ở pha
 *   capture của window, không bao giờ lan xuống tới DOM của editor để tới
 *   pha bubble. Thiếu dòng này, `CreateLinkButton` của BlockNote (nghe
 *   Ctrl+K ở bubble-phase trên `editorDOMElement` để mở popover tạo link,
 *   xem `@blocknote/react/.../CreateLinkButton.tsx`) VẪN chạy song song —
 *   nó không kiểm `event.defaultPrevented` nên `preventDefault()` một mình
 *   không cản được nó.
 * - `preventDefault()`: chặn hành vi mặc định của TRÌNH DUYỆT (vd một số
 *   trình duyệt dùng Ctrl+K cho thanh địa chỉ) — không liên quan gì tới việc
 *   chặn handler JS khác.
 * Đây là phím tắt toàn cục ĐẦU TIÊN của app; nếu sau này thêm phím khác, cân
 * nhắc gom về một chỗ thay vì rải nhiều listener.
 */
export function useSearchShortcut(onToggle: () => void, batTat = true): void {
  useEffect(() => {
    if (!batTat) return
    const handler = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        event.stopPropagation()
        // Hand-built aria-modal overlays (DuyetLongTieng, PromptChiTiet) own the screen; Radix
        // dialogs never set aria-modal. The search dialog's FocusScope and the review overlay's
        // focusin guard would pull focus back and forth forever and freeze the tab.
        if (document.querySelector('[aria-modal="true"]') !== null) return
        onToggle()
      }
    }
    window.addEventListener('keydown', handler, { capture: true })
    return () => window.removeEventListener('keydown', handler, { capture: true })
  }, [onToggle, batTat])
}
