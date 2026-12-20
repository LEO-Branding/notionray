import { t } from '../i18n'

interface LegacyDataBannerProps {
  onMigrate: () => void
  onDismiss: () => void
  busy: boolean
}

/** I4: workspace đã có trang nên bước chuyển tự động không chạy, nhưng máy này
 * vẫn còn dữ liệu cũ trong localStorage chưa từng được chuyển. */
export default function LegacyDataBanner({ onMigrate, onDismiss, busy }: LegacyDataBannerProps) {
  return (
    <div className="legacy-banner" role="status">
      <span>{t('khung.duLieu.cu.banner')}</span>
      <button type="button" onClick={onMigrate} disabled={busy}>
        {busy ? t('khung.duLieu.cu.dangChuyen') : t('khung.duLieu.cu.chuyenNgay')}
      </button>
      <button type="button" onClick={onDismiss} disabled={busy}>
        {t('khung.duLieu.cu.boQua')}
      </button>
    </div>
  )
}
