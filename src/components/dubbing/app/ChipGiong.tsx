import { useState } from 'react'
import { t } from '../../../i18n/dich'
import type { BanLongTieng } from '../../../blocknote/blocks/youtube/Player'
import ChonGiong from '../ChonGiong'
import type { NhomGiong } from '../giongDub'

interface ChipGiongBase {
  cacBan: readonly BanLongTieng[]
  /** Voice of the dub the player holds; its chip is pressed only while that dub is audible. */
  giongPhat: string | null
  coLongTieng: boolean
  /** Voice of a task still generating; its chip stays tappable and says so. */
  banDangSinh: BanLongTieng | null
  onChon(giong: string): void
  onGoc(): void
}

// Read-only (demo viewer): nobody can dub another voice there, so the add-voice props are absent.
type ChipGiongProps =
  | (ChipGiongBase & {
      chiDoc?: false
      nhomGiong: NhomGiong[]
      /** Dubbing another voice needs the subtitles and no task in flight. */
      khoaThem: boolean
      loiThem: string | null
      onThem(giong: string): void
    })
  | (ChipGiongBase & { chiDoc: true })

export default function ChipGiong(props: ChipGiongProps) {
  const { cacBan, giongPhat, coLongTieng, banDangSinh, onChon, onGoc } = props
  const them = props.chiDoc ? null : props
  const nhomGiong = them?.nhomGiong ?? []
  const [moThem, setMoThem] = useState(false)
  const [giongThem, setGiongThem] = useState<string | null>(null)
  const giongDung = giongThem ?? nhomGiong[0]?.giong[0]?.id ?? null
  // One chip per voice: a finished dub of the generating voice carries the label instead of a second chip.
  const cacChip =
    banDangSinh !== null && !cacBan.some((b) => b.dubtrack.giong === banDangSinh.dubtrack.giong)
      ? [...cacBan, banDangSinh]
      : cacBan

  return (
    <>
      <div className="dub-chip-giong" data-testid="dub-chip-giong" role="group" aria-label={t('editor.youtube.giongAria')}>
        <button type="button" className="dub-chip" data-testid="dub-chip-goc" aria-pressed={!coLongTieng} onClick={onGoc}>
          {t('editor.youtube.tiengGoc')}
        </button>
        {cacChip.map((b) => (
          <button
            key={b.dubtrack.giong}
            type="button"
            className="dub-chip"
            data-testid="dub-chip"
            data-giong={b.dubtrack.giong}
            aria-pressed={coLongTieng && giongPhat === b.dubtrack.giong}
            onClick={() => onChon(b.dubtrack.giong)}
          >
            {b.dubtrack.giong === banDangSinh?.dubtrack.giong ? t('khung.dub.dangSinh', { ten: b.ten }) : b.ten}
          </button>
        ))}
        {them !== null && (
          <button
            type="button"
            className="dub-chip"
            data-testid="dub-chip-them"
            aria-expanded={moThem}
            onClick={() => setMoThem((m) => !m)}
          >
            {t('khung.dub.themGiong')}
          </button>
        )}
      </div>
      {them !== null && moThem && (
        <div className="dub-them-giong" data-testid="dub-them-giong">
          <ChonGiong
            nhomGiong={nhomGiong}
            giongChon={giongDung}
            onChonGiong={setGiongThem}
            className="dub-giong-chon"
            testid="dub-giong-them"
            ariaLabel={t('khung.dub.giongMoi')}
          />
          <button
            type="button"
            className="dub-nut"
            disabled={them.khoaThem || giongDung === null}
            onClick={() => giongDung !== null && them.onThem(giongDung)}
          >
            {t('editor.youtube.longTieng')}
          </button>
          {them.loiThem !== null && (
            <p className="dub-loi" role="alert" data-testid="dub-giong-loi">
              {them.loiThem}
            </p>
          )}
        </div>
      )}
    </>
  )
}
