import { forwardRef, useRef, useState, type ReactNode } from 'react'
import * as Popover from '@radix-ui/react-popover'
import { t, tSo } from '../i18n/dich'
import Tip from './Tip'
import { IconClipboard, IconDots, IconFileDown, IconHistory, IconInbox } from './icons'

interface MenuThemTopbarProps {
  onXuatMarkdown: () => void
  onXuatPdf: () => void
  /** Khoá cả hai mục Xuất: cờ busy CHUNG của hai đường xuất (xem `useXuatTrang`)
   * HOẶC doc chưa khớp trang (Main truyền `null` cho hook → bấm là no-op câm). */
  xuatKhoa: boolean
  /** Ba mục panel là tuỳ chọn: thiếu handler thì không có mục — cùng gate với
   * các nút topbar cũ (Lịch sử/Form cần khoá API, Phản hồi chỉ ở trang form). */
  onLichSu?: () => void
  lichSuMo?: boolean
  /** Chunk lazy của panel Lịch sử đang tải lần đầu: mục khoá + `aria-busy`,
   * nút ⋯ cũng `aria-busy` vì menu đã đóng ngay khi chọn mục. */
  lichSuDangTai?: boolean
  onForm?: () => void
  formMo?: boolean
  /** Tổng phản hồi chưa xem — in cạnh mục "Form" và làm chấm báo trên nút ⋯. */
  formChuaXem: number
  onPhanHoi?: () => void
  phanHoiMo?: boolean
}

/**
 * Nút ⋯ "Thêm" trên topbar — gom Xuất Markdown/PDF, Lịch sử phiên bản, Form
 * và Phản hồi vào một menu, để topbar chỉ còn badge, AI và Chia sẻ (khuôn
 * Notion). Radix Popover như `MenuNhan`; nội dung là `role="menu"` tự dựng.
 *
 * Chọn một mục MỞ PANEL thì `onCloseAutoFocus` bị chặn: mặc định Radix trả
 * focus về nút ⋯ lúc đóng, mà lượt đó chạy SAU effect focus của panel vừa
 * mount → focus bị giật khỏi panel, Esc trên `<aside>` chết (đúng bẫy
 * "focus kẹt ở nút" đã ghi ở Main). Đóng bằng Esc/bấm ngoài vẫn trả focus
 * về nút như thường.
 */
const MenuThemTopbar = forwardRef<HTMLButtonElement, MenuThemTopbarProps>(function MenuThemTopbar(
  {
    onXuatMarkdown, onXuatPdf, xuatKhoa, onLichSu, lichSuMo = false, lichSuDangTai,
    onForm, formMo = false, formChuaXem, onPhanHoi, phanHoiMo = false,
  },
  ref,
) {
  const [open, setOpen] = useState(false)
  const daChonMuc = useRef(false)
  const coChuaXem = formChuaXem > 0
  const tenNut = coChuaXem ? tSo('khung.trang.menuThem.tenCoChuaXem', formChuaXem) : t('khung.trang.menuThem.ten')

  function chon(hanhDong: () => void, moPanel: boolean) {
    daChonMuc.current = moPanel
    setOpen(false)
    hanhDong()
  }

  function mucPanel(opts: {
    testid: string; icon: ReactNode; nhan: ReactNode; mo: boolean; onChon: () => void; srOnly?: string; dangTai?: boolean
  }) {
    return (
      <li role="none">
        <button
          type="button"
          role="menuitemcheckbox"
          aria-checked={opts.mo}
          aria-busy={opts.dangTai}
          disabled={opts.dangTai}
          className="menu-them-item"
          data-testid={opts.testid}
          onClick={() => chon(opts.onChon, true)}
        >
          <span className="menu-them-icon" aria-hidden="true">{opts.icon}</span>
          {opts.nhan}
          {opts.srOnly !== undefined && (
            <>
              {' '}
              <span className="sr-only">{opts.srOnly}</span>
            </>
          )}
        </button>
      </li>
    )
  }

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Tip label={tenNut}>
        <Popover.Trigger asChild>
          <button
            ref={ref}
            type="button"
            className="share-button menu-them-nut"
            data-testid="nut-menu-them"
            aria-label={tenNut}
            aria-expanded={open}
            aria-haspopup="menu"
            aria-busy={lichSuDangTai}
          >
            <IconDots />
            {coChuaXem && <span className="menu-them-cham" data-testid="menu-them-cham" aria-hidden="true" />}
          </button>
        </Popover.Trigger>
      </Tip>
      <Popover.Content
        className="menu-them-popover"
        data-testid="menu-them-popover"
        side="bottom"
        align="end"
        sideOffset={4}
        onCloseAutoFocus={(e) => {
          if (daChonMuc.current) e.preventDefault()
          daChonMuc.current = false
        }}
      >
        <ul role="menu" aria-label={t('khung.trang.menuThem.ten')} className="menu-them-list">
          <li role="none">
            <button
              type="button"
              role="menuitem"
              className="menu-them-item"
              data-testid="export-md-button"
              disabled={xuatKhoa}
              onClick={() => chon(onXuatMarkdown, false)}
            >
              <span className="menu-them-icon" aria-hidden="true"><IconFileDown /></span>
              {t('khung.trang.menuThem.xuatMarkdown')}
            </button>
          </li>
          <li role="none">
            <button
              type="button"
              role="menuitem"
              className="menu-them-item"
              data-testid="export-pdf-button"
              disabled={xuatKhoa}
              onClick={() => chon(onXuatPdf, false)}
            >
              <span className="menu-them-icon" aria-hidden="true"><IconFileDown /></span>
              {t('khung.trang.menuThem.xuatPdf')}
            </button>
          </li>
          {(onLichSu !== undefined || onForm !== undefined || onPhanHoi !== undefined) && (
            <li role="separator" className="menu-them-vach" />
          )}
          {onLichSu !== undefined && mucPanel({
            testid: 'nut-lich-su', icon: <IconHistory />, nhan: t('khung.trang.menuThem.lichSu'), mo: lichSuMo, onChon: onLichSu,
            dangTai: lichSuDangTai,
          })}
          {onForm !== undefined && mucPanel({
            testid: 'open-form-button',
            icon: <IconClipboard />,
            nhan: coChuaXem ? t('khung.trang.menuThem.formCoSo', { n: formChuaXem }) : t('khung.trang.menuThem.form'),
            mo: formMo,
            onChon: onForm,
            srOnly: coChuaXem ? t('khung.trang.menuThem.chuaXem') : undefined,
          })}
          {onPhanHoi !== undefined && mucPanel({ testid: 'nut-phan-hoi', icon: <IconInbox />, nhan: t('khung.trang.menuThem.phanHoi'), mo: phanHoiMo, onChon: onPhanHoi })}
        </ul>
      </Popover.Content>
    </Popover.Root>
  )
})

export default MenuThemTopbar
