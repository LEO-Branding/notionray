import { useEffect, useState } from 'react'
import { onDoanDangPhat } from '../../../blocknote/blocks/youtube/youtubeBus'
import type { DoanPhuDe } from '../../../blocknote/blocks/youtube/timDuLieu'

/** Current subtitle line: the bus index addresses the live table, which is the order of `doan`. */
export default function DongPhuDe({ doan }: { doan: readonly DoanPhuDe[] }) {
  const [chiSo, setChiSo] = useState<number | null>(null)
  useEffect(() => onDoanDangPhat(setChiSo), [])
  const dong = chiSo === null ? undefined : doan[chiSo]
  return (
    // The box keeps its height between lines so the title does not jump while the video plays.
    <div className="dub-phu-de" data-testid="dub-phu-de">
      <p className="dub-phu-de-viet" data-testid="dub-phu-de-viet">
        {dong?.viet}
      </p>
      <p className="dub-phu-de-goc" data-testid="dub-phu-de-goc">
        {dong?.goc}
      </p>
    </div>
  )
}
