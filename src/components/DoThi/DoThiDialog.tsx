import { lazy, Suspense, useCallback, useMemo, useRef, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { t } from '../../i18n/dich'
import type { CategoryMeta, PageMeta } from '../../collab/workspace'
import LazyChunkBoundary from '../LazyChunkBoundary'
import Tip from '../Tip'
import { IconClose } from '../icons'
import { dungDuLieuDoThi } from './duLieuDoThi'
import { TUY_CHON_MAC_DINH, type TuyChonDoThi } from './tuyChonDoThi'

// Separate chunk: the renderer and graphology live in DoThiKhongGian (gates:
// bundleEntrySize + doThiChunkIsolation). Radix unmounts Content while closed, so the
// chunk loads only on the first open.
const DoThiKhongGian = lazy(() => import('./DoThiKhongGian'))

export interface DoThiDialogProps {
  open: boolean
  pages: readonly PageMeta[]
  categories: readonly CategoryMeta[]
  activePageId: string | null
  onClose: () => void
  /** Bấm node: App điều hướng rồi đóng qua `open` — dialog không tự đóng để
   *  App quyết định (mobile còn phải đóng drawer). */
  onChonTrang: (pageId: string) => void
}

// Verbatim copy of --sans (src/index.css), used only when getComputedStyle returns
// empty (jsdom). Canvas 2D cannot resolve `var()`.
const FONT_MAC_DINH = "'Inter Variable', 'Inter Fallback', system-ui, 'Segoe UI', Roboto, sans-serif"

function docFontChu(): string {
  const sans = getComputedStyle(document.documentElement).getPropertyValue('--sans').trim()
  return sans === '' ? FONT_MAC_DINH : sans
}

function giamChuyenDong(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export default function DoThiDialog({ open, pages, categories, activePageId, onClose, onChonTrang }: DoThiDialogProps) {
  // Cố ý KHÔNG reset khi đóng/mở lại (khác TrashModal): đây là công tắc hiển
  // thị, người dùng bật lên trong phiên làm việc thì mong nó giữ nguyên ở lần
  // mở kế tiếp, không phải trạng thái nháp cần dọn.
  const [tuyChon, setTuyChon] = useState<TuyChonDoThi>(TUY_CHON_MAC_DINH)
  const datTuyChon = useCallback((p: Partial<TuyChonDoThi>) => setTuyChon((t) => ({ ...t, ...p })), [])
  const xuLyEsc = useRef<(() => boolean) | null>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  // Always built with parent–child edges on: "empty" means there is no edge to turn on,
  // whatever the current toggle.
  const trong = useMemo(
    () => dungDuLieuDoThi(pages, categories, { canhChaCon: true }).links.length === 0,
    [pages, categories],
  )
  // App re-renders this shell constantly while it is closed; only read styles on open.
  const moiTruong = useMemo(
    () => (open ? { fontChu: docFontChu(), giamChuyenDong: giamChuyenDong() } : null),
    [open],
  )
  return (
    <Dialog.Root open={open} onOpenChange={(v) => { if (!v) onClose() }}>
      {/* Không Portal — cùng lý do TrashModal: Content nằm TRONG Overlay để CSS
          flex dùng lại; z-index 110 trên drawer mobile, dưới toast. */}
      <Dialog.Overlay className="search-overlay do-thi-overlay" data-testid="do-thi-overlay">
        <Dialog.Content
          ref={dialogRef}
          className="do-thi-dialog"
          data-testid="do-thi-dialog"
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => {
            // Khuôn TrashModal: focus thẳng Content để Esc đầu tiên không bị
            // tooltip của nút ✕ nuốt.
            event.preventDefault()
            dialogRef.current?.focus()
          }}
          // The inner layer (search panel, filter...) gets Esc first; returning true
          // closes only that layer, not the dialog.
          onEscapeKeyDown={(e) => { if (xuLyEsc.current?.()) e.preventDefault() }}
        >
          <Dialog.Title className="sr-only">{t('khung.doThi.dialog.tieuDe')}</Dialog.Title>
          <div className="do-thi-body" data-testid="do-thi-body">
            {trong ? (
              // 0 pages or 0 edges → text only, do NOT load the chunk.
              <p className="do-thi-trong">{t('khung.doThi.dialog.trong')}</p>
            ) : (
              <LazyChunkBoundary label={t('khung.doThi.dialog.nhanKhoi')} testid="do-thi-load-failed">
                <Suspense fallback={<p className="do-thi-trong" data-testid="do-thi-loading">{t('khung.doThi.dialog.dangTai')}</p>}>
                  <DoThiKhongGian
                    pages={pages}
                    categories={categories}
                    activePageId={activePageId}
                    tuyChon={tuyChon}
                    setTuyChon={datTuyChon}
                    onChonTrang={onChonTrang}
                    datXuLyEsc={(f) => { xuLyEsc.current = f }}
                    giamChuyenDong={moiTruong?.giamChuyenDong ?? false}
                    fontChu={moiTruong?.fontChu ?? FONT_MAC_DINH}
                  />
                </Suspense>
              </LazyChunkBoundary>
            )}
            {/* Lives in the eager shell: empty, loading and chunk-failure states have no
                toolbar, and phones have no Esc. */}
            <Tip label={t('khung.doThi.dialog.dong')}>
              <button type="button" className="do-thi-dong" aria-label={t('khung.doThi.dialog.dong')} onClick={onClose}>
                <IconClose width={16} height={16} />
              </button>
            </Tip>
          </div>
        </Dialog.Content>
      </Dialog.Overlay>
    </Dialog.Root>
  )
}
