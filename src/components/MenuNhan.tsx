import { useState } from 'react'
import * as Popover from '@radix-ui/react-popover'
import { khoaNhan, type ThongKeNhan } from '../collab/nhan'
import { t } from '../i18n/dich'
import { IconTag } from './icons'
import Tip from './Tip'

interface MenuNhanProps {
  danhSach: readonly ThongKeNhan[]
  nhanDangLoc: string | null
  /** Chọn một nhãn để lọc; `null` = bỏ lọc. Popover tự đóng sau khi chọn. */
  onChon: (nhan: string | null) => void
}

/**
 * Menu "Nhãn" trên hàng công cụ sidebar. Radix
 * Popover như IconPicker (không đi qua SidebarTool: cái đó không có API đóng
 * sau khi chọn). Danh sách + số trang do App tính (`tatCaNhan`).
 */
export default function MenuNhan({ danhSach, nhanDangLoc, onChon }: MenuNhanProps) {
  const [open, setOpen] = useState(false)
  // So theo KHOÁ (hạ hoa/thường) chứ không so chuỗi chặt — nhanDangLoc có thể
  // đến từ chip trên trang, viết hoa/thường khác dạng canonical trong danhSach.
  const khoaDangLoc = nhanDangLoc === null ? null : khoaNhan(nhanDangLoc)
  function chon(nhan: string | null) {
    onChon(nhan)
    setOpen(false)
  }
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Tip label={t('khung.sidebar.nhan.locTheo')}>
        <Popover.Trigger asChild>
          <button
            type="button"
            className="sidebar-tool-button"
            data-testid="menu-nhan-button"
            aria-label={t('khung.sidebar.nhan.locTheo')}
            aria-expanded={open}
          >
            <span className="sidebar-tool-icon"><IconTag /></span>
            <span className="sidebar-tool-label">{t('khung.sidebar.nhan.ten')}</span>
          </button>
        </Popover.Trigger>
      </Tip>
      <Popover.Content
        className="menu-nhan-popover"
        data-testid="menu-nhan-popover"
        side="bottom"
        align="start"
        sideOffset={4}
      >
        {danhSach.length === 0 ? (
          <p className="menu-nhan-trong" data-testid="menu-nhan-trong">{t('khung.sidebar.nhan.chuaCo')}</p>
        ) : (
          <ul className="menu-nhan-list">
            {nhanDangLoc !== null && (
              <li>
                <button type="button" className="menu-nhan-item" data-testid="menu-nhan-bo" onClick={() => chon(null)}>
                  {t('khung.sidebar.nhan.boLoc')}
                </button>
              </li>
            )}
            {danhSach.map((th, i) => (
              <li key={th.nhan}>
                <button
                  type="button"
                  className={khoaNhan(th.nhan) === khoaDangLoc ? 'menu-nhan-item active' : 'menu-nhan-item'}
                  data-testid={`menu-nhan-item-${i}`}
                  onClick={() => chon(th.nhan)}
                >
                  <span className="menu-nhan-ten">#{th.nhan}</span>
                  <span className="menu-nhan-dem">{th.soTrang}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Popover.Content>
    </Popover.Root>
  )
}
