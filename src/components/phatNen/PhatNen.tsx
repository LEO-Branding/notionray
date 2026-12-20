import { lazy, Suspense, useEffect, useSyncExternalStore } from 'react'
import { layPhatNen, onPhatNenDoi } from '../../blocknote/blocks/youtube/phatNen'
import LazyChunkBoundary from '../LazyChunkBoundary'
import { t } from '../../i18n/dich'

// The bar, its CSS and `Player` (IFrame API, Web Audio) load only once a dub is handed over.
const ThanhPhatNen = lazy(() => import('./ThanhPhatNen'))

export interface PhatNenProps {
  /** `null` = the page no longer exists. */
  tieuDeTrang(pageId: string): string | null
  onVeTrang(pageId: string): void
}

/** App-level host: stays tiny in the entry bundle, renders nothing while no dub is handed over. */
export default function PhatNen({ tieuDeTrang, onVeTrang }: PhatNenProps) {
  const phatNen = useSyncExternalStore(onPhatNenDoi, layPhatNen, layPhatNen)
  const coPhatNen = phatNen !== null

  useEffect(() => {
    if (!coPhatNen) return
    document.documentElement.dataset.phatNen = 'bat'
    return () => {
      delete document.documentElement.dataset.phatNen
    }
  }, [coPhatNen])

  if (!coPhatNen) return null
  return (
    <LazyChunkBoundary label={t('khung.phatNen.nhanThanh')} testid="phat-nen-load-failed">
      <Suspense fallback={null}>
        <ThanhPhatNen tieuDeTrang={tieuDeTrang} onVeTrang={onVeTrang} />
      </Suspense>
    </LazyChunkBoundary>
  )
}
