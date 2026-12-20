import { useState } from 'react'
import { t } from '../../i18n/dich'
import { dongGiong, type GiongChon } from './giongDub'
import { nhanTrangThaiVideo } from './trangThaiVideo'
import type { VideoDub } from './useVideoDub'
import './dubbing.css'

interface TheVideoProps {
  video: VideoDub
  giongLocal: readonly GiongChon[]
  /** 'dong' = dòng gọn trong panel; 'the' = thẻ lưới có thêm ngày tạo. */
  kieu: 'dong' | 'the'
  onMo: (pageId: string) => void
  /** The admin pinned this video as a public demo. */
  demo?: boolean
}

function ngay(iso: string): string | null {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return null
  const hai = (n: number) => String(n).padStart(2, '0')
  return `${hai(d.getDate())}/${hai(d.getMonth() + 1)}/${d.getFullYear()}`
}

export default function TheVideo({ video, giongLocal, kieu, onMo, demo = false }: TheVideoProps) {
  const { page, videoId, giong, chip } = video
  // Ảnh 404/offline đổi sang ô nền thay vì để icon ảnh vỡ. Lưu id đã lỗi (không
  // phải cờ) vì instance được tái dùng khi videoId của trang đổi.
  const [idLoi, setIdLoi] = useState<string | null>(null)
  const anhLoi = idLoi === videoId
  const ngayTao = kieu === 'the' ? ngay(page.createdAt) : null
  return (
    <li className="dub-the" data-kieu={kieu} data-testid="dub-video" data-page-id={page.id}>
      <button type="button" className="dub-video-mo" onClick={() => onMo(page.id)}>
        {videoId !== null && !anhLoi ? (
          <img
            className="dub-the-anh"
            src={`https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`}
            alt=""
            loading="lazy"
            onError={() => setIdLoi(videoId)}
          />
        ) : (
          <span className="dub-the-anh dub-the-o-nen" data-testid="dub-video-o-nen" aria-hidden="true">
            {page.icon ?? '📄'}
          </span>
        )}
        <span className="dub-the-chu">
          <span className="dub-video-ten">{page.title === '' ? t('khung.trang.khongTen') : page.title}</span>
          {giong !== null && <span className="dub-the-giong">{dongGiong(giong, giongLocal)}</span>}
          {ngayTao !== null && <span className="dub-the-ngay">{ngayTao}</span>}
        </span>
      </button>
      {demo && (
        <span className="dub-video-chip" data-testid="dub-the-demo">
          {t('khung.dub.demo')}
        </span>
      )}
      {chip !== null && (
        <span className="dub-video-chip" data-testid="dub-video-chip" data-trang-thai={chip}>
          {chip === 'dang_chay' && (
            <span className="dub-eq" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
          )}
          {nhanTrangThaiVideo(chip)}
        </span>
      )}
    </li>
  )
}
