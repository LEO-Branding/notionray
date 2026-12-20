import { t } from '../../i18n/dich'
import type { NhomGiong } from './giongDub'

interface ChonGiongProps {
  nhomGiong: NhomGiong[]
  giongChon: string | null
  onChonGiong: (id: string) => void
  className?: string
  /** A second select can share a screen with the header pill; a duplicate `dub-giong` breaks strict locators. */
  testid?: string
  ariaLabel?: string
}

/** The one voice `<select>` (default testid `dub-giong`), shared by the header pill, the add form and "+ giọng". */
export default function ChonGiong({
  nhomGiong, giongChon, onChonGiong, className, testid = 'dub-giong', ariaLabel,
}: ChonGiongProps) {
  return (
    <select
      data-testid={testid}
      className={className}
      aria-label={ariaLabel ?? t('khung.dub.giong')}
      value={giongChon ?? ''}
      onChange={(e) => onChonGiong(e.currentTarget.value)}
    >
      {nhomGiong.map((n) => (
        <optgroup key={n.nhom} label={n.nhom}>
          {n.giong.map((g) => (
            <option key={g.id} value={g.id}>
              {g.ten}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  )
}
