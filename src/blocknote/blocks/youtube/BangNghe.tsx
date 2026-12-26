import type { ChiSoHangSong } from './youtubeBus'
import type { DoanPhuDe } from './timDuLieu'

export interface BangNgheProps {
  doan: readonly DoanPhuDe[]
  /** Row the owning player is reading. A prop, not the bus: several players share the bus. */
  hang: ChiSoHangSong | null
  tenGiong: string
  dangChay: boolean
}

/** Listen-mode subtitle panel. The three lines always render (empty when there is no current
 *  line) so the row keeps its height and nothing jumps between lines. */
export default function BangNghe({ doan, hang, tenGiong, dangChay }: BangNgheProps) {
  const hien = hang === null ? undefined : doan[hang]
  const ke = hang === null ? undefined : doan[hang + 1]

  return (
    <div className="youtube-bang-nghe" data-testid="youtube-bang-nghe">
      <div className="youtube-nghe-giong" data-testid="youtube-nghe-giong">
        <span className="youtube-eq" aria-hidden="true" data-chay={dangChay ? 'true' : undefined}>
          <i />
          <i />
          <i />
        </span>
        {tenGiong}
      </div>
      <p className="youtube-nghe-viet" data-testid="youtube-nghe-viet">
        {hien?.viet ?? ''}
      </p>
      <p className="youtube-nghe-goc" data-testid="youtube-nghe-goc">
        {hien?.goc ?? ''}
      </p>
      <p className="youtube-nghe-ke" data-testid="youtube-nghe-ke">
        {ke?.viet ?? ''}
      </p>
    </div>
  )
}
