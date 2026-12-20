import { useEffect, useRef, useState } from 'react'
import { datDanhSachMoi, docDanhSachMoi, PublicLinkError } from '../share/publicLinksApi'
import { layDanhSachNguoiDung } from '../share/chiaSeApi'
import { useNguoiDung } from '../sync/nguoiDungStore'
import { t } from '../i18n/dich'

interface Props {
  slug: string
  onLoi: (message: string) => void
}

/** Chỉ để `aria-invalid` + khoá nút — server là nơi kiểm thật (cùng regex). */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const chuanHoa = (e: string) => e.trim().toLowerCase()
/** Bản sao `TRAN_MOI` của server (chiaSeDichDanh.ts) — client chặn trước để email thứ 201 không thành một 400 khó hiểu. */
const TRAN_MOI = 200
const thongDiepQuaTran = (): string => t('khung.chiaSe.dichDanh.quaTran', { tran: TRAN_MOI })

/**
 * Lỗi "mọi thao tác sau cũng hỏng" (401 key thu hồi, chưa có key): câu hướng dẫn đã nằm sẵn trong `PublicLinkError`, và Tải lại là vô
 * ích. Trả `null` cho lỗi nhất thời để caller dùng câu chung + Tải lại.
 */
function loiKhongThuLaiDuoc(error: unknown): string | null {
  return error instanceof PublicLinkError && (error.status === 401 || error.status === null) ? error.message : null
}

/** PUT hỏng: map theo `ma` server trả (body 400 không có `message`, `goiChiaSe` chỉ ném câu kèm mã HTTP). */
function thongDiepLoiGhi(error: unknown): string {
  if (error instanceof PublicLinkError) {
    if (error.ma === 'qua-tran') return thongDiepQuaTran()
    if (error.ma === 'bad-request') return t('khung.chiaSe.dichDanh.emailSai')
    return error.message
  }
  return error instanceof Error ? error.message : t('khung.chiaSe.dichDanh.khongCapNhat')
}

/**
 * Khối "Chỉ người được mời" trong SharePopover — chunk lazy, chỉ mount khi
 * phạm vi là dich_danh. Mỗi thay đổi PUT CẢ mảng (optimistic, rollback khi
 * lỗi — khuôn `doiCauHinh`). Admin có thêm droplist mọi user đã từng đăng
 * nhập (nạp lười khi khối mount), user thường chỉ gõ email.
 */
