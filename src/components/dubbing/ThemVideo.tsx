import { t } from '../../i18n/dich'
import type { NhomGiong } from './giongDub'
import ChonGiong from './ChonGiong'
import './dubbing.css'

interface ThemVideoProps {
  nhomGiong: NhomGiong[]
  giongChon: string | null
  onChonGiong: (id: string) => void
  onGui: () => void
  /** Câu lỗi chặn tạo trang mới (vd hết lượt trong ngày); `null` = tạo được. Nút vẫn gửi: shell còn mở
   *  được video đã có trang, việc đó không tốn lượt. */
  loi: string | null
  url: string
  onDoiUrl: (v: string) => void
  /** Link vừa gửi không phải YouTube. */
  linkHong: boolean
  /** Saves the link as a bookmark without dubbing; the button renders only when set. */
  onLuu?: () => void
}

/** Màn "Thêm video": link, giọng và một nút. */
export default function ThemVideo({
  nhomGiong,
  giongChon,
  onChonGiong,
  onGui,
  loi,
  url,
  onDoiUrl,
  linkHong,
  onLuu,
}: ThemVideoProps) {
  return (
    <form
      className="dub-them-video"
      data-testid="dub-them-video"
      onSubmit={(e) => {
        e.preventDefault()
        onGui()
      }}
      noValidate
    >
      <p className="dub-eyebrow">{t('khung.dub.eyebrow')}</p>
      <h1 className="dub-them-video-tieu-de">{t('khung.dub.tieuDeThem')}</h1>
      <input
        data-testid="dub-url"
        className="dub-them-video-url"
        type="url"
        inputMode="url"
        aria-label={t('editor.youtube.linkAria')}
        placeholder={t('editor.youtube.danLink')}
        value={url}
        aria-invalid={linkHong}
        onChange={(e) => onDoiUrl(e.currentTarget.value)}
      />
      {linkHong && (
        <p className="dub-loi" role="alert">
          {t('editor.youtube.linkKhongHopLe')}
        </p>
      )}
      <label className="dub-truong">
        <span>{t('khung.dub.giong')}</span>
        <ChonGiong nhomGiong={nhomGiong} giongChon={giongChon} onChonGiong={onChonGiong} />
      </label>
      {loi !== null && (
        <p className="dub-loi" role="alert">
          {loi}
        </p>
      )}
      <button type="submit" className="dub-gui" data-testid="dub-gui" disabled={giongChon === null}>
        {t('editor.youtube.longTieng')}
      </button>
      {onLuu !== undefined && (
        <button type="button" className="dub-gui-phu" data-testid="dub-luu-link" onClick={onLuu}>
          {t('khung.dub.luu')}
        </button>
      )}
    </form>
  )
}
