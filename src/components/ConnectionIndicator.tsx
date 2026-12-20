import { useConnectionStatus } from '../collab/hooks'
import { t } from '../i18n/dich'

// Nhãn nằm ở catalog `dongBo.trangThai.*`, tra lúc render.
// 'unauthorized' khác hẳn 'disconnected': mất kết nối tự khỏi, khoá bị từ chối thì
// không — người dùng phải tạo khoá mới ở mục Đồng bộ. `data-status` được SyncStatusDot
// trải xuống CSS như mọi trạng thái khác, nhưng màu CHẤM cho 'unauthorized'
// không đi theo miễn phí — rule riêng nằm ở App.css, cạnh rule của
// 'disconnected' (cùng dùng --status-err).

function nhanTrangThaiKetNoi(status: ReturnType<typeof useConnectionStatus>): string {
  return t(`dongBo.trangThai.${status}`)
}

export default function ConnectionIndicator() {
  const status = useConnectionStatus()
  return (
    <div className="sync-status" data-testid="connection-indicator" data-status={status}>
      {nhanTrangThaiKetNoi(status)}
    </div>
  )
}

/** Nhãn đầy đủ theo trạng thái đồng bộ hiện tại — dùng chung bởi
 * ConnectionIndicator (popover) và SidebarTool (Tip + aria-label của nút ☁),
 * để nơi gọi không phải tự lặp lại nhanTrangThaiKetNoi. */
export function useSyncStatusLabel(): string {
  const status = useConnectionStatus()
  return nhanTrangThaiKetNoi(status)
}

/** Chấm trạng thái gắn lên icon ☁ ở hàng công cụ sidebar — trạng thái mất kết
 * nối phải nhìn thấy được mà KHÔNG cần mở popover (chỉ báo đầy đủ chữ nằm
 * trong popover, qua ConnectionIndicator ở trên). */
export function SyncStatusDot() {
  const status = useConnectionStatus()
  // Thuần trang trí: dot nằm BÊN TRONG button của SidebarTool, vốn đã nhận
  // prop `status` (qua useSyncStatusLabel) để tự ghép "label — trạng thái"
  // vào CẢ Tip lẫn aria-label của chính nó. Trước đây dot tự mang `title`
  // native + span .sr-only riêng — dư thừa (Tip của SidebarTool tạo tooltip
  // đúp) và span .sr-only còn CHẾT (aria-label trên button chặn screen
  // reader tính tên từ cây con, span không bao giờ được đọc). aria-hidden ở
  // đây để chấm không lọt vào cây accessibility theo đường nào khác.
  return <span className="sync-dot" data-testid="sync-status-dot" data-status={status} aria-hidden="true" />
}
