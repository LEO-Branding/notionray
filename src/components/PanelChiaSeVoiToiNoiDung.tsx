import { urlCongKhai } from '../lib/gocServer'
import { useEffect, useState } from 'react'
import { layChiaSeVoiToi, type ChiaSeVoiToi } from '../share/chiaSeApi'
import { t } from '../i18n/dich'
import { layDangNhap } from '../plugins/dangKy'
import { PublicLinkError } from '../share/publicLinksApi'
import { duongDanCongKhai } from '../public/publicSlug'
import EmptyState from './EmptyState'
import { ArtNoResults } from './emptyStateArt'

/**
 * Thân panel "Được chia sẻ với tôi" — chunk lazy. Nạp KHI MỞ (vỏ mount
 * instance mới mỗi lần mở), không poll, không badge. "Mở" là <a> thật sang
 * `/p/<slug>` (tab mới); "Sao chép" là deep link `/?saoChep=` cho SaoChepTrang.
 */
export default function PanelChiaSeVoiToiNoiDung() {
  // `loi` mang câu chữ khi lỗi là "mọi thao tác sau cũng hỏng" (401 key thu
  // hồi / chưa có key): hiện câu hướng dẫn của `goiChiaSe`,
  // không có Tải lại vì bấm lại vẫn thế. Lỗi nhất thời (mạng, 5xx) → null → câu chung + Tải lại.
  const [ds, setDs] = useState<{ items: ChiaSeVoiToi[]; khongCoEmail: boolean } | 'dang-nap' | { loi: string | null }>('dang-nap')
  const [lanTai, setLanTai] = useState(0)
  useEffect(() => {
    let huy = false
    setDs('dang-nap')
    layChiaSeVoiToi()
      .then((d) => { if (!huy) setDs(d) })
      .catch((error: unknown) => {
        if (huy) return
        setDs({ loi: error instanceof PublicLinkError && (error.status === 401 || error.status === null) ? error.message : null })
      })
    return () => { huy = true }
  }, [lanTai])

  if (ds === 'dang-nap') return <p className="phan-hoi-trong">{t('khung.trang.chiaSeVoiToi.dangTai')}</p>
  if ('loi' in ds) {
    return (
      <div className="phan-hoi-trong">
        <p role="alert">{ds.loi ?? t('khung.trang.chiaSeVoiToi.khongTai')}</p>
        {ds.loi === null && <button type="button" className="phan-hoi-nut-nho" onClick={() => setLanTai((n) => n + 1)}>{t('khung.trang.chiaSeVoiToi.taiLai')}</button>}
      </div>
    )
  }
  if (ds.khongCoEmail) {
    const ten = layDangNhap()?.ten
    const moTa = ten !== undefined ? t('khung.trang.chiaSeVoiToi.khongEmailMoTa', { ten }) : t('khung.trang.chiaSeVoiToi.khongEmailMoTaKhongTen')
    return <EmptyState art={<ArtNoResults />} title={t('khung.trang.chiaSeVoiToi.khongEmail')} description={moTa} size="sm" />
  }
  if (ds.items.length === 0) {
    return <EmptyState art={<ArtNoResults />} title={t('khung.trang.chiaSeVoiToi.chuaAi')} description={t('khung.trang.chiaSeVoiToi.chuaAiMoTa')} size="sm" />
  }
  return (
    <ul className="trash-list form-modal-list">
      {ds.items.map((d) => {
        const ten = d.title === '' ? t('khung.trang.khongTen') : d.title
        return (
          <li key={d.slug} className="trash-item form-modal-dong" data-testid={`chia-se-dong/${d.slug}`}>
            <span className="trash-item-title">
              {d.icon !== null && <span className="page-icon">{d.icon}</span>}
              {ten}
              <span className={d.cheDo === 'form' ? 'form-modal-chip is-mo' : 'form-modal-chip'} data-testid={`chia-se-chip/${d.slug}`}>
                {d.cheDo === 'form' ? t('khung.trang.chiaSeVoiToi.chip.form') : t('khung.trang.chiaSeVoiToi.chip.trang')}
              </span>
              <span className="trash-item-meta">{t('khung.trang.chiaSeVoiToi.cua', { ten: d.chuEmail ?? '—' })}</span>
            </span>
            {/* aria-label bắt đầu đúng chữ nhìn thấy ("Mở"/"Sao chép") rồi mới tới
                tên trang — WCAG 2.5.3 label-in-name, cùng nếp PanelFormNoiDung.tsx. */}
            <div className="form-dong-hanh-dong">
              <a data-testid={`chia-se-mo/${d.slug}`} className="share-open" href={urlCongKhai(duongDanCongKhai(d.slug))} target="_blank" rel="noopener noreferrer" aria-label={t('khung.trang.chiaSeVoiToi.moAria', { ten })}>{t('khung.trang.chiaSeVoiToi.mo')}</a>
              {/* Không kèm `&trang=`: `pageId` ở đây LUÔN là trang gốc của link (suy từ
                  parseDocumentName), nên bỏ `trang` (route 2
                  segment 404 với form). */}
              <a data-testid={`chia-se-sao-chep/${d.slug}`} className="share-open" href={`/?saoChep=${encodeURIComponent(d.slug)}`} aria-label={t('khung.trang.chiaSeVoiToi.saoChepAria', { ten })}>{t('khung.trang.chiaSeVoiToi.saoChep')}</a>
            </div>
          </li>
        )
      })}
    </ul>
  )
}
