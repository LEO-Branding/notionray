import { useEffect, useRef, useState, type ReactNode } from 'react'
import Tip from './Tip'

interface SidebarToolProps {
  /** Icon đơn sắc (SVG từ icons.tsx). */
  icon: ReactNode
  /** Nhãn cho Tip + aria-label (nút có thể chỉ còn icon khi sidebar hẹp). */
  label: string
  /** Nhãn NGẮN hiện cạnh icon khi sidebar đủ rộng (container query ≥360px). */
  text?: string
  /** Trạng thái động nối thêm sau `label` (vd trạng thái đồng bộ hiện tại) —
   * khi có, Tip lẫn aria-label đọc "label — status". Đây là kênh DUY NHẤT để
   * lộ trạng thái ra accessibility tree: icon con (SyncStatusDot) tự
   * aria-hidden vì aria-label trên button đã chặn tính tên từ cây con. */
  status?: string
  testid: string
  children: ReactNode
}

/**
 * Nút icon + popover cho hàng công cụ trên cùng sidebar (Dữ liệu, Sync…) —
 * gom các khu tiện ích từng chiếm cả footer thành icon như Notion, nội dung
 * (DataSection/SyncSection có sẵn) giữ nguyên, chỉ đổi chỗ hiển thị.
 * Click-ngoài + Escape TỰ DỰNG (không sang Radix Popover như IconPicker): nội
 * dung bên trong (DataSection/SyncSection) đã có form/input riêng, tự quản
 * focus — bọc thêm Radix ở đây không giúp gì mà còn cõng thêm một lớp state.
 */
export default function SidebarTool({ icon, label, text, status, testid, children }: SidebarToolProps) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const nhan = status !== undefined ? `${label} — ${status}` : label

  useEffect(() => {
    if (!open) return
    function handlePointerDown(event: PointerEvent) {
      if (rootRef.current !== null && event.target instanceof Node && !rootRef.current.contains(event.target)) {
        setOpen(false)
      }
    }
    document.addEventListener('pointerdown', handlePointerDown)
    return () => document.removeEventListener('pointerdown', handlePointerDown)
  }, [open])

  return (
    <div
      ref={rootRef}
      className="sidebar-tool"
      onKeyDown={(e) => {
        if (e.key === 'Escape') setOpen(false)
      }}
    >
      <Tip label={nhan}>
        <button
          type="button"
          className="sidebar-tool-button"
          data-testid={testid}
          aria-label={nhan}
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          {/* Span position:relative để neo chấm trạng thái (.sync-dot) vào góc
              ICON, không trôi ra mép nút khi nút nở rộng kèm label. */}
          <span className="sidebar-tool-icon">{icon}</span>
          {text !== undefined && <span className="sidebar-tool-label">{text}</span>}
        </button>
      </Tip>
      {open && (
        <div className="sidebar-tool-popover" role="group" aria-label={label}>
          {children}
        </div>
      )}
    </div>
  )
}
