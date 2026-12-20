import { lazy, Suspense, useSyncExternalStore } from 'react'
import type { ReactCustomBlockRenderProps } from '@blocknote/react'
import type { PromptLuoiConfig } from '../../schema'
import { t } from '../../../i18n/dich'
import LazyChunkBoundary from '../../../components/LazyChunkBoundary'
import { BlockSkeleton } from '../../../components/Skeleton'
import { getPromptUploadFile, onPromptUploadFileDoi } from './promptContext'

// Same split as PromptBlock.tsx: schema.ts stays eager, the grid UI arrives
// only on a page that has one. It shares the upload bridge with the card —
// the detail dialog uploads thumbnails the same way.
const PromptLuoiUI = lazy(() => import('./PromptLuoiUI'))

export function PromptLuoi(props: ReactCustomBlockRenderProps<PromptLuoiConfig>) {
  const uploadFile = useSyncExternalStore(onPromptUploadFileDoi, getPromptUploadFile, getPromptUploadFile)
  return (
    <LazyChunkBoundary label={t('editor.prompt.nhanKhoi.luoi')} testid="prompt-luoi-load-failed">
      <Suspense fallback={<BlockSkeleton testid="prompt-luoi-loading" />}>
        <PromptLuoiUI {...props} uploadFile={uploadFile} />
      </Suspense>
    </LazyChunkBoundary>
  )
}
