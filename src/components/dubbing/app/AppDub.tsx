import { Suspense, lazy, useState } from 'react'
import { t } from '../../../i18n/dich'
import LazyChunkBoundary from '../../LazyChunkBoundary'
import { BootSkeleton } from '../../Skeleton'
import { useDienThoai } from '../../useDienThoai'
import { readSyncSettings } from '../../../sync/syncStore'
import KhachDub from './KhachDub'
import { useManDub } from './manDub'
import './appDub.css'

// The signed-in half owns the workspace and the CRDT stack; a guest must never download it.
const AppDubDangNhap = lazy(() => import('./AppDubDangNhap'))

/** Root of `/dubbing`: a standalone media app, never `AppContent` or the editor. */
export default function AppDub() {
  // Read once: a key arriving mid-session goes through the SSO reload, not through this component.
  const [coKhoa] = useState(() => readSyncSettings().apiKey !== null)
  const { man, dieuHuong, quayLai } = useManDub()
  const dienThoai = useDienThoai()

  if (!coKhoa) {
    return (
      <div className="app-shell app-dub">
        <KhachDub man={man} dienThoai={dienThoai} dieuHuong={dieuHuong} />
      </div>
    )
  }
  return (
    <LazyChunkBoundary label={t('khung.trang.nhanKhoi.cheDoDub')} testid="dub-load-failed">
      <Suspense fallback={<BootSkeleton />}>
        <AppDubDangNhap man={man} dieuHuong={dieuHuong} quayLai={quayLai} />
      </Suspense>
    </LazyChunkBoundary>
  )
}
