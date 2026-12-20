import { urlCongKhai } from '../lib/gocServer'
import { useEffect, useRef, useState, type RefObject } from 'react'
import type { PageMeta } from '../collab/workspace'
import { xoaHetPhanHoi } from '../share/formPhanHoiApi'
import { layDanhSachForm, tinhTrangThaiForm, type FormTomTat } from '../share/formDanhSachApi'
import { docCauHinhTelegram } from '../share/telegramApi'
import { capNhatCauHinhLink, revokePublicLink, laLinkDaBienMat } from '../share/publicLinksApi'
import { duongDanCongKhai } from '../public/publicSlug'
import { dinhDangNgay } from '../utils/dinhDangThoiGian'
import { t, tSo } from '../i18n/dich'
import type { KhoaDich } from '../i18n/kieu'
import EmptyState from './EmptyState'
import { ArtNoResults } from './emptyStateArt'
import CauHinhTelegram from './CauHinhTelegram'

export interface PanelFormNoiDungProps {
  pages: readonly PageMeta[]
  /** Id trang đang ở Thùng rác — để tách "còn khôi phục được" khỏi "đã xoá vĩnh viễn, phản hồi còn sót". */
  idRac: ReadonlySet<string>
  /** Ref của `<aside>` vỏ panel — trả focus khi một dòng unmount giữa chừng (khuôn TrashModal). */
  panelRef: RefObject<HTMLElement | null>
  /** Badge chưa xem theo pageId — chỉ pageId có mặt và > 0 mới hiện chip. */
  chuaXem: ReadonlyMap<string, number>
  onMoTrang: (pageId: string) => void
  onXemPhanHoi: (pageId: string) => void
  onRevoked: (pageId: string) => void
  onLoi: (message: string) => void
  onTin: (message: string) => void
}

// Khoá, không phải chữ: chữ tra lúc render theo ngôn ngữ hiện hành.
const KHOA_TRANG_THAI: Record<FormTomTat['trangThai'], KhoaDich> = {
  mo: 'khung.form.trangThai.mo',
  dong: 'khung.form.trangThai.dong',
  'khong-con-form': 'khung.form.trangThai.khongConForm',
}

/**
 * Thân panel Form (chunk lazy — xem PanelForm.tsx). Vỏ chỉ mount khi đang mở
 * nên đây là một instance MỚI mỗi lần mở, state (kể cả `xacNhanId`, `lanTai`)
 * tự reset khi đóng/mở lại — không cần effect dọn tay như TrashModal (nơi
 * state sống ở component KHÔNG unmount).
 */
