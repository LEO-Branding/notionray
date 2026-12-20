// Badge trạng thái luồng bài blog trên header trang.
// Trang chưa thuộc luồng thấy nút "Đưa vào luồng blog" ở CÙNG vị trí — đây là
// đường vào duy nhất cho bài không xuất phát từ overlay của dispatcher.
import { useRef, useState } from 'react'
import { DANH_SACH_TRANG_THAI_BAI, type TrangThaiBai } from '../collab/baiBlog'
import { useDongKhiBamNgoai } from './useDongKhiBamNgoai'
import { t } from '../i18n/dich'

/** Nhãn hiển thị — copy UI sống ở catalog (baiBlog.ts chỉ giữ mô hình dữ liệu).
 *  Sidebar (chấm trạng thái) dùng chung hàm này. KHÔNG emoji (quyết định
 *  của chủ dự án): trạng thái nói bằng chấm màu `.page-status-dot[data-trang-thai]`
 *  đứng trước nhãn — cùng một ngôn ngữ với chấm trong sidebar.
 *  "Gỡ đăng" (go_dang) KHÁC nút "Gỡ khỏi luồng blog" bên dưới
 *  (nút đó xoá hẳn trạng thái, trang thành trang thường). Khoá `y_tuong`,
 *  `dang_dang`… là dữ liệu: chỉ nhãn được dịch. */
export function nhanTrangThai(k: TrangThaiBai): string {
  return t(`khung.sidebar.baiBlog.trangThai.${k}`)
}

/** Chấm màu trạng thái — cùng class/data attribute với chấm sidebar để dùng
 *  chung bảng màu trong App.css; trang trí thuần nên ẩn khỏi screen reader. */
function ChamTrangThai({ trangThai }: { trangThai: TrangThaiBai }) {
  return <span className="page-status-dot" data-trang-thai={trangThai} aria-hidden="true" />
}

interface BadgeTrangThaiBaiProps {
  pageId: string
  /** `undefined` = trang thường, ngoài luồng blog. */
  trangThai: TrangThaiBai | undefined
  onSetTrangThai: (pageId: string, trangThai: TrangThaiBai | null) => void
}

function BadgeTrangThaiBai({ pageId, trangThai, onSetTrangThai }: BadgeTrangThaiBaiProps) {
  const [mo, setMo] = useState(false)
  const goc = useRef<HTMLDivElement>(null)
  useDongKhiBamNgoai(goc, mo, () => setMo(false))

  if (trangThai === undefined) {
    return (
      <button
        type="button"
        className="nut-vao-luong-blog"
        data-testid="nut-vao-luong-blog"
        title={t('khung.sidebar.baiBlog.vaoLuongTitle')}
        onClick={() => onSetTrangThai(pageId, 'y_tuong')}
      >
        {t('khung.sidebar.baiBlog.vaoLuong')}
      </button>
    )
  }
  return (
    <div className="badge-trang-thai" ref={goc}>
      {/* Màu theo trạng thái đặt qua `data-trang-thai` + attribute selector
          trong App.css (cùng khuôn `.sync-status[data-status=…]`), KHÔNG phải
          className ghép template literal: gate F021 (legacyEditorRemoval.test.ts)
          chỉ quét được string literal tĩnh trong className, một class modifier
          động theo `${trangThai}` sẽ bị báo "chết" oan. */}
      <button
        type="button"
        className="badge-trang-thai__nut"
        data-trang-thai={trangThai}
        data-testid="badge-trang-thai-bai"
        aria-haspopup="listbox"
        aria-expanded={mo}
        onClick={() => setMo((v) => !v)}
      >
        <ChamTrangThai trangThai={trangThai} />
        {nhanTrangThai(trangThai)}
      </button>
      {mo && (
        <div className="badge-trang-thai__menu" role="listbox" aria-label={t('khung.sidebar.baiBlog.trangThaiBai')}>
          {DANH_SACH_TRANG_THAI_BAI.map((tt) => (
            <button
              key={tt}
              type="button"
              role="option"
              aria-selected={tt === trangThai}
              data-testid={`chon-trang-thai-${tt}`}
              onClick={() => {
                onSetTrangThai(pageId, tt)
                setMo(false)
              }}
            >
              <ChamTrangThai trangThai={tt} />
              {nhanTrangThai(tt)}
            </button>
          ))}
          <button
            type="button"
            className="badge-trang-thai__go"
            data-testid="go-khoi-luong-blog"
            onClick={() => {
              onSetTrangThai(pageId, null)
              setMo(false)
            }}
          >
            {t('khung.sidebar.baiBlog.goKhoiLuong')}
          </button>
        </div>
      )}
    </div>
  )
}

export default BadgeTrangThaiBai
