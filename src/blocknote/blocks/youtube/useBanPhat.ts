import { useCallback, useEffect, useMemo, useState } from 'react'
import { docDubtrack, type Dubtrack } from './youtubeModel'
import { chonDubtrack, laPhanMoRong } from './dubtrackTungPhan'
import type { DoanPhuDe } from './timDuLieu'

/**
 * How long a finished partial manifest stands in for the page block that `/xong` writes. The server flips the
 * task to `xong` before it writes the page, and the block reaches this client only after the WebSocket update
 * plus the `NHIP_QUET_LAI_MS` re-scan; dropping the partial before that hands the player `null` (or the previous
 * dub) and stops playback. 30 s covers a slow sync round trip several times over; past it the page write is
 * assumed lost and the partial is dropped so it does not shadow the page forever.
 */
export const HAN_GIU_TAM_XONG_MS = 30_000

export interface BanPhat {
  /** Page dub of the wanted voice (the review overlay reads this one, never the partial). */
  dubtrackTrang: Dubtrack | null
  dubtrackPhat: Dubtrack | null
  dangSinh: boolean
  /** Partial manifest of a task still generating, whether or not it is the one playing. */
  dubtrackDangSinh: Dubtrack | null
  tienDo: { xong: number; tong: number } | null
  chonBan(giong: string): void
  /** Partial manifest from a task poll; only an extension replaces the one in hand. */
  nhanTam(ketQuaTam: unknown): void
  /** Task ended `xong`: hold the partial until a page dubtrack extends it. */
  xongTam(): void
  /** New task sent or task failed: no partial has anything left to add. */
  boTam(): void
}

export function useBanPhat(
  dubtracks: readonly Dubtrack[],
  macDinh: Dubtrack | null,
  doan: readonly DoanPhuDe[],
  giongDauTien: string | null = null,
): BanPhat {
  // Growing manifest of the running dub task. On `xong` it stays (marked finished) until the page block that
  // extends it arrives, see `HAN_GIU_TAM_XONG_MS`; any other end clears it at once.
  const [dubtrackTam, setDubtrackTam] = useState<Dubtrack | null>(null)
  const [tamDaXong, setTamDaXong] = useState(false)
  // The viewer tapped another voice while the partial generates: the partial keeps growing but stops being
  // the one selected, until they tap its voice again or a new task starts.
  const [tamBoQua, setTamBoQua] = useState(false)
  /** Voice of the page dub the viewer picked in the player; `null` (or a voice no longer on the page) = the last one. */
  const [giongPhat, setGiongPhat] = useState<string | null>(giongDauTien)

  // A running dub looks for its own voice: `/xong` writes that voice's block, which need not be the last one.
  const tamDangChon = tamBoQua ? null : dubtrackTam
  const giongMuon = tamDangChon?.giong ?? giongPhat
  const dubtrackTrang = useMemo(
    () => dubtracks.find((d) => d.giong === giongMuon) ?? macDinh,
    [dubtracks, macDinh, giongMuon],
  )

  const { dubtrack: dubtrackPhat, dangSinh: chonDangSinh } = useMemo(
    () => chonDubtrack(dubtrackTrang, tamDangChon),
    [dubtrackTrang, tamDangChon],
  )
  // A finished partial has no segments still to come, so the player must not wait for generation.
  const dangSinh = chonDangSinh && !tamDaXong

  // The page block took over: the partial has nothing left to add. The new dub stays the one played.
  useEffect(() => {
    if (!tamDaXong || dubtrackTam === null || tamBoQua) return
    if (dubtrackTrang === null || !laPhanMoRong(dubtrackTam, dubtrackTrang)) return
    setGiongPhat(dubtrackTam.giong)
    setDubtrackTam(null)
    setTamDaXong(false)
  }, [tamDaXong, dubtrackTam, dubtrackTrang, tamBoQua])

  // Not keyed on the page data, which is rebuilt on every keystroke and would keep pushing the deadline back;
  // `dubtrackTam` no longer changes once the task ended.
  useEffect(() => {
    if (!tamDaXong || dubtrackTam === null) return
    const hen = setTimeout(() => {
      setDubtrackTam(null)
      setTamDaXong(false)
      setTamBoQua(false)
    }, HAN_GIU_TAM_XONG_MS)
    return () => clearTimeout(hen)
  }, [tamDaXong, dubtrackTam])

  // A held finished partial would keep `giongMuon` on its voice and ignore the pick; it has nothing left
  // to add, so the pick drops it. The player's picker is locked while a partial still generates.
  const chonBan = useCallback(
    (giong: string) => {
      if (tamDaXong) {
        setDubtrackTam(null)
        setTamDaXong(false)
        setTamBoQua(false)
      } else if (dubtrackTam !== null) {
        setTamBoQua(giong !== dubtrackTam.giong)
      }
      setGiongPhat(giong)
    },
    [tamDaXong, dubtrackTam],
  )

  const nhanTam = useCallback((ketQuaTam: unknown) => {
    const moi = docDubtrack(JSON.stringify(ketQuaTam))
    if (moi === null) console.error('[youtube] dubbing: partial version unreadable', ketQuaTam)
    // Polls overlap, so an older partial can land after a newer one. Only an extension may
    // replace the one in hand: the Player stops the dub on any other change.
    setDubtrackTam((cu) => (moi !== null && (cu === null || laPhanMoRong(cu, moi)) ? moi : cu))
  }, [])

  const xongTam = useCallback(() => setTamDaXong(true), [])

  const boTam = useCallback(() => {
    setDubtrackTam(null)
    setTamDaXong(false)
    setTamBoQua(false)
  }, [])

  const tienDo = useMemo(
    () =>
      dubtrackTam === null || !(dangSinh || (tamBoQua && !tamDaXong))
        ? null
        : {
            xong: dubtrackTam.segments.length,
            tong: doan.filter((d) => d.viet !== '' || d.goc !== '').length,
          },
    [dubtrackTam, dangSinh, tamBoQua, tamDaXong, doan],
  )

  const dubtrackDangSinh = tamDaXong ? null : dubtrackTam

  return { dubtrackTrang, dubtrackPhat, dangSinh, dubtrackDangSinh, tienDo, chonBan, nhanTam, xongTam, boTam }
}
