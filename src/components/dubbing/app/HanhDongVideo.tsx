import { urlCongKhai } from '../../../lib/gocServer'
import { useEffect, useRef, useState, useSyncExternalStore, type ChangeEvent, type RefObject } from 'react'
import type { DieuKhienPlayer } from '../../../blocknote/blocks/youtube/Player'
import {
  docAmLuongGoc, docCheDo, ghiAmLuongGoc, ghiCheDo, onCheDoDoi,
} from '../../../blocknote/blocks/youtube/tuyChonNoi'
import { duongDanCongKhai } from '../../../public/publicSlug'
import { createPublicLink } from '../../../share/publicLinksApi'
import { t } from '../../../i18n/dich'

export interface HanhDongVideoProps {
  pageId: string
  tieuDe: string
  icon: string | undefined
  /** Slug of the page's existing public link; the button then copies it instead of creating another. */
  slug: string | null
  dieuKhienRef: RefObject<DieuKhienPlayer | null>
  onXoa(id: string): void
  onDaChiaSe(slug: string): void
  /** Bookmark toggle; rendered only when `onDoiLuu` is given. */
  daLuu?: boolean
  onDoiLuu?: () => void
  /** Hands the playing dub to the background bar; absent while that is not possible. */
  onPhatNen?: () => void
  /** Admin-only pin of this video as a public demo; absent for everyone else. */
  ghim?: { daGhim: boolean; dangGui: boolean; onDoi(): void }
}

export default function HanhDongVideo({
  pageId, tieuDe, icon, slug, dieuKhienRef, onXoa, onDaChiaSe, daLuu = false, onDoiLuu, onPhatNen, ghim,
}: HanhDongVideoProps) {
  const cheDo = useSyncExternalStore(onCheDoDoi, docCheDo, docCheDo)
  const [amLuong, setAmLuong] = useState(docAmLuongGoc)
  const [dangChia, setDangChia] = useState(false)
  const [trangThai, setTrangThai] = useState<{ loi: boolean; noiDung: string } | null>(null)
  const [moMenu, setMoMenu] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!moMenu) return
    const dong = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !menuRef.current?.contains(e.target as Node)) setMoMenu(false)
    }
    document.addEventListener('keydown', dong)
    document.addEventListener('pointerdown', dong)
    return () => {
      document.removeEventListener('keydown', dong)
      document.removeEventListener('pointerdown', dong)
    }
  }, [moMenu])

  const doiAmLuong = (e: ChangeEvent<HTMLInputElement>) => {
    const v = Number(e.currentTarget.value)
    setAmLuong(v)
    // Before the player mounts there is no handle; the stored value is still what it reads on mount.
    if (dieuKhienRef.current !== null) dieuKhienRef.current.datAmLuongGoc(v)
    else ghiAmLuongGoc(v)
  }

  async function chiaSe() {
    if (dangChia) return
    setDangChia(true)
    setTrangThai(null)
    let slugDung = slug
    try {
      if (slugDung === null) {
        slugDung = (await createPublicLink(pageId, tieuDe, icon)).slug
        onDaChiaSe(slugDung)
      }
    } catch (e) {
      console.error('[dubbing]', e)
      setTrangThai({ loi: true, noiDung: t('khung.dub.chiaSeLoi') })
      setDangChia(false)
      return
    }
    const url = urlCongKhai(duongDanCongKhai(slugDung))
    try {
      await navigator.clipboard.writeText(url)
      setTrangThai({ loi: false, noiDung: t('khung.dub.daChepLink') })
    } catch (e) {
      // The link exists by now; surface it so it can be copied by hand (no clipboard on http or when denied).
      console.error('[dubbing]', e)
      setTrangThai({ loi: true, noiDung: t('khung.dub.chepLoi', { url }) })
    } finally {
      setDangChia(false)
    }
  }

  return (
    <div className="dub-hanh-dong" data-testid="dub-hanh-dong">
      <div className="dub-hanh-dong-hang">
        <div className="dub-che-do" role="group" aria-label={t('editor.youtube.cheDoXem')}>
          <button type="button" className="dub-chip" aria-pressed={cheDo !== 'nghe'} onClick={() => ghiCheDo('xem')}>
            {t('editor.youtube.xem')}
          </button>
          <button type="button" className="dub-chip" aria-pressed={cheDo === 'nghe'} onClick={() => ghiCheDo('nghe')}>
            {t('editor.youtube.nghe')}
          </button>
        </div>
        <label className="dub-am-goc">
          <span>{t('editor.youtube.tiengGoc')}</span>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            aria-label={t('khung.dub.amLuongGoc')}
            data-testid="dub-am-luong-goc"
            value={amLuong}
            onChange={doiAmLuong}
          />
        </label>
        {onPhatNen !== undefined && (
          <button type="button" className="dub-nut" data-testid="dub-phat-nen" onClick={onPhatNen}>
            {t('editor.youtube.phatNen')}
          </button>
        )}
        {onDoiLuu !== undefined && (
          <button type="button" className="dub-nut" data-testid="dub-luu" aria-pressed={daLuu} onClick={onDoiLuu}>
            {daLuu ? t('khung.dub.daLuu') : t('khung.dub.chuaLuu')}
          </button>
        )}
        <button type="button" className="dub-nut" data-testid="dub-chia-se" disabled={dangChia} onClick={() => void chiaSe()}>
          {t('khung.trang.nutChiaSe')}
        </button>
        <div className="dub-menu" ref={menuRef}>
          <button
            type="button"
            className="dub-nut"
            aria-label={t('khung.dub.themThaoTac')}
            aria-haspopup="menu"
            aria-expanded={moMenu}
            data-testid="dub-menu-nut"
            onClick={() => setMoMenu((m) => !m)}
          >
            ⋯
          </button>
          {moMenu && (
            <div className="dub-menu-danh-sach" role="menu">
              <a role="menuitem" className="dub-menu-muc" href={`/?page=${pageId}`}>
                {t('khung.dub.moTrongNotion')}
              </a>
              {ghim !== undefined && (
                <button
                  type="button"
                  role="menuitem"
                  className="dub-menu-muc"
                  data-testid="dub-ghim-demo"
                  disabled={ghim.dangGui}
                  onClick={ghim.onDoi}
                >
                  {ghim.daGhim ? t('khung.dub.boGhimDemo') : t('khung.dub.ghimDemo')}
                </button>
              )}
              <button
                type="button"
                role="menuitem"
                className="dub-menu-muc"
                data-testid="dub-xoa-video"
                onClick={() => {
                  setMoMenu(false)
                  onXoa(pageId)
                }}
              >
                {t('khung.dub.xoaVideo')}
              </button>
            </div>
          )}
        </div>
      </div>
      {trangThai !== null && (
        <p
          className={trangThai.loi ? 'dub-loi' : 'dub-trang-thai'}
          role={trangThai.loi ? 'alert' : 'status'}
          data-testid="dub-chia-se-trang-thai"
        >
          {trangThai.noiDung}
        </p>
      )}
    </div>
  )
}