export default function ChiaSeDichDanh({ slug, onLoi }: Props) {
  const [ds, setDs] = useState<string[] | 'dang-nap' | { loi: string | null }>('dang-nap')
  const [nhap, setNhap] = useState('')
  const [lanTai, setLanTai] = useState(0)
  const laAdmin = useNguoiDung()?.role === 'admin'
  const [nguoiDung, setNguoiDung] = useState<{ id: string; email: string }[] | null>(null)
  const onLoiRef = useRef(onLoi)
  onLoiRef.current = onLoi
  // Hai `ghi()` chồng nhau: server là LWW theo lượt TỚI SAU (mỗi PUT
  // mang cả mảng), nên chỉ lượt gửi MỚI NHẤT được nói gì về state — lượt cũ
  // về muộn (kể cả lỗi) bị bỏ qua. Rollback của lượt mới nhất quay về danh
  // sách server ĐÃ XÁC NHẬN (`daXacNhanRef`), không phải "state ngay trước
  // lượt đó" — state ấy chứa thay đổi của lượt cũ có thể chưa lưu được.
  const lanGhiRef = useRef(0)
  const daXacNhanRef = useRef<string[]>([])

  useEffect(() => {
    let huy = false
    setDs('dang-nap')
    docDanhSachMoi(slug)
      .then((e) => { if (huy) return; daXacNhanRef.current = e; setDs(e) })
      .catch((error: unknown) => { if (!huy) setDs({ loi: loiKhongThuLaiDuoc(error) }) })
    return () => { huy = true }
  }, [slug, lanTai])

  useEffect(() => {
    if (!laAdmin) return
    let huy = false
    layDanhSachNguoiDung()
      .then((u) => { if (!huy) setNguoiDung(u) })
      .catch(() => { if (!huy) setNguoiDung([]) }) // 403 (role đổi) hay mạng: không droplist, vẫn gõ tay được
    return () => { huy = true }
  }, [laAdmin])

  const daNap = Array.isArray(ds) ? ds : null
  const nhapChuan = chuanHoa(nhap)
  const nhapHopLe = nhap === '' || EMAIL_RE.test(nhapChuan)
  const daDay = daNap !== null && daNap.length >= TRAN_MOI

  async function ghi(moi: string[]) {
    const lan = ++lanGhiRef.current
    setDs(moi)
    try {
      await datDanhSachMoi(slug, moi)
      if (lan === lanGhiRef.current) daXacNhanRef.current = moi
    } catch (error) {
      if (lan !== lanGhiRef.current) return
      setDs(daXacNhanRef.current)
      onLoiRef.current(thongDiepLoiGhi(error))
    }
  }
  function them(email: string) {
    if (daNap === null) return
    const e = chuanHoa(email)
    if (!EMAIL_RE.test(e)) return
    setNhap('')
    if (daNap.includes(e)) return
    if (daNap.length >= TRAN_MOI) { onLoiRef.current(thongDiepQuaTran()); return }
    void ghi([...daNap, e])
  }
  function go(email: string) {
    if (daNap === null) return
    void ghi(daNap.filter((x) => x !== email))
  }

  if (!Array.isArray(ds) && ds !== 'dang-nap') {
    return (
      <div className="chia-se-moi" data-testid="chia-se-moi">
        <p className="share-note" role="alert">{ds.loi ?? t('khung.chiaSe.dichDanh.khongTai')}</p>
        {ds.loi === null && <button type="button" className="share-open" onClick={() => setLanTai((n) => n + 1)}>{t('khung.chiaSe.dichDanh.taiLai')}</button>}
      </div>
    )
  }
  return (
    <div className="chia-se-moi" data-testid="chia-se-moi">
      <form
        className="chia-se-moi-hang"
        onSubmit={(e) => { e.preventDefault(); them(nhap) }}
      >
        <label className="sr-only" htmlFor={`moi-${slug}`}>{t('khung.chiaSe.dichDanh.nhanEmail')}</label>
        <input
          id={`moi-${slug}`}
          className="share-url"
          type="email"
          placeholder={t('khung.chiaSe.dichDanh.emailMau')}
          value={nhap}
          aria-invalid={nhapHopLe ? undefined : true}
          disabled={daNap === null}
          onChange={(e) => setNhap(e.currentTarget.value)}
        />
        <button type="submit" className="share-copy" disabled={daNap === null || daDay || nhap === '' || !nhapHopLe}>{t('khung.chiaSe.dichDanh.them')}</button>
      </form>
      {daDay && <p className="share-note" role="status">{t('khung.chiaSe.dichDanh.daDay', { tran: TRAN_MOI })}</p>}
      {laAdmin && !daDay && nguoiDung !== null && nguoiDung.length > 0 && (
        <select
          className="chia-se-moi-chon"
          aria-label={t('khung.chiaSe.dichDanh.chonNguoiDung')}
          value=""
          onChange={(e) => { const v = e.currentTarget.value; if (v !== '') them(v) }}
        >
          <option value="">{t('khung.chiaSe.dichDanh.chonNguoiDungPh')}</option>
          {nguoiDung.filter((u) => !(daNap ?? []).includes(chuanHoa(u.email))).map((u) => (
            <option key={u.id} value={u.email}>{u.email}</option>
          ))}
        </select>
      )}
      {daNap === null ? (
        <p className="share-note">{t('khung.chiaSe.dichDanh.dangTai')}</p>
      ) : daNap.length === 0 ? (
        <p className="share-note">{t('khung.chiaSe.dichDanh.chuaMoi')}</p>
      ) : (
        <ul className="chia-se-moi-chip" aria-label={t('khung.chiaSe.dichDanh.daMoi')}>
          {daNap.map((e) => (
            <li key={e} className="chia-se-chip">
              <span>{e}</span>
              <button type="button" className="chia-se-chip-go" aria-label={t('khung.chiaSe.dichDanh.go', { email: e })} onClick={() => go(e)}>×</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
