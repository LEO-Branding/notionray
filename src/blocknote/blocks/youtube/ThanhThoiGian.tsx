import { memo } from 'react'
import type { MouseEvent } from 'react'
import type { CauDuyet } from './canhBaoLongTieng'
import { dinhDangMs, manhTheoLoai } from './duyetChung'
import { t } from '../../../i18n/dich'

export interface ThanhThoiGianProps {
  cau: readonly CauDuyet[]
  canSua: ReadonlySet<number>
  tongMs: number
  hienTaiMs: number
  onTua(ms: number): void
}

/** Clamped so a mark past the end (stale data) stays inside the bar. */
function phanTram(ms: number, tongMs: number): string {
  if (!(tongMs > 0)) return '0%'
  return `${Math.min(100, Math.max(0, (ms / tongMs) * 100))}%`
}

function tieuDe(c: CauDuyet): string {
  const phan: string[] = []
  if (c.loai.includes('tang_toc') && c.heSo !== null) phan.push(`×${c.heSo.toFixed(2)}`)
  if (c.loai.includes('day_lui') && c.lui !== null) phan.push(`+${(c.lui / 1000).toFixed(1)} s`)
  return phan.join(' · ')
}

const CHU_GIAI = [
  ['tang-toc', 'editor.youtube.duyet.tangToc'],
  ['day-lui', 'editor.youtube.duyet.dayLui'],
  ['long-tieng', 'editor.youtube.duyet.daLongTieng'],
  ['khong-lt', 'editor.youtube.duyet.chuaLongTieng'],
  ['can-sua', 'editor.youtube.duyet.canSua'],
] as const

export const ThanhThoiGian = memo(function ThanhThoiGian({ cau, canSua, tongMs, hienTaiMs, onTua }: ThanhThoiGianProps) {
  const tua = (e: MouseEvent<HTMLDivElement>) => {
    if (!(tongMs > 0)) return
    const r = e.currentTarget.getBoundingClientRect()
    if (!(r.width > 0)) return
    const ti = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width))
    onTua(ti * tongMs)
  }
  return (
    <>
    <div className="duyet-thanh" data-testid="duyet-thanh" onClick={tua}>
      <span className="duyet-da-phat" data-testid="duyet-da-phat" style={{ width: phanTram(hienTaiMs, tongMs) }} />
      {cau.map((c, k) => (
        <span
          key={`c${k}`}
          className="duyet-vach-cau"
          data-testid="vach-cau"
          title={`${dinhDangMs(c.viTriMs)} · ${c.segment === null ? t('editor.youtube.duyet.vachChua') : t('editor.youtube.duyet.vachDa')}`}
          data-loai={c.segment === null ? 'khong_long_tieng' : 'long_tieng'}
          style={{ left: phanTram(c.viTriMs, tongMs) }}
        />
      ))}
      {cau.flatMap((c, k) =>
        c.loai
          .filter((l) => l !== 'khong_long_tieng')
          .map((l) => (
            <span
              key={`w${k}${l}`}
              className="duyet-vach-canh-bao"
              data-testid="vach-canh-bao"
              data-loai={l}
              data-manh={String(manhTheoLoai(c, l))}
              title={tieuDe(c)}
              style={{ left: phanTram(c.viTriMs, tongMs) }}
            />
          )),
      )}
      {/* Only rows still present are flagged: a stale canSua value matches nothing and draws nothing. */}
      {cau.map((c, k) =>
        canSua.has(c.batDauMs) ? (
          <span key={`s${k}`} className="duyet-vach-can-sua" data-testid="vach-can-sua" title={t('editor.youtube.duyet.canSua')} style={{ left: phanTram(c.viTriMs, tongMs) }} />
        ) : null,
      )}
      <span className="duyet-dau-doc" data-testid="duyet-dau-doc" style={{ left: phanTram(hienTaiMs, tongMs) }} />
    </div>
    <div className="duyet-chu-giai" data-testid="duyet-chu-giai">
      {CHU_GIAI.map(([lop, khoa]) => (
        <span key={lop}><i className={`duyet-mau duyet-mau-${lop}`} />{t(khoa)}</span>
      ))}
    </div>
    </>
  )
})
