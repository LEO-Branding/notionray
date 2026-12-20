import { t } from '../../i18n/dich'
import Tip from '../Tip'
import { IconPhong, IconThu, IconVuaKhung } from './iconDoThi'

const HE_SO_ZOOM = 1.4

interface NutZoomDoThiProps {
  onPhong: (k: number) => void
  onVuaKhung: () => void
}

export default function NutZoomDoThi({ onPhong, onVuaKhung }: NutZoomDoThiProps) {
  return (
    <div className="do-thi-kinh do-thi-zoom" role="group" aria-label={t('khung.doThi.zoom.nhom')}>
      <Tip label={t('khung.doThi.zoom.phongTo')}>
        <button type="button" className="do-thi-zoom-nut" aria-label={t('khung.doThi.zoom.phongTo')} onClick={() => onPhong(HE_SO_ZOOM)}>
          <IconPhong />
        </button>
      </Tip>
      <Tip label={t('khung.doThi.zoom.thuNho')}>
        <button type="button" className="do-thi-zoom-nut" aria-label={t('khung.doThi.zoom.thuNho')} onClick={() => onPhong(1 / HE_SO_ZOOM)}>
          <IconThu />
        </button>
      </Tip>
      <Tip label={t('khung.doThi.zoom.vuaKhung')}>
        <button type="button" className="do-thi-zoom-nut" aria-label={t('khung.doThi.zoom.vuaKhung')} onClick={onVuaKhung}>
          <IconVuaKhung />
        </button>
      </Tip>
    </div>
  )
}
