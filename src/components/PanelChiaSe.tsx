import { lazy, Suspense, useEffect, useRef } from 'react'
import ChiaSeTrangNoiDung, { type ChiaSeTrangNoiDungProps } from './ChiaSeTrangNoiDung'
import LazyChunkBoundary from './LazyChunkBoundary'
import { IconClose } from './icons'
import Tip from './Tip'
import { t } from '../i18n/dich'

// Chunk riêng (khuôn PanelForm): danh sách "chia sẻ với tôi" chỉ cần khi người
// dùng bấm sang tab đó, và mỗi lần mount là nạp lại — không cần effect reset.
const PanelChiaSeVoiToiNoiDung = lazy(() => import('./PanelChiaSeVoiToiNoiDung'))

export type TabChiaSe = 'trang' | 'voi-toi'

export interface PanelChiaSeProps extends ChiaSeTrangNoiDungProps {
  tab: TabChiaSe
  onDoiTab: (tab: TabChiaSe) => void
  /** Tab "Chia sẻ với tôi" cần khoá API (danh sách theo user) — không có thì ẩn tab. */
  coTabVoiToi: boolean
}

const nhanTab = (tab: TabChiaSe): string => t(tab === 'trang' ? 'khung.chiaSe.tab.trang' : 'khung.chiaSe.tab.voiToi')

/**
 * Panel phải "Share" — gom hai việc trước ở hai nơi: bảng chia sẻ của trang
 * đang mở (trước là SharePopover, Radix Popover dưới nút topbar) và danh sách
 * trang người khác chia sẻ với mình (trước là panel "Được chia sẻ" riêng).
 * Cùng vỏ `.lich-su-panel*` và hai tab cùng ngữ pháp `.phan-hoi-tab` của
 * PanelPhanHoi. Không modal; đưa focus vào panel lúc mở để Esc có tác dụng
 * ngay, trả focus về nút là việc của Main lúc đóng.
 *
 * Đổi trang KHÔNG đóng panel (Main quản): tab "Trang này" key theo `pageId`
 * nên mount lại với cấu hình của trang mới, tab "với tôi" không thuộc trang nào.
 */
export default function PanelChiaSe({ tab, onDoiTab, coTabVoiToi, onClose, ...trang }: PanelChiaSeProps) {
  const panelRef = useRef<HTMLElement>(null)
  useEffect(() => { panelRef.current?.focus() }, [])

  // `stopPropagation` để `useSearchShortcut`/sidebar không nhận cùng một Esc
  // (khuôn LichSuPhienBan.dongKhiEsc).
  const dongKhiEsc = (e: React.KeyboardEvent) => {
    if (e.key !== 'Escape') return
    e.stopPropagation()
    onClose()
  }

  const cacTab: readonly TabChiaSe[] = coTabVoiToi ? ['trang', 'voi-toi'] : ['trang']
  // Mất khoá API lúc đang ở tab "với tôi" → về tab trang (không kẹt ở tab ẩn).
  const tabHien: TabChiaSe = coTabVoiToi ? tab : 'trang'

  return (
    <>
      <div className="lich-su-backdrop" data-testid="chia-se-panel-backdrop" aria-hidden="true" onClick={onClose} />
      <aside
        ref={panelRef}
        className="lich-su-panel chia-se-panel"
        data-testid="chia-se-panel"
        aria-label={t('khung.trang.nutChiaSe')}
        tabIndex={-1}
        onKeyDown={dongKhiEsc}
      >
        <div className="lich-su-panel-dau">
          <h3 className="lich-su-panel-tieu-de">{t('khung.trang.nutChiaSe')}</h3>
          <Tip label={t('khung.trang.dong')}>
            <button type="button" className="trash-close-button" aria-label={t('khung.chiaSe.panel.dongAria')} onClick={onClose}>
              <IconClose width={14} height={14} />
            </button>
          </Tip>
        </div>
        {coTabVoiToi && (
          <div className="phan-hoi-tabs" role="tablist" aria-label={t('khung.trang.nutChiaSe')}>
            {cacTab.map((loai) => (
              <button
                key={loai}
                type="button"
                role="tab"
                id={`chia-se-tab-${loai}`}
                aria-selected={tabHien === loai}
                aria-controls={`chia-se-panel-${loai}`}
                tabIndex={tabHien === loai ? 0 : -1}
                data-testid={`chia-se-tab-${loai}`}
                className={tabHien === loai ? 'phan-hoi-tab active' : 'phan-hoi-tab'}
                onClick={() => onDoiTab(loai)}
                onKeyDown={(e) => {
                  // Roving tabindex như PanelPhanHoi: ←/→ đổi tab, focus theo.
                  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
                  e.preventDefault()
                  const khac: TabChiaSe = loai === 'trang' ? 'voi-toi' : 'trang'
                  onDoiTab(khac)
                  document.getElementById(`chia-se-tab-${khac}`)?.focus()
                }}
              >
                {nhanTab(loai)}
              </button>
            ))}
          </div>
        )}
        <div
          className="lich-su-panel-than"
          role={coTabVoiToi ? 'tabpanel' : undefined}
          id={`chia-se-panel-${tabHien}`}
          aria-labelledby={coTabVoiToi ? `chia-se-tab-${tabHien}` : undefined}
        >
          {tabHien === 'trang' ? (
            <ChiaSeTrangNoiDung key={trang.pageId} onClose={onClose} {...trang} />
          ) : (
            <LazyChunkBoundary label={t('khung.chiaSe.panel.nhanKhoiDanhSach')} testid="chia-se-panel-failed">
              <Suspense fallback={<p className="phan-hoi-trong">{t('khung.chiaSe.panel.dangTai')}</p>}>
                <PanelChiaSeVoiToiNoiDung />
              </Suspense>
            </LazyChunkBoundary>
          )}
        </div>
      </aside>
    </>
  )
}
