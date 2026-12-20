import { memo, useEffect, useRef } from 'react'
import type { CauDuyet } from './canhBaoLongTieng'
import { dinhDangMs, manhTheoLoai } from './duyetChung'
import { t } from '../../../i18n/dich'

export type LocCau = 'tat_ca' | 'canh_bao' | 'can_sua'

export interface DanhSachCauProps {
  cau: readonly CauDuyet[]
  canSua: ReadonlySet<number>
  dangDoc: number | null
  loc: LocCau
  onLoc(l: LocCau): void
  onTua(ms: number): void
  onBatTatCanSua(batDauMs: number): void
}

const LOC = [
  { id: 'tat_ca', nhan: 'editor.youtube.duyet.locTatCa' },
  { id: 'canh_bao', nhan: 'editor.youtube.duyet.locCanhBao' },
  { id: 'can_sua', nhan: 'editor.youtube.duyet.canSua' },
] as const satisfies readonly { id: LocCau; nhan: string }[]

// Memoised and never given the playhead: the parent ticks every 50 ms, and re-rendering ~100 rows that often is wasted work.
export const DanhSachCau = memo(function DanhSachCau({ cau, canSua, dangDoc, loc, onLoc, onTua, onBatTatCanSua }: DanhSachCauProps) {
  const hangDangDoc = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    hangDangDoc.current?.scrollIntoView?.({ block: 'nearest' })
  }, [dangDoc])

  const hang = cau
    .map((c, k) => ({ c, k }))
    .filter(({ c }) => (loc === 'canh_bao' ? c.loai.length > 0 : loc === 'can_sua' ? canSua.has(c.batDauMs) : true))

  return (
    <div className="duyet-ds">
      <div className="duyet-loc">
        {LOC.map((l) => (
          <button key={l.id} type="button" className="duyet-loc-nut" aria-pressed={loc === l.id} onClick={() => onLoc(l.id)}>
            {t(l.nhan)}
          </button>
        ))}
      </div>
      <div className="duyet-ds-cuon">
        {hang.map(({ c, k }) => {
          const dang = k === dangDoc
          return (
            <div
              key={k}
              ref={dang ? hangDangDoc : undefined}
              className="duyet-cau"
              data-testid="duyet-cau"
              data-dang-doc={String(dang)}
              tabIndex={0}
              onClick={() => onTua(c.viTriMs)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && e.target === e.currentTarget) onTua(c.viTriMs)
              }}
            >
              <span className="duyet-cau-gio">{dinhDangMs(c.viTriMs)}</span>
              <span className="duyet-cau-chu">
                <span className="duyet-cau-goc">{c.goc}</span>
                <span className="duyet-cau-viet">{c.viet}</span>
              </span>
              <span className="duyet-cau-nhan">
                {c.loai.includes('khong_long_tieng') && <span className="duyet-nhan" data-loai="khong_long_tieng">{t('editor.youtube.duyet.chuaLongTieng')}</span>}
                {c.loai.includes('tang_toc') && c.heSo !== null && (
                  <span className="duyet-nhan" data-testid="nhan-he-so" data-loai="tang_toc" data-manh={String(manhTheoLoai(c, 'tang_toc'))}>{`×${c.heSo.toFixed(2)}`}</span>
                )}
                {c.loai.includes('day_lui') && c.lui !== null && (
                  <span className="duyet-nhan" data-testid="nhan-lui" data-loai="day_lui" data-manh={String(manhTheoLoai(c, 'day_lui'))}>{`+${(c.lui / 1000).toFixed(1)} s`}</span>
                )}
              </span>
              <input
                type="checkbox"
                className="duyet-o-can-sua"
                data-testid="o-can-sua"
                aria-label={t('editor.youtube.duyet.canSuaTai', { gio: dinhDangMs(c.batDauMs) })}
                checked={canSua.has(c.batDauMs)}
                onClick={(e) => e.stopPropagation()}
                onChange={() => onBatTatCanSua(c.batDauMs)}
              />
            </div>
          )
        })}
      </div>
    </div>
  )
})
