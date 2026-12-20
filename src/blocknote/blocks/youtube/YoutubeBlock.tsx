import { lazy, Suspense, useSyncExternalStore } from 'react'
import type { ReactCustomBlockRenderProps } from '@blocknote/react'
import type { YoutubeBlockConfig } from '../../schema'
import LazyChunkBoundary from '../../../components/LazyChunkBoundary'
import { BlockSkeleton } from '../../../components/Skeleton'
import { t } from '../../../i18n/dich'
import { getYoutubeContext, onYoutubeContextDoi } from './youtubeContext'

// Block này nằm trong `schema.ts` nên nó TẢI-NGAY ở cả app chính lẫn trang
// công khai; phần thân (ô nhập link, hai nút task, select giọng, quét tài liệu)
// thì đa số người xem một trang không bao giờ chạm tới. Tách sang chunk riêng
// theo đúng khuôn `ChartBlockSpec.tsx` để wrapper này chỉ còn vài dòng trong
// closure tải-ngay (trần `EAGER_GZIP_LIMIT` ở `bundleEntrySize.test.ts`).
const YoutubeBlockUI = lazy(() => import('./YoutubeBlockUI'))

/**
 * Context đọc Ở ĐÂY rồi truyền xuống thành prop, chứ KHÔNG đọc trong
 * `YoutubeBlockUI` — và đó là ràng buộc về CHIA CHUNK, không phải sở thích:
 *
 * `Editor.tsx` phải import `youtubeContext.ts` (nó là bên GÁN context). Nếu
 * chunk lazy của UI cũng import module đó, Rollup thấy một module dùng chung
 * giữa hai chunk động khác nhau và tách nó ra thành chunk thứ ba — chunk ấy
 * lập tức xuất hiện trong `__vite__mapDeps` của entry trang công khai và đội
 * entry đó lên 8 B gzip, vượt `PUBLIC_ENTRY_GZIP_LIMIT` (đã đo: 2948 > 2940).
 * Khi chỉ `Editor.tsx` và file này (thuộc closure của `schema.ts`) import,
 * module nằm gọn trong chunk `schema` — thứ entry công khai vốn đã liệt kê.
 *
 * `useSyncExternalStore` chứ không đọc một lần lúc render: effect gán context
 * của `Editor.tsx` chạy SAU khi BlockNoteView (component con) đã mount và đã
 * dựng node view của block — effect con chạy trước effect cha.
 */
export function YoutubeBlock(props: ReactCustomBlockRenderProps<YoutubeBlockConfig>) {
  const ctx = useSyncExternalStore(onYoutubeContextDoi, getYoutubeContext, getYoutubeContext)
  return (
    <LazyChunkBoundary label={t('editor.youtube.nhanKhoiVideo')} testid="youtube-load-failed">
      <Suspense fallback={<BlockSkeleton testid="youtube-loading" />}>
        <YoutubeBlockUI {...props} ctx={ctx} />
      </Suspense>
    </LazyChunkBoundary>
  )
}
