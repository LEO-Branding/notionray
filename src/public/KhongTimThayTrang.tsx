import { t } from '../i18n/dich'

export default function KhongTimThayTrang() {
  return (
    <div data-testid="public-not-found" className="public-message">
      <h1>{t('congKhai.khongTimThay.tieuDe')}</h1>
      <p>{t('congKhai.khongTimThay.moTa')}</p>
    </div>
  )
}
