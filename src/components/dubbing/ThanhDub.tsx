import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { layDangNhap } from '../../plugins/dangKy'
import { t } from '../../i18n/dich'
import type { ManDub } from './app/manDub'
import ChonGiong from './ChonGiong'
import LogoDub from './LogoDub'
import type { NhomGiong } from './giongDub'
import './dubbing.css'

interface ThanhDubProps {
  /** `khach` = chưa có khoá: chỉ logo và "Đăng nhập". */
  kieu: 'khach' | 'dang-nhap'
  man: ManDub
  /** Tiêu đề hàng đơn của điện thoại. */
  tieuDe: string
  dienThoai: boolean
  /** URL mà SSO đưa người dùng quay về sau khi đăng nhập. */
  returnTo: string
  onVeNha: () => void
  onQuayLai: () => void
  url: string
  onDoiUrl: (v: string) => void
  onGui: () => void
  /** Link vừa gửi không phải YouTube. */
  linkHong: boolean
  /** Chưa có giọng nào để gửi. */
  khoa: boolean
  /** Lý do chặn gửi (hết lượt, thiếu quyền, chạm trần trang); `null` = gửi được. */
  loi: string | null
  nhomGiong: NhomGiong[]
  giongChon: string | null
  onChonGiong: (id: string) => void
  /** Saves the link as a bookmark; the button renders only when set. */
  onLuu?: () => void
  /** Opens the bookmark list; the nav item renders only when set. */
  onBookmark?: () => void
}

/**
 * Thanh trên cùng của app lồng tiếng. Máy tính: viên thuốc gồm ô link, giọng và
 * nút gửi, để bắt đầu một bản lồng từ mọi màn. Điện thoại: một hàng quay lại +
 * tiêu đề; viên thuốc không render (không chỉ ẩn) để `dub-url` / `dub-gui` không
 * bao giờ có hai bản trong DOM — Playwright strict mode đếm cả node ẩn.
 */
export default function ThanhDub({
  kieu,
  man,
  tieuDe,
  dienThoai,
  returnTo,
  onVeNha,
  onQuayLai,
  url,
  onDoiUrl,
  onGui,
  linkHong,
  khoa,
  loi,
  nhomGiong,
  giongChon,
  onChonGiong,
  onLuu,
  onBookmark,
}: ThanhDubProps) {
  // Nút không khoá theo `loi`: ngoài màn "Thêm video" không chỗ nào khác hiện lý
  // do, nên bấm gửi mới báo. Gắn với url lúc bấm để sửa link là ẩn.
  const [urlBaoLoi, setUrlBaoLoi] = useState<string | null>(null)
  const hienLoi = loi !== null && urlBaoLoi === url

  function gui(e: FormEvent) {
    e.preventDefault()
    // The shell decides: it still opens a video the user already has, which needs no allowance.
    if (loi !== null) setUrlBaoLoi(url)
    onGui()
  }

  const thanhRef = useRef<HTMLElement>(null)

  // Chiều cao thanh đổi theo màn và bề rộng; nội dung dính ngay dưới nó cần số đo thật.
  useEffect(() => {
    const thanh = thanhRef.current
    const goc = document.documentElement
    if (!thanh || typeof ResizeObserver === 'undefined') return
    const ghi = () => goc.style.setProperty('--dub-thanh-cao', `${thanh.getBoundingClientRect().height}px`)
    ghi()
    const quan = new ResizeObserver(ghi)
    quan.observe(thanh)
    return () => {
      quan.disconnect()
      goc.style.removeProperty('--dub-thanh-cao')
    }
  }, [])

  const nhan = (
    <div className="dub-thanh-nhan">
      <LogoDub />
      <div className="dub-thanh-chu">
        <span className="dub-thanh-ten">{t('editor.youtube.longTieng')}</span>
      </div>
    </div>
  )

  const cachDangNhap = kieu === 'khach' ? layDangNhap() : null
  const dangNhap =
    cachDangNhap !== null ? (
      <a href={cachDangNhap.url()} className="dub-thanh-dang-nhap" onClick={() => cachDangNhap.truocKhiDi?.(returnTo)}>
        {t('khung.dub.dangNhap')}
      </a>
    ) : null

  if (dienThoai) {
    return (
      <header className="dub-thanh dub-thanh-dt" data-testid="dub-thanh" ref={thanhRef}>
        {man.man !== 'nha' && (
          <button type="button" className="dub-thanh-lui" aria-label={t('khung.dub.quayLai')} onClick={onQuayLai}>
            ←
          </button>
        )}
        <span className="dub-thanh-tieu-de">{tieuDe}</span>
        {dangNhap}
      </header>
    )
  }

  return (
    <header className="dub-thanh" data-testid="dub-thanh" ref={thanhRef}>
      {nhan}
      {kieu === 'dang-nhap' ? (
        // The add screen carries its own `dub-url` / `dub-gui`; the pill would duplicate them.
        <>
          {man.man !== 'them' && (
            <form className="dub-thanh-form" onSubmit={gui} noValidate>
              <div className="dub-thanh-o">
                <input
                  data-testid="dub-url"
                  className="dub-thanh-url"
                  type="url"
                  inputMode="url"
                  aria-label={t('editor.youtube.linkAria')}
                  placeholder={t('editor.youtube.danLink')}
                  value={url}
                  aria-invalid={linkHong}
                  onChange={(e) => onDoiUrl(e.currentTarget.value)}
                />
                <ChonGiong
                  className="dub-thanh-giong"
                  nhomGiong={nhomGiong}
                  giongChon={giongChon}
                  onChonGiong={onChonGiong}
                />
                <button type="submit" className="dub-thanh-gui" data-testid="dub-gui" disabled={khoa} title={khoa && loi !== null ? loi : undefined}>
                  {t('editor.youtube.longTieng')}
                </button>
                {onLuu !== undefined && (
                  <button type="button" className="dub-thanh-luu" data-testid="dub-luu-link" onClick={onLuu}>
                    {t('khung.dub.luu')}
                  </button>
                )}
              </div>
              {hienLoi ? (
                <p className="dub-thanh-loi" role="alert">
                  {loi}
                </p>
              ) : (
                linkHong && (
                  <p className="dub-thanh-loi" role="alert">
                    {t('editor.youtube.linkKhongHopLe')}
                  </p>
                )
              )}
            </form>
          )}
          <nav className="dub-thanh-nut" aria-label={t('khung.dub.cheDoAria')}>
            <button type="button" aria-pressed={man.man === 'nha'} onClick={onVeNha}>
              {t('khung.dub.videoCuaToi')}
            </button>
            {onBookmark !== undefined && (
              <button type="button" data-testid="dub-nav-bookmark" aria-pressed={man.man === 'bookmark'} onClick={onBookmark}>
                {t('khung.dub.bookmark')}
              </button>
            )}
          </nav>
        </>
      ) : (
        <>
          {/* A guest arriving on a shared `?demo=` link has no other way to the demo list. */}
          {man.man === 'demo' && (
            <nav className="dub-thanh-nut" aria-label={t('khung.dub.cheDoAria')}>
              <button type="button" data-testid="dub-khach-ve-danh-sach" onClick={onVeNha}>
                {t('khung.dub.veDanhSach')}
              </button>
            </nav>
          )}
          {dangNhap}
        </>
      )}
    </header>
  )
}
