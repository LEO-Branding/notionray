import { t } from '../../i18n/dich'
import Tip from '../Tip'
import { IconGraph } from '../icons'

/** Nút "Đồ thị" trên hàng công cụ sidebar — cùng khuôn ThemeToggleButton. Mở
 *  Dialog toàn màn (DoThiDialog do App render), KHÔNG bọc SidebarTool: cái đó
 *  là popover nhỏ, không có API đóng từ ngoài. */
export default function NutDoThi({ onClick }: { onClick: () => void }) {
  return (
    <Tip label={t('khung.doThi.nut.tip')}>
      <button
        type="button"
        className="sidebar-tool-button"
        data-testid="do-thi-button"
        aria-label={t('khung.doThi.nut.aria')}
        onClick={onClick}
      >
        <span className="sidebar-tool-icon"><IconGraph /></span>
        <span className="sidebar-tool-label">{t('khung.doThi.nut.nhan')}</span>
      </button>
    </Tip>
  )
}
