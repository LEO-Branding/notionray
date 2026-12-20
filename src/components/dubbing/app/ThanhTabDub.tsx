import { t } from '../../../i18n/dich'
import type { ManDub } from './manDub'
import '../dubbing.css'

interface ThanhTabDubProps {
  man: ManDub
  onVideo: () => void
  onBookmark?: () => void
  onThem: () => void
}

/** Fixed bottom tab bar of the mobile shell; a video screen belongs to the "Video" tab. */
export default function ThanhTabDub({ man, onVideo, onBookmark, onThem }: ThanhTabDubProps) {
  const themDangMo = man.man === 'them'
  // A saved video's own screen (`yt`) belongs to Bookmark, not to "Video".
  const bookmarkDangMo = man.man === 'bookmark' || man.man === 'yt'
  return (
    <nav className="dub-tab" data-testid="dub-tab" aria-label={t('editor.youtube.longTieng')}>
      <button type="button" className="dub-tab-muc" data-testid="dub-tab-video" aria-current={themDangMo || bookmarkDangMo ? undefined : 'page'} onClick={onVideo}>
        {t('khung.dub.video')}
      </button>
      {onBookmark !== undefined && (
        <button
          type="button"
          className="dub-tab-muc"
          data-testid="dub-tab-bookmark"
          aria-current={bookmarkDangMo ? 'page' : undefined}
          onClick={onBookmark}
        >
          {t('khung.dub.bookmark')}
        </button>
      )}
      <button
        type="button"
        className="dub-tab-muc dub-tab-them"
        data-testid="dub-tab-them"
        aria-label={t('khung.dub.themVideo')}
        aria-current={themDangMo ? 'page' : undefined}
        onClick={onThem}
      >
        ＋
      </button>
    </nav>
  )
}