export default function PanelFormNoiDung({ pages, idRac, panelRef, chuaXem, onMoTrang, onXemPhanHoi, onRevoked, onLoi, onTin }: PanelFormNoiDungProps) {
  const [ds, setDs] = useState<FormTomTat[] | 'dang-nap' | 'loi'>('dang-nap')
  const [lanTai, setLanTai] = useState(0)
  const [xacNhanId, setXacNhanId] = useState<string | null>(null)
  const [xacNhanXoaId, setXacNhanXoaId] = useState<string | null>(null)
  const [dangBan, setDangBan] = useState<string | null>(null)
  const onLoiRef = useRef(onLoi)
  onLoiRef.current = onLoi
  // Bot Telegram tắt ở server → công tắc theo form không làm gì (job không
  // chạy), ẩn đi thay vì để bấm được. `null` = chưa biết / nạp lỗi:
  // giữ công tắc như cũ — thà thừa một công tắc còn hơn giấu mất khi chỉ vì
  // GET cấu hình rớt mạng. Cùng promise cache với `CauHinhTelegram` nên không
  // tốn thêm request.
  const [botSanSang, setBotSanSang] = useState<boolean | null>(null)
  useEffect(() => {
    let huy = false
    docCauHinhTelegram().then((c) => { if (!huy) setBotSanSang(c.botSanSang) }, () => {})
    return () => { huy = true }
  }, [])

  useEffect(() => {
    let huy = false
    setDs('dang-nap')
    layDanhSachForm()
      .then((forms) => { if (!huy) setDs(forms) })
      .catch((error: unknown) => {
        if (huy) return
        setDs('loi')
        onLoiRef.current(error instanceof Error ? error.message : t('khung.form.khongTaiDanhSach'))
      })
    return () => { huy = true }
  }, [lanTai])

  const tieuDe = (f: FormTomTat) => {
    const p = pages.find((x) => x.id === f.pageId)
    // Trang không còn trong `pages` (danh sách trang SỐNG) = đã bị xoá mềm
    // vào Thùng rác, hoặc đã xoá vĩnh viễn mà phản hồi còn sót trên server
    // (lượt dọn lúc xoá trượt, hoặc xoá trước khi có đường dọn) — khác hẳn
    // "trang còn sống nhưng tiêu đề rỗng". Tiêu đề riêng ở đây để không lẫn
    // với fallback "Trang không tên" bên dưới, vốn chỉ đúng khi trang vẫn còn
    // (xem nhánh `p === undefined` ngay dưới).
    if (p === undefined) return { icon: f.icon ?? undefined, title: idRac.has(f.pageId) ? t('khung.form.trangTrongRac') : t('khung.form.trangXoaVinhVien') }
    const tenTrang = p.title.trim()
    return { icon: p.icon ?? f.icon ?? undefined, title: tenTrang === '' ? t('khung.trang.khongTen') : tenTrang }
  }
  const capNhat = (pageId: string, patch: Partial<FormTomTat>) =>
    setDs((d) => (Array.isArray(d) ? d.map((f) => (f.pageId === pageId ? { ...f, ...patch } : f)) : d))
  /**
   * Áp dụng khi link đã biến mất phía server (404) — dùng chung cho Thu hồi
   * VÀ cho 404 lúc Đóng/Mở nhận: còn phản hồi
   * thì giữ dòng ở dạng "Không còn là form" cho chủ vào xem, hết phản hồi thì
   * dòng không còn gì để giữ nên gỡ hẳn — hai đường tới cùng 404 phải ra
   * cùng một kết quả, không thì Đóng/Mở nhận để lại dòng chết khi 0 phản hồi.
   */
  const sauKhiLinkBienMat = (d: readonly FormTomTat[], pageId: string): FormTomTat[] =>
    d.flatMap((x) => (x.pageId !== pageId ? [x] : x.soPhanHoi > 0 ? [{ ...x, slug: null, trangThai: 'khong-con-form' as const }] : []))

  const doiDongNhan = async (f: FormTomTat) => {
    if (f.slug === null || dangBan !== null) return
    const moi = !f.dongNhan
    setDangBan(f.pageId)
    capNhat(f.pageId, { dongNhan: moi, trangThai: tinhTrangThaiForm(moi) })
    try {
      await capNhatCauHinhLink(f.slug, { dongNhan: moi })
    } catch (error) {
      if (laLinkDaBienMat(error)) {
        setDs((d) => (Array.isArray(d) ? sauKhiLinkBienMat(d, f.pageId) : d))
        onRevoked(f.pageId)
      } else {
        capNhat(f.pageId, { dongNhan: f.dongNhan, trangThai: f.trangThai })
        onLoi(error instanceof Error ? error.message : t('khung.form.loi.capNhatForm'))
      }
    } finally {
      setDangBan(null)
    }
  }
  const doiThongBao = async (f: FormTomTat) => {
    if (f.slug === null || dangBan !== null) return
    const moi = !f.thongBao
    setDangBan(f.pageId)
    capNhat(f.pageId, { thongBao: moi })
    try {
      await capNhatCauHinhLink(f.slug, { thongBao: moi })
    } catch (error) {
      if (laLinkDaBienMat(error)) {
        setDs((d) => (Array.isArray(d) ? sauKhiLinkBienMat(d, f.pageId) : d))
        onRevoked(f.pageId)
      } else {
        capNhat(f.pageId, { thongBao: f.thongBao })
        onLoi(error instanceof Error ? error.message : t('khung.form.loi.capNhatThongBao'))
      }
    } finally {
      setDangBan(null)
    }
  }
  const thuHoi = async (f: FormTomTat) => {
    if (f.slug === null || dangBan !== null) return
    setDangBan(f.pageId)
    setXacNhanId(null)
    panelRef.current?.focus()
    try {
      try {
        await revokePublicLink(f.slug)
      } catch (error) {
        // 404 = đã thu hồi nơi khác — đích đã đạt (cùng luật SharePopover.batTat).
        if (!laLinkDaBienMat(error)) throw error
      }
      setDs((d) => (Array.isArray(d) ? sauKhiLinkBienMat(d, f.pageId) : d))
      onRevoked(f.pageId)
    } catch (error) {
      onLoi(error instanceof Error ? error.message : t('khung.form.loi.thuHoi'))
    } finally {
      setDangBan(null)
    }
  }
  /**
   * Dòng của trang đã xoá vĩnh viễn không có cửa nào khác: không mở được,
   * không khôi phục được, server giữ phản hồi tới orphan GC. Đây là nút dọn
   * tay duy nhất — cùng khuôn hai bước với Thu hồi.
   */
  const xoaPhanHoi = async (f: FormTomTat) => {
    if (dangBan !== null) return
    setDangBan(f.pageId)
    setXacNhanXoaId(null)
    panelRef.current?.focus()
    try {
      await xoaHetPhanHoi([f.pageId])
      setDs((d) => (Array.isArray(d) ? d.filter((x) => x.pageId !== f.pageId) : d))
    } catch (error) {
      onLoi(error instanceof Error ? error.message : t('khung.form.loi.xoaPhanHoi'))
    } finally {
      setDangBan(null)
    }
  }
  const chepLink = async (slug: string) => {
    try {
      await navigator.clipboard.writeText(urlCongKhai(duongDanCongKhai(slug)))
    } catch {
      onLoi(t('khung.form.loi.khongSaoChep'))
    }
  }

  return (
    <>
      <div className="phan-hoi-dau-nut">
        <button type="button" className="phan-hoi-nut-nho" onClick={() => setLanTai((n) => n + 1)}>{t('khung.form.taiLai')}</button>
      </div>
      <CauHinhTelegram onLoi={onLoi} onTin={onTin} />
      <p className="trash-hint">
        {botSanSang !== false ? t('khung.form.huongDanCoTelegram') : t('khung.form.huongDan')}
      </p>
      {ds === 'dang-nap' ? (
        <p className="phan-hoi-trong">{t('khung.form.dangTai')}</p>
      ) : ds === 'loi' ? (
        <p className="phan-hoi-trong" role="alert">{t('khung.form.khongTaiDanhSach')}</p>
      ) : ds.length === 0 ? (
        <EmptyState art={<ArtNoResults />} title={t('khung.form.chuaCoTieuDe')} description={t('khung.form.chuaCoMoTa')} size="sm" />
      ) : (
        <ul className="trash-list form-modal-list">
          {ds.map((f) => {
            const { icon, title } = tieuDe(f)
            const song = pages.some((x) => x.id === f.pageId)
            const daXoaVinhVien = !song && !idRac.has(f.pageId)
            const conLink = f.slug !== null && f.trangThai !== 'khong-con-form'
            return (
              <li key={f.pageId} className="trash-item form-modal-dong" data-testid={`form-modal-dong/${f.pageId}`}>
                <span className="trash-item-title">
                  {icon !== undefined && <span className="page-icon">{icon}</span>}
                  {title}
                  {/* `khong-con-form` CỐ Ý không có class `is-*`: rơi về xám
                      mặc định của `.form-modal-chip` — trạng thái "không còn
                      là form" là trung tính (chỉ còn phản hồi để xem), không
                      phải một tín hiệu mở/đóng cần màu riêng. */}
                  <span
                    className={
                      f.trangThai === 'mo' ? 'form-modal-chip is-mo'
                      : f.trangThai === 'dong' ? 'form-modal-chip is-dong'
                      : 'form-modal-chip'
                    }
                    data-testid={`form-modal-chip/${f.pageId}`}
                  >
                    {t(KHOA_TRANG_THAI[f.trangThai])}
                  </span>
                  {f.phamVi === 'dich_danh' && (
                    <span className="form-modal-chip is-rieng" data-testid={`form-modal-rieng/${f.pageId}`}>{t('khung.form.rieng')}</span>
                  )}
                  {(chuaXem.get(f.pageId) ?? 0) > 0 && (
                    <span className="form-modal-chip is-chua-xem" data-testid={`form-modal-chua-xem/${f.pageId}`}>
                      {t('khung.form.chuaXem', { n: chuaXem.get(f.pageId) ?? 0 })}
                    </span>
                  )}
                  {/* Meta đứng hàng riêng (dòng xếp dọc) nên không mở đầu bằng "·". */}
                  <span className="trash-item-meta">
                    {f.taoLuc !== null ? tSo('khung.form.meta.coNgay', f.soPhanHoi, { ngay: dinhDangNgay(f.taoLuc) }) : tSo('khung.form.meta.khongNgay', f.soPhanHoi)}
                  </span>
                </span>
                <div className="form-dong-hanh-dong">
                  <button
                    type="button"
                    data-testid={`form-modal-mo/${f.pageId}`}
                    aria-label={t('khung.form.moTrangAria', { ten: title })}
                    disabled={!song}
                    title={song ? undefined : t('khung.form.khoiPhucDeMo')}
                    onClick={() => onMoTrang(f.pageId)}
                  >
                    {t('khung.form.moTrang')}
                  </button>
                  <button
                    type="button"
                    data-testid={`form-modal-xem/${f.pageId}`}
                    aria-label={t('khung.form.xemPhanHoiAria', { ten: title })}
                    disabled={!song}
                    title={song ? undefined : t('khung.form.khoiPhucDeMo')}
                    onClick={() => onXemPhanHoi(f.pageId)}
                  >
                    {t('khung.form.xemPhanHoi')}
                  </button>
                  {conLink && (
                    <>
                      {botSanSang !== false && (
                        <label className="form-modal-thong-bao">
                          <input
                            type="checkbox"
                            data-testid={`form-modal-thong-bao/${f.pageId}`}
                            checked={f.thongBao}
                            disabled={dangBan !== null}
                            onChange={() => void doiThongBao(f)}
                          />
                          {t('khung.form.nhanTelegram')}
                        </label>
                      )}
                      {/* `dangBan` là khoá TOÀN CỤC (một thao tác tại một thời điểm,
                          guard đầu `doiDongNhan`/`thuHoi`) nên `disabled` cũng phải
                          toàn cục — khoá riêng hàng đang chạy thì bấm ở hàng khác bị
                          guard nuốt trắng, không toast, trông như nút hỏng. */}
                      <button type="button" disabled={dangBan !== null} aria-label={t(f.dongNhan ? 'khung.form.moNhanAria' : 'khung.form.dongNhanAria', { ten: title })} onClick={() => void doiDongNhan(f)}>
                        {t(f.dongNhan ? 'khung.form.moNhan' : 'khung.form.dongNhan')}
                      </button>
                      {/* Trang trong Thùng rác: `quyetDinhDocTrang` (server) đã 404 link
                          vì trang mang `deletedAt` — link còn trong DB nhưng đã chết,
                          không đưa cho chủ sao chép. */}
                      {song && (
                        <button type="button" data-testid={`form-modal-chep/${f.pageId}`} aria-label={t('khung.form.saoChepLinkAria', { ten: title })} onClick={() => void chepLink(f.slug as string)}>{t('khung.form.saoChepLink')}</button>
                      )}
                      {xacNhanId === f.pageId ? (
                        <button type="button" className="trash-danger" disabled={dangBan !== null} aria-label={t('khung.form.chacThuHoiAria', { ten: title })} onClick={() => void thuHoi(f)}>{t('khung.form.chacThuHoi')}</button>
                      ) : (
                        <button type="button" data-testid={`form-modal-thu-hoi/${f.pageId}`} disabled={dangBan !== null} aria-label={t('khung.form.thuHoiAria', { ten: title })} onClick={() => setXacNhanId(f.pageId)}>{t('khung.form.thuHoi')}</button>
                      )}
                    </>
                  )}
                  {daXoaVinhVien && (
                    xacNhanXoaId === f.pageId ? (
                      <button type="button" className="trash-danger" disabled={dangBan !== null} aria-label={t('khung.form.chacXoaPhanHoiAria', { ten: title })} onClick={() => void xoaPhanHoi(f)}>{t('khung.form.chacXoaPhanHoi')}</button>
                    ) : (
                      <button type="button" data-testid={`form-modal-xoa-phan-hoi/${f.pageId}`} disabled={dangBan !== null} aria-label={t('khung.form.xoaPhanHoiAria', { ten: title })} onClick={() => setXacNhanXoaId(f.pageId)}>{t('khung.form.xoaPhanHoi')}</button>
                    )
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </>
  )
}
