import { lazy, Suspense, useEffect, useRef } from 'react'
import type { PageMeta } from '../collab/workspace'
import LazyChunkBoundary from './LazyChunkBoundary'
import { IconClose } from './icons'
import Tip from './Tip'
import { t } from '../i18n/dich'

// Chunk riêng: toàn bộ state/nạp API/danh sách/hành động của Form nằm ở
// PanelFormNoiDung (khuôn DoThiDialog.tsx). Vỏ này chỉ MOUNT khi đang mở
// (Main gate bằng state panel, như LichSuPhienBan) nên chunk chỉ tải ở lần mở
// đầu tiên, và mở lại là một lượt mount MỚI (dữ liệu nạp lại, xác nhận thu
// hồi dở dang bị bỏ — không cần effect reset tay).
const PanelFormNoiDung = lazy(() => import('./PanelFormNoiDung'))

export interface PanelFormProps {
  /** Tiêu đề/icon ưu tiên từ workspace — bản chụp trong link công khai có thể lệch. */
  pages: readonly PageMeta[]
  /** Id trang đang ở Thùng rác (App.idRac) — phân biệt với trang đã xoá vĩnh viễn. */
  idRac: ReadonlySet<string>
  /** Badge chưa xem theo pageId. */
  chuaXem: ReadonlyMap<string, number>
  onClose: () => void
  onMoTrang: (pageId: string) => void
  onXemPhanHoi: (pageId: string) => void
  /** App đồng bộ publicSlugs/formIds — kể cả khi 404 (đã thu hồi ở máy/tab khác). */
  onRevoked: (pageId: string) => void
  onLoi: (message: string) => void
  onTin: (message: string) => void
}

/**
 * Panel phải "Form" — side panel kiểu Notion CÙNG vỏ CSS với LichSuPhienBan/PanelPhanHoi (`.lich-su-panel`),
 * mở từ nút "Form" ở topbar của Main. Không modal: không overlay, không focus
 * trap; chỉ đưa focus vào panel lúc mở để Esc có tác dụng ngay, trả focus về
 * nút là việc của Main lúc đóng. Không ẩn editor (không có bản xem).
 */
export default function PanelForm({ pages, idRac, chuaXem, onClose, onMoTrang, onXemPhanHoi, onRevoked, onLoi, onTin }: PanelFormProps) {
  const panelRef = useRef<HTMLElement>(null)
  useEffect(() => { panelRef.current?.focus() }, [])

  // `stopPropagation` để `useSearchShortcut`/sidebar không nhận cùng một Esc
  // (khuôn LichSuPhienBan.dongKhiEsc).
  const dongKhiEsc = (e: React.KeyboardEvent) => {
    if (e.key !== 'Escape') return
    e.stopPropagation()
    onClose()
  }

  return (
    <>
      {/* Mobile: backdrop bấm để đóng (CSS chỉ hiện < 768px, cùng khuôn sidebar). */}
      <div className="lich-su-backdrop" data-testid="form-panel-backdrop" aria-hidden="true" onClick={onClose} />
      <aside
        ref={panelRef}
        className="lich-su-panel form-panel"
        data-testid="form-panel"
        aria-label={t('khung.form.ten')}
        tabIndex={-1}
        onKeyDown={dongKhiEsc}
      >
        <div className="lich-su-panel-dau">
          <h3 className="lich-su-panel-tieu-de">{t('khung.form.ten')}</h3>
          <Tip label={t('khung.trang.dong')}>
            <button type="button" className="trash-close-button" aria-label={t('khung.form.dongAria')} onClick={onClose}>
              <IconClose width={14} height={14} />
            </button>
          </Tip>
        </div>
        <div className="lich-su-panel-than">
          <LazyChunkBoundary label={t('khung.trang.nhanKhoi.danhSachForm')} testid="form-panel-failed">
            <Suspense fallback={<p className="phan-hoi-trong">{t('khung.form.dangTai')}</p>}>
              <PanelFormNoiDung
                pages={pages}
                idRac={idRac}
                panelRef={panelRef}
                chuaXem={chuaXem}
                onMoTrang={onMoTrang}
                onXemPhanHoi={onXemPhanHoi}
                onRevoked={onRevoked}
                onLoi={onLoi}
                onTin={onTin}
              />
            </Suspense>
          </LazyChunkBoundary>
        </div>
      </aside>
    </>
  )
}
