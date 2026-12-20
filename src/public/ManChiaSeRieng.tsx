import { layDangNhapCongKhai } from '../plugins/dangKyCongKhai'
import { t } from '../i18n/dich'

interface Props {
  kind: 'can-dang-nhap' | 'khoa-hong' | 'khong-duoc-moi'
  /** Email của CHÍNH người gọi (server trả trong body 403) — null khi key namespace cũ không có email. */
  email: string | null
  /** Tiêm để test: jsdom không cho spy `location.assign`. */
  dieuHuong?: (url: string) => void
}

/**
 * Ba màn — chunk lazy: khách đọc trang công khai thường
 * không trả byte nào cho nó (trần `publicEntrySize`). Nút đăng nhập ghi nonce
 * kèm `returnTo` = đường dẫn hiện tại rồi đi theo plugin đăng nhập; app quay
 * về đúng đây sau khi cấp key. Không có plugin đăng nhập thì ẩn nút (khách /p/
 * không có chỗ dán key). Bundle này KHÔNG tự exchange — không cấp key thứ hai,
 * không nhân đôi logic đổi chủ/xoá IndexedDB.
 */
export default function ManChiaSeRieng({ kind, email, dieuHuong = (url) => location.assign(url) }: Props) {
  const cach = layDangNhapCongKhai()
  const dangNhap = () => {
    if (cach === null) return
    cach.truocKhiDi?.(location.pathname)
    dieuHuong(cach.url())
  }
  // Khác tài khoản đang đăng nhập trên nhà cung cấp SSO, nên nút
  // phải kéo theo `?prompt=login` để nhà cung cấp SSO đăng xuất phiên cũ TRƯỚC
  // khi đưa tới màn đăng nhập — không thì `/notion/go` cấp lại JWT của đúng
  // tài khoản cũ và người xem quay lại 403 này lần nữa.
  const dangNhapTaiKhoanKhac = () => {
    if (cach === null) return
    cach.truocKhiDi?.(location.pathname)
    dieuHuong(cach.url({ hostname: window.location.hostname, promptLogin: true }))
  }
  if (kind === 'can-dang-nhap') {
    return (
      <div data-testid="public-can-dang-nhap" className="public-message">
        <h1>{t('congKhai.rieng.canDangNhap.tieuDe')}</h1>
        <p>{cach !== null ? t('congKhai.rieng.canDangNhap.moTa', { ten: cach.ten }) : t('congKhai.rieng.canDangNhap.moTaKhongTen')}</p>
        {cach !== null && <button type="button" className="public-message-nut" onClick={dangNhap}>{t('congKhai.rieng.canDangNhap.nut')}</button>}
      </div>
    )
  }
  // 401 `unauthorized`: key trên máy đã bị thu hồi/hỏng.
  // `keyAuthTuyChon` fail-closed nên link CÔNG KHAI cũng rơi vào đây — không
  // được nói "chia sẻ riêng". Đăng nhập lại → SsoExchange làm mới key (cùng
  // chủ, không xoá dữ liệu cục bộ) rồi quay về đúng trang này.
  if (kind === 'khoa-hong') {
    return (
      <div data-testid="public-khoa-hong" className="public-message">
        <h1>{t('congKhai.rieng.khoaHong.tieuDe')}</h1>
        <p>{t('congKhai.rieng.khoaHong.moTa')}</p>
        {cach !== null && <button type="button" className="public-message-nut" onClick={dangNhap}>{t('congKhai.rieng.khoaHong.nut')}</button>}
      </div>
    )
  }
  return (
    <div data-testid="public-khong-duoc-moi" className="public-message">
      <h1>{t('congKhai.rieng.khongDuocMoi.tieuDe')}</h1>
      <p>
        {email === null
          ? t('congKhai.rieng.khongDuocMoi.khongEmail')
          : <>{t('congKhai.rieng.khongDuocMoi.taiKhoan')} <strong>{email}</strong> {t('congKhai.rieng.khongDuocMoi.khongCoTrongDanhSach')}</>}
      </p>
      <p>{t('congKhai.rieng.khongDuocMoi.huongDan')}</p>
      {cach !== null && <button type="button" className="public-message-nut" onClick={dangNhapTaiKhoanKhac}>{t('congKhai.rieng.khongDuocMoi.nut')}</button>}
    </div>
  )
}
