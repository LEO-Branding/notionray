import { t } from '../../i18n/dich'
import type { PageMeta } from '../../collab/workspace'
import type { GiongChon } from './giongDub'
import TheVideo from './TheVideo'
import { useVideoDub } from './useVideoDub'
import './dubbing.css'

interface VideoCuaToiProps {
  pages: readonly PageMeta[]
  /** Trang tạo bằng "Thêm video" trong phiên này mà danh sách chưa hiện lần nào. */
  dangChay: ReadonlySet<string>
  giongLocal: readonly GiongChon[]
  onMo: (pageId: string) => void
  /** Page ids the admin pinned as public demos. */
  demoIds?: ReadonlySet<string>
}

/** "Video của tôi": lưới thẻ, dữ liệu và chip dùng chung với "Video khác" của màn video qua `useVideoDub`. */
export default function VideoCuaToi({ pages, dangChay, giongLocal, onMo, demoIds }: VideoCuaToiProps) {
  const { videos, taiHong } = useVideoDub(pages, dangChay, { chayDenKhiCoAudio: true })
  return (
    <section className="dub-video-cua-toi" data-testid="dub-video-cua-toi">
      <h1 className="dub-them-video-tieu-de">{t('khung.dub.videoCuaToi')}</h1>
      {taiHong && <p className="dub-ghi-chu">{t('khung.dub.taiHong')}</p>}
      {videos.length === 0 ? (
        <p className="dub-ghi-chu">{t('khung.dub.chuaCoVideo')}</p>
      ) : (
        <ul className="dub-luoi">
          {videos.map((v) => (
            <TheVideo key={v.page.id} video={v} giongLocal={giongLocal} kieu="the" onMo={onMo} demo={demoIds?.has(v.page.id)} />
          ))}
        </ul>
      )}
    </section>
  )
}
