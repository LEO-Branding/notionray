import { lazy, Suspense, useSyncExternalStore } from 'react'
import type { ReactCustomBlockRenderProps } from '@blocknote/react'
import type { PromptBlockConfig } from '../../schema'
import { t } from '../../../i18n/dich'
import LazyChunkBoundary from '../../../components/LazyChunkBoundary'
import { BlockSkeleton } from '../../../components/Skeleton'
import { getPromptUploadFile, onPromptUploadFileDoi } from './promptContext'

// Same split as YoutubeBlock.tsx: schema.ts is eager in both bundles, the card
// UI is not needed until a page actually contains a prompt block.
const PromptBlockUI = lazy(() => import('./PromptBlockUI'))

export function PromptBlock(props: ReactCustomBlockRenderProps<PromptBlockConfig>) {
  // Read HERE, not inside PromptBlockUI — see promptContext.ts's docblock:
  // the lazy UI chunk must not import `files/fileUpload.ts` (pulls
  // `sync/syncStore.ts`, forbidden on the public bundle graph).
  const uploadFile = useSyncExternalStore(onPromptUploadFileDoi, getPromptUploadFile, getPromptUploadFile)
  return (
    <LazyChunkBoundary label={t('editor.prompt.nhanKhoi.the')} testid="prompt-load-failed">
      <Suspense fallback={<BlockSkeleton testid="prompt-loading" />}>
        <PromptBlockUI {...props} uploadFile={uploadFile} />
      </Suspense>
    </LazyChunkBoundary>
  )
}
