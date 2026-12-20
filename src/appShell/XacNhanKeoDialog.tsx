import * as Dialog from '@radix-ui/react-dialog'
import { t } from '../i18n/dich'

/** Cú kéo vào một cây đang chia sẻ, chờ người dùng xác nhận. */
export interface XacNhanKeo {
  pageId: string
  parentId: string
  orderedSiblingIds: string[]
  tenGoc: string | null // null = không kiểm tra được (đang nạp hoặc nạp hỏng)
  /** Cây đích nhận là chia sẻ riêng (người được mời) hay công khai (ai có link). */
  rieng: boolean
}

export default function XacNhanKeoDialog({
  xacNhanKeo,
  onHuy,
  onTiepTuc,
}: {
  xacNhanKeo: XacNhanKeo | null
  onHuy: () => void
  onTiepTuc: (keo: XacNhanKeo) => void
}) {
  return (
    <Dialog.Root
      open={xacNhanKeo !== null}
      onOpenChange={(mo) => {
        if (!mo) onHuy()
      }}
    >
      {/* Không Portal — cùng pattern SearchModal/TrashModal: Content nằm
          TRONG Overlay để CSS flex-centering hiện có dùng lại nguyên vẹn. */}
      <Dialog.Overlay className="search-overlay">
        <Dialog.Content className="search-modal confirm-public-move" data-testid="confirm-public-move">
          <Dialog.Title asChild>
            <h3 className="confirm-public-move-title">
              {xacNhanKeo?.rieng ? t('khung.trang.keo.tieuRieng') : t('khung.trang.keo.tieuCongKhai')}
            </h3>
          </Dialog.Title>
          <Dialog.Description className="confirm-public-move-text">
            {xacNhanKeo?.tenGoc === null
              ? t('khung.trang.keo.khongKiemTra')
              : xacNhanKeo?.rieng
                ? xacNhanKeo.tenGoc === ''
                  ? t('khung.trang.keo.riengKhongTen')
                  : t('khung.trang.keo.riengCoTen', { ten: xacNhanKeo.tenGoc ?? '' })
                : xacNhanKeo?.tenGoc === ''
                  ? t('khung.trang.keo.congKhaiKhongTen')
                  : t('khung.trang.keo.congKhaiCoTen', { ten: xacNhanKeo?.tenGoc ?? '' })}
          </Dialog.Description>
          <div className="confirm-public-move-actions">
            <button
              type="button"
              data-testid="confirm-public-move-cancel"
              onClick={onHuy}
            >
              {t('khung.trang.huy')}
            </button>
            <button
              type="button"
              className="confirm-public-move-ok"
              data-testid="confirm-public-move-ok"
              onClick={() => {
                if (xacNhanKeo === null) return
                onTiepTuc(xacNhanKeo)
              }}
            >
              {t('khung.trang.keo.tiepTuc')}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Overlay>
    </Dialog.Root>
  )
}
