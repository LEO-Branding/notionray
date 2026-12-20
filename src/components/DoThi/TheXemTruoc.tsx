import { useId } from 'react'
import { t } from '../../i18n/dich'
import type { CumDoThi } from './cumDoThi'
import type { NodeDoThi } from './duLieuDoThi'

interface TheXemTruocProps {
  node: NodeDoThi
  cum: CumDoThi | null
  soCumKhac: number
  onMo: () => void
  /** The cluster chip isolates that cluster, same action as a legend click. */
  onCoLapCum?: () => void
}

export default function TheXemTruoc({ node, cum, soCumKhac, onMo, onCoLapCum }: TheXemTruocProps) {
  const idTieuDe = useId()
  return (
    // Non-modal on purpose: the graph behind stays interactive.
    <div
      className="do-thi-kinh do-thi-the"
      role="dialog"
      aria-labelledby={idTieuDe}
      data-testid="do-thi-the"
    >
      {/* Only this body scrolls when the card is capped; the action below stays pinned. */}
      <div className="do-thi-the-than">
        {/* Plain text child: React escapes it, so a title holding markup stays literal. */}
        <h3 className="do-thi-the-ten" id={idTieuDe}>{node.ten}</h3>
        {cum !== null && (
          <button
            type="button"
            className="do-thi-the-cum"
            aria-label={t('khung.doThi.the.coLapCum', { ten: cum.ten })}
            onClick={onCoLapCum}
            data-testid="do-thi-the-cum"
          >
            <span className="do-thi-the-cham" style={{ background: cum.mau }} aria-hidden="true" />
            {cum.ten}
          </button>
        )}
        <dl className="do-thi-the-so">
          <div><dt>{t('khung.doThi.the.troToi')}</dt><dd>{node.bacRa}</dd></div>
          <div><dt>{t('khung.doThi.the.troVe')}</dt><dd>{node.bacVao}</dd></div>
          <div><dt>{t('khung.doThi.the.cumKhac')}</dt><dd>{soCumKhac}</dd></div>
        </dl>
      </div>
      <button type="button" className="do-thi-the-mo" data-testid="do-thi-mo-trang" onClick={onMo}>
        {t('khung.doThi.the.moTrang')}
      </button>
    </div>
  )
}
