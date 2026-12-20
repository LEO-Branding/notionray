import { useEffect, useState } from 'react'
import { docCauHinhTelegram, guiTinThuTelegram, luuChatIdTelegram, LoiTinThu, type MaLoiTinThu } from '../share/telegramApi'
import { t } from '../i18n/dich'
import type { KhoaDich } from '../i18n/kieu'

export interface CauHinhTelegramProps {
  onLoi: (message: string) => void
  onTin: (message: string) => void
}

type TrangThai = 'dang-nap' | 'loi' | 'bot-tat' | 'san-sang'
type TrangThaiThu = 'ranh' | 'dang-gui' | 'da-gui' | 'loi'
/** Cùng luật với `CHAT_ID_RE` server (formPhanHoi.ts) — chỉ để vô hiệu nút Lưu sớm, server vẫn là nguồn sự thật. */
const CHAT_ID_RE = /^-?\d{1,20}$/
// Khoá Record là mã server; chữ tra lúc render theo ngôn ngữ hiện hành.
const KHOA_THONG_DIEP_THU: Record<MaLoiTinThu, KhoaDich> = {
  'chua-co-chat-id': 'khung.form.telegram.thu.chuaCoChatId',
  telegram: 'khung.form.telegram.thu.telegram',
  'bot-chua-cau-hinh': 'khung.form.telegram.botChuaCauHinh',
  unavailable: 'khung.form.telegram.thu.unavailable',
  khac: 'khung.form.telegram.thu.khac',
}

/**
 * Khối cấu hình Telegram theo USER trong panel Form. Sống
 * trong chunk lazy PanelFormNoiDung; mỗi lần mở panel là một lượt mount mới —
 * `docCauHinhTelegram` cache theo khoá API nên mở lại không tốn request.
 */
export default function CauHinhTelegram({ onLoi, onTin }: CauHinhTelegramProps) {
  const [trangThai, setTrangThai] = useState<TrangThai>('dang-nap')
  const [daLuu, setDaLuu] = useState<string | null>(null)
  const [nhap, setNhap] = useState('')
  const [dangLuu, setDangLuu] = useState(false)
  const [thu, setThu] = useState<TrangThaiThu>('ranh')
  const [loiThu, setLoiThu] = useState<string | null>(null)

  useEffect(() => {
    let huy = false
    docCauHinhTelegram()
      .then((c) => {
        if (huy) return
        setDaLuu(c.chatId)
        setNhap(c.chatId ?? '')
        setTrangThai(c.botSanSang ? 'san-sang' : 'bot-tat')
      })
      .catch(() => { if (!huy) setTrangThai('loi') })
    return () => { huy = true }
  }, [])

  const chuoi = nhap.trim()
  const giaTriMoi = chuoi === '' ? null : chuoi
  const hopLe = chuoi === '' || CHAT_ID_RE.test(chuoi)
  const khoa = trangThai !== 'san-sang' || dangLuu

  const luu = async () => {
    setDangLuu(true)
    try {
      await luuChatIdTelegram(giaTriMoi)
      setDaLuu(giaTriMoi)
      setThu('ranh')
      onTin(t(giaTriMoi === null ? 'khung.form.telegram.daGo' : 'khung.form.telegram.daLuu'))
    } catch (error) {
      onLoi(error instanceof Error ? error.message : t('khung.form.telegram.khongLuu'))
    } finally {
      setDangLuu(false)
    }
  }
  const guiThu = async () => {
    setThu('dang-gui')
    setLoiThu(null)
    try {
      await guiTinThuTelegram()
      setThu('da-gui')
    } catch (error) {
      setThu('loi')
      setLoiThu(error instanceof LoiTinThu ? t(KHOA_THONG_DIEP_THU[error.ma]) : error instanceof Error ? error.message : t(KHOA_THONG_DIEP_THU.khac))
    }
  }

  return (
    <section className="telegram-cau-hinh" aria-labelledby="telegram-cau-hinh-tieu-de">
      <h4 id="telegram-cau-hinh-tieu-de" className="telegram-cau-hinh-tieu-de">{t('khung.form.telegram.tieuDe')}</h4>
      {trangThai === 'dang-nap' ? (
        <p className="phan-hoi-trong">{t('khung.form.dangTai')}</p>
      ) : trangThai === 'loi' ? (
        <p className="phan-hoi-trong" role="alert">{t('khung.form.telegram.khongTai')}</p>
      ) : (
        <>
          {trangThai === 'bot-tat' && <p className="trash-hint" data-testid="telegram-bot-tat">{t('khung.form.telegram.botChuaCauHinh')}</p>}
          <p className="trash-hint">{t('khung.form.telegram.huongDan')}</p>
          <div className="telegram-cau-hinh-hang">
            <label htmlFor="telegram-chat-id">{t('khung.form.telegram.chatId')}</label>
            <input
              id="telegram-chat-id"
              inputMode="numeric"
              autoComplete="off"
              value={nhap}
              disabled={khoa}
              aria-invalid={!hopLe}
              onChange={(e) => setNhap(e.target.value)}
            />
          </div>
          {/* Cùng khuôn nút nhỏ của panel (`.phan-hoi-nut-nho`, như "Tải lại") —
              trước là <button> trần lấy style mặc định trình duyệt, lạc tông. */}
          <div className="telegram-cau-hinh-nut">
            <button type="button" className="phan-hoi-nut-nho" disabled={khoa || !hopLe || giaTriMoi === daLuu} onClick={() => void luu()}>{t('khung.form.telegram.luu')}</button>
            <button type="button" className="phan-hoi-nut-nho" disabled={khoa || daLuu === null || thu === 'dang-gui'} onClick={() => void guiThu()}>
              {t(thu === 'dang-gui' ? 'khung.form.telegram.dangGui' : 'khung.form.telegram.guiThu')}
            </button>
          </div>
          {thu === 'da-gui' && <p className="telegram-ket-qua" role="status">{t('khung.form.telegram.daGui')}</p>}
          {thu === 'loi' && loiThu !== null && <p className="telegram-ket-qua is-loi" role="alert">{loiThu}</p>}
        </>
      )}
    </section>
  )
}
