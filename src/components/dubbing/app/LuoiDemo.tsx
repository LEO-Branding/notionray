import { useState } from 'react'
import { t } from '../../../i18n/dich'
import { tenGiong, type GiongChon } from '../giongDub'
import type { TheDemo } from './demoApi'
import '../dubbing.css'

// Same card chrome as `TheVideo` (the signed-in grid), but not that component: its props are typed
// from `collab/workspace`, which the guest bundle must not reach.
function TheDemoUi({ the, giongLocal, onMo }: { the: TheDemo; giongLocal: readonly GiongChon[]; onMo(id: string): void }) {
  const [anhLoi, setAnhLoi] = useState(false)
  const giong = the.cacGiong.map((g) => tenGiong(g, giongLocal)).join(', ')
  return (
    <li className="dub-the" data-kieu="the" data-testid="dub-demo-the" data-demo-id={the.id}>
      <button type="button" className="dub-video-mo" onClick={() => onMo(the.id)}>
        {anhLoi ? (
          <span className="dub-the-anh dub-the-o-nen" aria-hidden="true">
            📄
          </span>
        ) : (
          <img
            className="dub-the-anh"
            src={`https://i.ytimg.com/vi/${the.videoId}/mqdefault.jpg`}
            alt=""
            loading="lazy"
            onError={() => setAnhLoi(true)}
          />
        )}
        <span className="dub-the-chu">
          <span className="dub-video-ten">{the.tieuDe === '' ? t('khung.dub.tenVideoDemo') : the.tieuDe}</span>
          {giong !== '' && <span className="dub-the-giong">{t('khung.dub.giongLa', { giong })}</span>}
        </span>
      </button>
    </li>
  )
}

/** Guest home section: the videos an admin pinned as demos. */
export default function LuoiDemo({
  items,
  giongLocal,
  onMo,
}: {
  items: readonly TheDemo[]
  giongLocal: readonly GiongChon[]
  onMo(id: string): void
}) {
  return (
    <section className="dub-demo-luoi" data-testid="dub-demo-luoi">
      <h2 className="dub-them-video-tieu-de">{t('khung.dub.videoDemo')}</h2>
      <ul className="dub-luoi">
        {items.map((the) => (
          <TheDemoUi key={the.id} the={the} giongLocal={giongLocal} onMo={onMo} />
        ))}
      </ul>
    </section>
  )
}
