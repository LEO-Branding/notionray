import { useState } from 'react'
import type { DubBookmark } from '../../../collab/dubBookmark'
import { t } from '../../../i18n/dich'
import '../dubbing.css'

export interface DanhSachBookmarkProps {
  bookmarks: readonly DubBookmark[]
  daLong(videoId: string): boolean
  /** Has a page whose newest dub task failed ("Thử lại" lives on that page); implies `daLong`. */
  loi?(videoId: string): boolean
  /** Video ids whose dub creation is in flight; their button stays disabled. */
  dangGui: ReadonlySet<string>
  /** No voice or creation blocked: every row's "Lồng tiếng" stays disabled; the caller shows the reason. */
  khoa?: boolean
  onMo(videoId: string): void
  onLongTieng(b: DubBookmark): void
  onXoa(videoId: string): void
}

function HangBookmark({ b, daLong, loi, dangGui, khoa, onMo, onLongTieng, onXoa }: { b: DubBookmark; daLong: boolean; loi: boolean; dangGui: boolean; khoa: boolean } & Pick<DanhSachBookmarkProps, 'onMo' | 'onLongTieng' | 'onXoa'>) {
  // Keep the failed id, not a flag: the instance is reused when the row's video changes.
  const [idLoi, setIdLoi] = useState<string | null>(null)
  return (
    <li className="dub-the dub-bookmark-hang" data-kieu="dong" data-testid="dub-bookmark-hang">
      <button type="button" className="dub-video-mo" data-testid="dub-bookmark-mo" onClick={() => onMo(b.videoId)}>
        {idLoi !== b.videoId ? (
          <img
            className="dub-the-anh"
            src={`https://i.ytimg.com/vi/${b.videoId}/mqdefault.jpg`}
            alt=""
            loading="lazy"
            onError={() => setIdLoi(b.videoId)}
          />
        ) : (
          <span className="dub-the-anh dub-the-o-nen" aria-hidden="true">
            ▶
          </span>
        )}
        <span className="dub-the-chu">
          <span className="dub-video-ten">{b.tieuDe === '' ? t('khung.dub.bm.tenMacDinh', { id: b.videoId }) : b.tieuDe}</span>
          {b.kenh && <span className="dub-the-giong">{b.kenh}</span>}
        </span>
      </button>
      <span
        className="dub-video-chip"
        data-testid="dub-bookmark-chip"
        data-trang-thai={loi ? 'long_loi' : daLong ? 'co_long_tieng' : 'chua_long'}
      >
        {loi ? t('khung.dub.bm.longLoi') : daLong ? t('khung.dub.bm.daLong') : t('khung.dub.bm.chuaLong')}
      </span>
      {!daLong && (
        <button
          type="button"
          className="dub-bookmark-nut"
          data-testid="dub-bookmark-long-tieng"
          disabled={dangGui || khoa}
          onClick={() => onLongTieng(b)}
        >
          {t('editor.youtube.longTieng')}
        </button>
      )}
      <button
        type="button"
        className="dub-bookmark-nut dub-bookmark-xoa"
        data-testid="dub-bookmark-xoa"
        aria-label={t('khung.dub.bm.boLuu')}
        onClick={() => onXoa(b.videoId)}
      >
        ×
      </button>
    </li>
  )
}

export default function DanhSachBookmark({ bookmarks, daLong, loi, dangGui, khoa = false, onMo, onLongTieng, onXoa }: DanhSachBookmarkProps) {
  return (
    <section className="dub-bookmark" data-testid="dub-bookmark">
      <h2 className="dub-xem-muc">{t('khung.dub.bookmark')}</h2>
      {bookmarks.length === 0 ? (
        <p className="dub-bookmark-rong" data-testid="dub-bookmark-rong">
          {t('khung.dub.bm.rong')}
        </p>
      ) : (
        <ul className="dub-danh-sach">
          {bookmarks.map((b) => (
            <HangBookmark
              key={b.videoId}
              b={b}
              daLong={daLong(b.videoId) || (loi?.(b.videoId) ?? false)}
              loi={loi?.(b.videoId) ?? false}
              dangGui={dangGui.has(b.videoId)}
              khoa={khoa}
              onMo={onMo}
              onLongTieng={onLongTieng}
              onXoa={onXoa}
            />
          ))}
        </ul>
      )}
    </section>
  )
}
