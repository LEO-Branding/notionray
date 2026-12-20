import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { t } from '../../i18n/dich'
import Tip from '../Tip'
import { hoTroWebGL } from './hoTroWebGL'
import type { TuyChonDoThi } from './tuyChonDoThi'

interface ThanhCongCuDoThiProps {
  tuyChon: TuyChonDoThi
  setTuyChon: (patch: Partial<TuyChonDoThi>) => void
  coTheCucBo: boolean
}

export default function ThanhCongCuDoThi({ tuyChon, setTuyChon, coTheCucBo }: ThanhCongCuDoThiProps) {
  const dat = setTuyChon
  const cucBoBat = tuyChon.cucBo && coTheCucBo
  // Optimistic until probed: creating a WebGL context during the first render stalls the
  // dialog opening. Once per mount, when idle: the probe does not cache a failure (it can be
  // transient), and this toolbar re-renders on every hover.
  const [coWebGL, setCoWebGL] = useState(true)
  useEffect(() => {
    const thamDo = () => setCoWebGL(hoTroWebGL())
    if (typeof requestIdleCallback === 'function') {
      const id = requestIdleCallback(thamDo)
      return () => cancelIdleCallback(id)
    }
    const id = setTimeout(thamDo, 0)
    return () => clearTimeout(id)
  }, [])
  // The toolbar wraps to a width-dependent number of rows, so the card, hint and zoom pad
  // anchor to its measured bottom edge (CSS `--do-thi-thanh-day`) instead of fixed offsets.
  const thanhRef = useRef<HTMLDivElement>(null)
  // Layout effect: the first painted frame already uses the measured edge, not the CSS fallback.
  useLayoutEffect(() => {
    const thanh = thanhRef.current
    const goc = thanh?.parentElement
    if (!thanh || !goc) return
    const datDay = () => goc.style.setProperty('--do-thi-thanh-day', `${thanh.offsetTop + thanh.offsetHeight}px`)
    datDay()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(datDay)
    ro.observe(thanh)
    return () => {
      ro.disconnect()
      goc.style.removeProperty('--do-thi-thanh-day')
    }
  }, [])
  return (
    <div ref={thanhRef} className="do-thi-kinh do-thi-thanh" role="toolbar" aria-label={t('khung.doThi.thanh.aria')}>
      <div className="do-thi-nhom" role="group" aria-label={t('khung.doThi.thanh.cheDoXem')}>
        <button
          type="button"
          className="do-thi-chon"
          aria-pressed={tuyChon.chieuHienThi === '2d'}
          onClick={() => dat({ chieuHienThi: '2d' })}
        >
          2D
        </button>
        {/* aria-disabled keeps the button focusable so keyboard users reach the reason. */}
        <Tip label={coWebGL ? t('khung.doThi.thanh.xem3D') : t('khung.doThi.thanh.khongWebGL')}>
          <button
            type="button"
            className="do-thi-chon"
            aria-pressed={tuyChon.chieuHienThi === '3d'}
            aria-disabled={!coWebGL}
            onClick={() => {
              if (!coWebGL) return
              // Re-probe: the button is optimistic, so this click can come before the idle
              // probe has run.
              if (hoTroWebGL()) dat({ chieuHienThi: '3d' })
              else setCoWebGL(false)
            }}
          >
            3D
          </button>
        </Tip>
      </div>
      <div className="do-thi-nhom" role="group" aria-label={t('khung.doThi.thanh.chiaCum')}>
        <button
          type="button"
          className="do-thi-chon"
          aria-pressed={tuyChon.cheDoCum === 'tuDong'}
          onClick={() => dat({ cheDoCum: 'tuDong' })}
        >
          {t('khung.doThi.thanh.tuDong')}
        </button>
        <button
          type="button"
          className="do-thi-chon"
          aria-pressed={tuyChon.cheDoCum === 'nhom'}
          onClick={() => dat({ cheDoCum: 'nhom' })}
        >
          {t('khung.doThi.thanh.nhom')}
        </button>
      </div>
      {/* aria-disabled instead of disabled: the button stays focusable so keyboard users reach the tooltip. */}
      <Tip label={coTheCucBo ? t('khung.doThi.thanh.quanhTrang') : t('khung.doThi.thanh.moMotTrang')}>
        <button
          type="button"
          className="do-thi-chon"
          aria-label={t('khung.doThi.thanh.quanhTrang')}
          aria-pressed={cucBoBat}
          aria-disabled={!coTheCucBo}
          onClick={() => { if (coTheCucBo) dat({ cucBo: !tuyChon.cucBo }) }}
        >
          {t('khung.doThi.thanh.quanhTrangNgan')}
        </button>
      </Tip>
      {cucBoBat && (
        <div className="do-thi-nhom" role="group" aria-label={t('khung.doThi.thanh.doSau')}>
          {([1, 2] as const).map((d) => (
            <button
              key={d}
              type="button"
              className="do-thi-chon"
              aria-label={t('khung.doThi.thanh.doSauN', { d })}
              aria-pressed={tuyChon.doSauCucBo === d}
              onClick={() => dat({ doSauCucBo: d })}
            >
              {d}
            </button>
          ))}
        </div>
      )}
      <Tip label={t('khung.doThi.thanh.canhChaCon')}>
        <button
          type="button"
          className="do-thi-chon"
          aria-label={t('khung.doThi.thanh.canhChaCon')}
          aria-pressed={tuyChon.canhChaCon}
          onClick={() => dat({ canhChaCon: !tuyChon.canhChaCon })}
        >
          {t('khung.doThi.thanh.chaCon')}
        </button>
      </Tip>
    </div>
  )
}
