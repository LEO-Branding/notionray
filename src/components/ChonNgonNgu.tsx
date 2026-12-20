import { luuNgonNgu, ngonNguHienTai, NHAN_CHON_NGON_NGU, TEN_NGON_NGU, urlVoiNgonNgu } from '../i18n'
import type { NgonNgu } from '../i18n'

const NGON_NGU: NgonNgu[] = ['en', 'vi']

interface Props {
  /** Tiêm để test không chạm `location`. */
  taiLai?: () => void
  /** Khi không ghi được localStorage: điều hướng tới URL có `?lang=`. */
  diToiUrl?: (url: string) => void
}

/** Tải lại thay vì đổi nóng: chuỗi đã render ở nhiều nơi (editor, từ điển BlockNote) chỉ đọc ngôn ngữ lúc dựng. */
function ChonNgonNgu({ taiLai = () => location.reload(), diToiUrl = (u) => location.assign(u) }: Props) {
  return (
    <select
      className="chon-ngon-ngu"
      aria-label={NHAN_CHON_NGON_NGU}
      title={NHAN_CHON_NGON_NGU}
      value={ngonNguHienTai()}
      onChange={(e) => {
        const lang = e.target.value as NgonNgu
        if (lang === ngonNguHienTai()) return
        if (luuNgonNgu(lang)) taiLai()
        else diToiUrl(urlVoiNgonNgu(location.href, lang))
      }}
    >
      {NGON_NGU.map((l) => (
        <option key={l} value={l}>
          {TEN_NGON_NGU[l]}
        </option>
      ))}
    </select>
  )
}

export default ChonNgonNgu
