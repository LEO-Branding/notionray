import { lazy, Suspense } from 'react'
import { layDangNhap } from '../../plugins/dangKy'
import { t } from '../../i18n/dich'
import DangNhapBangKey from '../DangNhapBangKey'
import { laVoNative } from '../../lib/voNative'
import './dubbing.css'

const DangNhapApp = lazy(() => import('../../mobile/DangNhapApp'))

/** Cổng của chế độ lồng tiếng khi máy chưa có khoá: một màn, một nút đăng nhập của plugin (quay về `returnTo`) hoặc ô dán key. */
export default function ManDangNhapDub({ returnTo }: { returnTo: string }) {
  const dangNhap = layDangNhap()
  return (
    <section className="dub-dang-nhap" data-testid="dub-dang-nhap">
      <h1 className="dub-dang-nhap-tieu-de">{t('khung.dub.dangNhapTieuDe')}</h1>
      <p className="dub-dang-nhap-mo-ta">{t('khung.dub.dangNhapMoTa')}</p>
      {dangNhap !== null ? (
        <a href={dangNhap.url()} className="dub-dang-nhap-nut" onClick={() => dangNhap.truocKhiDi?.(returnTo)}>
          {t('khung.dub.dangNhap')}
        </a>
      ) : laVoNative() ? (
        <Suspense fallback={null}>
          <DangNhapApp returnTo={returnTo} />
        </Suspense>
      ) : (
        <DangNhapBangKey returnTo={returnTo} />
      )}
    </section>
  )
}
