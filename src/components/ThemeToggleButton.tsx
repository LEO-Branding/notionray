import { useTheme } from '../theme/ThemeProvider'
import type { ThemePreference } from '../theme/themePreference'
import { IconMoon, IconSun, IconThemeAuto } from './icons'
import Tip from './Tip'
import { t } from '../i18n/dich'

function nhanTheme(pref: ThemePreference): string {
  return t(`khung.sidebar.giaoDien.${pref === 'light' ? 'sang' : pref === 'dark' ? 'toi' : 'heThong'}`)
}

/** Icon đơn sắc theo pref hiện tại — nút là ICON trên hàng công cụ sidebar
 * (cùng hàng tìm kiếm/dữ liệu/sync), chữ đầy đủ trong Tip + aria-label;
 * label ngắn "Giao diện" chỉ hiện khi sidebar đủ rộng (container query). */
const ICONS: Record<ThemePreference, typeof IconSun> = {
  light: IconSun,
  dark: IconMoon,
  system: IconThemeAuto,
}

function ThemeToggleButton() {
  const { pref, cycle } = useTheme()
  const Icon = ICONS[pref]
  return (
    <Tip label={t('khung.sidebar.giaoDien.tip', { ten: nhanTheme(pref) })}>
      <button
        type="button"
        className="sidebar-tool-button"
        data-testid="theme-toggle-button"
        aria-label={t('khung.sidebar.giaoDien.aria', { ten: nhanTheme(pref) })}
        onClick={cycle}
      >
        <span className="sidebar-tool-icon">
          <Icon />
        </span>
        <span className="sidebar-tool-label">{t('khung.sidebar.giaoDien.ten')}</span>
      </button>
    </Tip>
  )
}

export default ThemeToggleButton
