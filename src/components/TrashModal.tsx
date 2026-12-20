import { useEffect, useRef, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import type { PageMeta } from '../collab/workspace'
import { t, tSo } from '../i18n/dich'
import { getDescendantIds } from '../utils/pageTree'
import { dinhDangNgay } from '../utils/dinhDangThoiGian'
import EmptyState from './EmptyState'
import { ArtEmptyTrash } from './emptyStateArt'
import { IconClose } from './icons'
import Tip from './Tip'

interface TrashModalProps {
  open: boolean
  trashedPages: readonly PageMeta[]
  onRestore: (pageId: string) => void
  onHardDelete: (pageId: string) => void
  onClose: () => void
}

export default function TrashModal({ open, trashedPages, onRestore, onHardDelete, onClose }: TrashModalProps) {
  // Xác nhận xoá vĩnh viễn 2 bước inline — KHÔNG window.confirm (dialog chặn
  // browser automation và không style được).
  const [confirmingId, setConfirmingId] = useState<string | null>(null)
  // Radix FocusScope tự focus + trap + restore lúc mount/unmount — chỉ còn
  // giữ ref để trả focus về dialog khi dòng Khôi phục/Xoá unmount giữa
  // chừng (xem hai chỗ dùng bên dưới): Radix không tự cứu ca này, focus rơi
  // về <body> khiến Esc lần sau không bubble tới Dialog nữa.
  const dialogRef = useRef<HTMLDivElement>(null)

  // Đóng modal thì xoá luôn trạng thái xác nhận 2 bước — mở lại lần sau
  // không được "nhớ" đang xác nhận xoá trang nào.
  useEffect(() => {
    if (!open) setConfirmingId(null)
  }, [open])

  const trashedIds = new Set(trashedPages.map((p) => p.id))
  // Gốc nhánh: không cha, hoặc cha không nằm trong thùng rác (còn sống / đã
  // xoá vĩnh viễn) — mỗi nhánh chỉ hiện một dòng, khôi phục/xoá cả nhánh.
  const roots = trashedPages.filter(
    (p) => p.parentId === undefined || !trashedIds.has(p.parentId),
  )

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(v) => {
        if (!v) onClose()
      }}
    >
      <Dialog.Overlay className="search-overlay" data-testid="trash-overlay">
        {/* Không Portal — cùng pattern SearchModal: Content nằm TRONG Overlay
            để CSS flex-centering hiện có dùng lại nguyên vẹn. */}
        <Dialog.Content
          ref={dialogRef}
          className="search-modal trash-modal"
          aria-describedby={undefined}
          // Mặc định Radix auto-focus vào phần tử focusable ĐẦU TIÊN — chính
          // là nút ✕, giờ đã bọc <Tip>. Nút nhận focus lập tức mở tooltip
          // (delayDuration=0 khi test / hết 400ms khi thật), tooltip mở ra là
          // MỘT DismissableLayer nữa chồng lên Dialog: phím Esc đầu tiên chỉ
          // đóng tooltip đó, không lọt tới Dialog — phải bấm Esc hai lần mới
          // đóng được modal. Focus thẳng vào chính Content (đã có tabIndex=-1
          // từ Radix, cùng ref `dialogRef` đã dùng lại nhiều chỗ trong file)
          // né hẳn tương tác này, không cần đụng gì tới cấu hình Tooltip.
          onOpenAutoFocus={(event) => {
            event.preventDefault()
            dialogRef.current?.focus()
          }}
        >
          <div className="trash-header">
            <Dialog.Title asChild>
              <h3 className="trash-title">{t('khung.trang.thungRac.ten')}</h3>
            </Dialog.Title>
            <Tip label={t('khung.trang.dong')}>
              <button type="button" className="trash-close-button" aria-label={t('khung.trang.thungRac.dongThungRac')} onClick={onClose}>
                <IconClose width={14} height={14} />
              </button>
            </Tip>
          </div>
          <p className="trash-hint">{t('khung.trang.thungRac.ghiChu')}</p>
          {roots.length === 0 ? (
            <EmptyState
              art={<ArtEmptyTrash />}
              title={t('khung.trang.thungRac.trong')}
              description={t('khung.trang.thungRac.trongMoTa')}
              size="sm"
            />
          ) : (
            <ul className="trash-list">
              {roots.map((page) => {
                const childCount = getDescendantIds(trashedPages, page.id).length
                return (
                  <li key={page.id} className="trash-item">
                    <span className="trash-item-title">
                      {page.icon !== undefined && <span className="page-icon">{page.icon}</span>}
                      {page.title}
                      <span className="trash-item-meta">
                        {childCount > 0 ? tSo('khung.trang.thungRac.soCon', childCount) : ''}
                        {page.deletedAt !== undefined ? t('khung.trang.thungRac.daXoaLuc', { ngay: dinhDangNgay(page.deletedAt) }) : ''}
                      </span>
                    </span>
                    <button
                      type="button"
                      aria-label={t('khung.trang.thungRac.khoiPhucAria', { ten: page.title })}
                      onClick={() => {
                        // Bấm xong, dòng này unmount khỏi <ul> (rời trạng
                        // thái thùng rác) → nếu không trả focus về dialog,
                        // trình duyệt để focus rơi về <body>. Radix
                        // FocusScope không tự cứu ca focus rơi giữa chừng
                        // này (chỉ can thiệp lúc mount/unmount toàn Content),
                        // nên Esc lần sau coi như gõ ngoài dialog và Radix
                        // có thể đóng nhầm ý.
                        dialogRef.current?.focus()
                        onRestore(page.id)
                      }}
                    >
                      {t('khung.trang.thungRac.khoiPhuc')}
                    </button>
                    {confirmingId === page.id ? (
                      <button
                        type="button"
                        className="trash-danger"
                        aria-label={t('khung.trang.thungRac.chacXoaAria', { ten: page.title })}
                        onClick={() => {
                          // Cùng lý do với nút Khôi phục ở trên: dòng này
                          // cũng unmount, phải trả focus về dialog trước khi
                          // rời (Radix FocusScope không tự cứu ca này).
                          dialogRef.current?.focus()
                          setConfirmingId(null)
                          onHardDelete(page.id)
                        }}
                      >
                        {t('khung.trang.thungRac.chacXoa')}
                      </button>
                    ) : (
                      <button
                        type="button"
                        aria-label={t('khung.trang.thungRac.xoaAria', { ten: page.title })}
                        onClick={() => setConfirmingId(page.id)}
                      >
                        {t('khung.trang.thungRac.xoa')}
                      </button>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </Dialog.Content>
      </Dialog.Overlay>
    </Dialog.Root>
  )
}
