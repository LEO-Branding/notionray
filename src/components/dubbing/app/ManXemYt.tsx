import { lazy, Suspense } from 'react'
import '../../../blocknote/blocks/youtube/youtube.css'
import LazyChunkBoundary from '../../LazyChunkBoundary'
import { BlockSkeleton } from '../../Skeleton'
import { t } from '../../../i18n/dich'

// Dynamic on purpose: the IFrame API is only needed once a video is on screen.
const Player = lazy(() => import('../../../blocknote/blocks/youtube/Player'))

export interface ManXemYtProps {
  videoId: string
  tieuDe: string | null
  kenh?: string
  daLuu: boolean
  dangGui: boolean
  /** Creating a dub is not possible right now (workspace not open, no voice chosen, or the daily limit / mode blocks it). */
  khoaLongTieng: boolean
  loi: string | null
  onDoiLuu(): void
  onLongTieng(): void
}

export default function ManXemYt({ videoId, tieuDe, kenh, daLuu, dangGui, khoaLongTieng, loi, onDoiLuu, onLongTieng }: ManXemYtProps) {
  return (
    <section className="dub-xem dub-xem-yt-man" data-testid="dub-xem-yt">
      <div className="dub-xem-video dub-xem-yt">
        <div className="youtube-block">
          <LazyChunkBoundary label={t('editor.youtube.nhanTrinhPhat')} testid="dub-player-load-failed">
            <Suspense fallback={<BlockSkeleton testid="dub-player-loading" />}>
              <Player videoId={videoId} dubtrack={null} anDieuKhien />
            </Suspense>
          </LazyChunkBoundary>
        </div>
      </div>
      <h1 className="dub-xem-tieu-de">{tieuDe ?? t('khung.dub.bm.tenMacDinh', { id: videoId })}</h1>
      {kenh !== undefined && <p className="dub-tien-do">{kenh}</p>}
      {loi !== null && (
        <p className="dub-loi" role="alert">
          {loi}
        </p>
      )}
      <div className="dub-xem-loi-hanh-dong">
        <button type="button" className="dub-nut" data-testid="dub-luu" aria-pressed={daLuu} onClick={onDoiLuu}>
          {daLuu ? t('khung.dub.daLuu') : t('khung.dub.chuaLuu')}
        </button>
        <button
          type="button"
          className="dub-nut"
          data-testid="dub-yt-long-tieng"
          disabled={dangGui || khoaLongTieng}
          onClick={onLongTieng}
        >
          {t('editor.youtube.longTieng')}
        </button>
      </div>
    </section>
  )
}
