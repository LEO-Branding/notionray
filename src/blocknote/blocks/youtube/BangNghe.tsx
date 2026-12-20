import { useEffect, useState } from 'react'
import { onDoanDangPhat } from './youtubeBus'
import type { DoanPhuDe } from './timDuLieu'

export interface BangNgheProps {
  doan: readonly DoanPhuDe[]
  tenGiong: string
  dangChay: boolean
}

/** Listen-mode subtitle panel. The three lines always render (empty when there is no current
 *  line) so the row keeps its height and nothing jumps between lines. */
export default function BangNghe({ doan, tenGiong, dangChay }: BangNgheProps) {
  const [i, setI] = useState<number | null>(null)
  useEffect(() => onDoanDangPhat(setI), [])

  const hien = i === null ? undefined : doan[i]
  const ke = i === null ? undefined : doan[i + 1]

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
