import { useState } from 'react'
import { t } from '../../i18n/dich'
import Tip from '../Tip'
import type { DongChuGiai } from './cumDoThi'
import { IconMuiTen } from './iconDoThi'
import { useManHinhNho } from './manHinhNho'

interface ChuGiaiCumProps {
  dong: DongChuGiai[]
  tieuDe: string
  cumCoLap: number | null
  onCoLap: (i: number | null) => void
  soMoCoi: number
  hienMoCoi: boolean
  onHienMoCoi: (v: boolean) => void
  /** Initial open state; the phone default is collapsed so the legend never covers the graph. */
  moSan: boolean
}

export default function ChuGiaiCum({
  dong, tieuDe, cumCoLap, onCoLap, soMoCoi, hienMoCoi, onHienMoCoi, moSan,
}: ChuGiaiCumProps) {
  const [mo, setMo] = useState(moSan)
  // Only the crossing into phone closes it (resize, rotation): a desktop-open legend would
  // sit under the phone bottom sheet. The user can reopen it afterwards.
  const nho = useManHinhNho()
  const [nhoTruoc, setNhoTruoc] = useState(nho)
  if (nhoTruoc !== nho) {
    setNhoTruoc(nho)
    if (nho) setMo(false)
  }
  const nhan = mo ? t('khung.doThi.chuGiai.thuGon') : t('khung.doThi.chuGiai.mo')
  return (
    <div className="do-thi-kinh do-thi-chu-giai" role="group" aria-label={t('khung.doThi.chuGiai.nhom')} data-testid="do-thi-chu-giai">
      <div className="do-thi-cg-dau">
        <h3 className="do-thi-cg-ten">{tieuDe}</h3>
        <Tip label={nhan}>
          <button
            type="button"
            className="do-thi-zoom-nut do-thi-cg-thu"
            aria-label={nhan}
            aria-expanded={mo}
            data-mo={mo}
            onClick={() => setMo(!mo)}
          >
            <IconMuiTen />
          </button>
        </Tip>
      </div>
      {mo && (
        <>
          <ul className="do-thi-cg-ds">
            {dong.map((d) => {
              const noiDung = (
                <>
                  <span className="do-thi-the-cham" style={{ background: d.mau }} aria-hidden="true" />
                  <span className="do-thi-cg-ten-dong">{d.ten}</span>
                  <span className="do-thi-cg-so">{d.soTrang}</span>
                </>
              )
              const index = d.index
              return (
                <li key={d.khoa}>
                  {index === null ? (
                    <div className="do-thi-cg-dong">{noiDung}</div>
                  ) : (
                    <button
                      type="button"
                      className="do-thi-cg-dong"
                      aria-pressed={cumCoLap === index}
                      onClick={() => onCoLap(cumCoLap === index ? null : index)}
                    >
                      {noiDung}
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
          <button
            type="button"
            className="do-thi-cg-dong do-thi-cg-moi"
            aria-pressed={hienMoCoi}
            onClick={() => onHienMoCoi(!hienMoCoi)}
          >
            <span className="do-thi-cg-ten-dong">{t('khung.doThi.chuGiai.hienMoCoi')}</span>
            <span className="do-thi-cg-so">{soMoCoi}</span>
          </button>
        </>
      )}
    </div>
  )
}
