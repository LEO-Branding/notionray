import { lazy, Suspense, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { DieuKhienPlayer, PlayerProps } from '../../../blocknote/blocks/youtube/Player'
// A value import on purpose: without it the guest shell reaches `youtubeBus` (via DongPhuDe) but not
// `timDuLieu`, and Rollup splits the two into separate chunks, lengthening the `/p/` entry's dep list.
import { KHONG_DOAN } from '../../../blocknote/blocks/youtube/timDuLieu'
import { useBanPhat } from '../../../blocknote/blocks/youtube/useBanPhat'
import { docDubtrack, type Dubtrack } from '../../../blocknote/blocks/youtube/youtubeModel'
import { docCheDo, onCheDoDoi } from '../../../blocknote/blocks/youtube/tuyChonNoi'
import '../../../blocknote/blocks/youtube/youtube.css'
import LazyChunkBoundary from '../../LazyChunkBoundary'
import { BlockSkeleton } from '../../Skeleton'
import { cacBanLongTieng } from '../giongDub'
import ChipGiong from './ChipGiong'
import { layChiTietDemo, type ChiTietDemo } from './demoApi'
import { t } from '../../../i18n/dich'
import DongPhuDe from './DongPhuDe'

// Dynamic on purpose: the IFrame API and Web Audio are only needed once a video is on screen.
const Player = lazy(() => import('../../../blocknote/blocks/youtube/Player'))

type KetQua = { ok: true; du: ChiTietDemo } | { ok: false; ma: 'khong_con' | 'loi' }

const khoaGiong = (id: string) => `dub-giong-demo:${id}`

function docGiongDaChon(id: string): string | null {
  try {
    return window.localStorage.getItem(khoaGiong(id))
  } catch {
    return null
  }
}

function nhoGiong(id: string, giong: string): void {
  try {
    window.localStorage.setItem(khoaGiong(id), giong)
  } catch {
    // Private mode or full storage: the pick only lasts for this visit.
  }
}

function LoiDemo({ ma, onVeDanhSach }: { ma: 'khong_con' | 'loi'; onVeDanhSach(): void }) {
  return (
    <section className="dub-xem dub-xem-chi-loi" data-testid="dub-xem-demo">
      <p className="dub-loi" role="alert" data-testid="dub-demo-loi">
        {ma === 'khong_con' ? t('khung.dub.demoKhongCon') : t('khung.dub.khongMoDuoc')}
      </p>
      <div className="dub-xem-loi-hanh-dong">
        <button type="button" className="dub-nut" data-testid="dub-ve-danh-sach" onClick={onVeDanhSach}>
          {t('khung.dub.veDanhSach')}
        </button>
      </div>
    </section>
  )
}

function XemDemo({ id, du }: { id: string; du: ChiTietDemo }) {
  const dieuKhienRef = useRef<DieuKhienPlayer | null>(null)
  const [loiAm, setLoiAm] = useState<string | null>(null)
  const [coLongTieng, setCoLongTieng] = useState(false)
  const [giongDau] = useState(() => docGiongDaChon(id))

  const dubtracks = useMemo(
    () => du.dubtracks.flatMap((s) => docDubtrack(s) ?? []),
    [du.dubtracks],
  )
  const macDinh: Dubtrack | null = dubtracks[dubtracks.length - 1] ?? null
  const ban = useBanPhat(dubtracks, macDinh, du.doan ?? KHONG_DOAN, giongDau)
  const cacBan = useMemo(() => cacBanLongTieng(dubtracks, du.giongLocal), [dubtracks, du.giongLocal])
  // Same rule as the Player's own Listen mode: there its panel carries the subtitle.
  const nghe = useSyncExternalStore(onCheDoDoi, docCheDo, docCheDo) === 'nghe' && ban.dubtrackPhat !== null
  const onTrangThai = useMemo<NonNullable<PlayerProps['onTrangThai']>>(
    () => (t) => setCoLongTieng(t.coLongTieng),
    [],
  )

  const chonGiong = (giong: string) => {
    // Inside the tap: the in-gesture handle starts the dub, the hook hands the new dubtrack down in this render.
    dieuKhienRef.current?.chonBan(giong)
    ban.chonBan(giong)
    nhoGiong(id, giong)
  }

  return (
    <section className="dub-xem" data-testid="dub-xem-demo">
      <div className="dub-xem-video" data-testid="dub-xem-video" data-nghe={nghe ? 'true' : undefined}>
        <div className="youtube-block">
          <LazyChunkBoundary label={t('editor.youtube.nhanTrinhPhat')} testid="dub-player-load-failed">
            <Suspense fallback={<BlockSkeleton testid="dub-player-loading" />}>
              <Player
                videoId={du.videoId}
                dubtrack={ban.dubtrackPhat}
                onLoiAm={setLoiAm}
                doan={du.doan ?? undefined}
                dieuKhienRef={dieuKhienRef}
                cacBan={cacBan}
                onTrangThai={onTrangThai}
                anDieuKhien
              />
            </Suspense>
          </LazyChunkBoundary>
        </div>
      </div>
      {loiAm !== null && (
        <p className="dub-loi" role="alert" data-testid="dub-am-loi">
          {loiAm}
        </p>
      )}
      {du.doan !== null && !nghe && <DongPhuDe doan={du.doan} />}
      <h1 className="dub-xem-tieu-de" data-testid="dub-xem-tieu-de">
        {du.tieuDe === '' ? 'Video demo' : du.tieuDe}
      </h1>
      <ChipGiong
        chiDoc
        cacBan={cacBan}
        giongPhat={ban.dubtrackPhat?.giong ?? null}
        coLongTieng={coLongTieng}
        banDangSinh={null}
        onChon={chonGiong}
        onGoc={() => dieuKhienRef.current?.chonBan(null)}
      />
    </section>
  )
}

/** Read-only watch screen of a pinned demo: subtitles and voices, nothing editable, no workspace. */
export default function ManXemDemo({ id, onVeDanhSach }: { id: string; onVeDanhSach(): void }) {
  const [ket, setKet] = useState<{ id: string; kq: KetQua } | null>(null)

  useEffect(() => {
    let huy = false
    void layChiTietDemo(id).then((kq) => {
      if (!huy) setKet({ id, kq })
    })
    return () => {
      huy = true
    }
  }, [id])

  // `ket.id` guards a stale result when the id changes before the new fetch lands.
  if (ket === null || ket.id !== id) return <div className="dub-xem-dang-tai" data-testid="dub-xem-dang-tai" aria-busy="true" />
  if (!ket.kq.ok) return <LoiDemo ma={ket.kq.ma} onVeDanhSach={onVeDanhSach} />
  return <XemDemo key={id} id={id} du={ket.kq.du} />
}
