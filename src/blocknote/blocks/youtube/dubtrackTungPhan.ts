import type { Dubtrack } from './youtubeModel'

// Copy of `laPhanMoRong` in server/src/manifestTungPhan.ts: the block
// cannot import `server/` and the public-bundle gate forbids it. Keep the two
// truth tables identical.
function laTienTo<T>(cu: readonly T[], moi: readonly T[], giong: (a: T, b: T) => boolean): boolean {
  return moi.length >= cu.length && cu.every((x, k) => giong(x, moi[k] as T))
}

// Segments are flat records of scalars; an optional field present on one side
// and absent on the other must count as a difference.
function cungMoiTruong(a: object, b: object): boolean {
  const ka = Object.keys(a)
  const kb = Object.keys(b)
  if (ka.length !== kb.length) return false
  const ra = a as Record<string, unknown>
  const rb = b as Record<string, unknown>
  return ka.every((k) => Object.prototype.hasOwnProperty.call(b, k) && Object.is(ra[k], rb[k]))
}

export function laPhanMoRong(cu: Dubtrack, moi: Dubtrack): boolean {
  if (cu.taoLuc !== moi.taoLuc || cu.videoId !== moi.videoId || cu.giong !== moi.giong) return false
  return (
    laTienTo(cu.files, moi.files, (a, b) => a.id === b.id && a.url === b.url) &&
    laTienTo(cu.segments, moi.segments, cungMoiTruong)
  )
}

/**
 * `tam` is the growing partial manifest from the task poll; `trang` is the page
 * block. Once `/xong` lands the page block extends the partial and wins; a page
 * block from an earlier dub does not, so the partial plays instead.
 */
export function chonDubtrack(
  trang: Dubtrack | null,
  tam: Dubtrack | null,
): { dubtrack: Dubtrack | null; dangSinh: boolean } {
  if (tam === null) return { dubtrack: trang, dangSinh: false }
  if (trang !== null && laPhanMoRong(tam, trang)) return { dubtrack: trang, dangSinh: false }
  return { dubtrack: tam, dangSinh: true }
}

/**
 * Content identity of the dub in hand.
 *
 * Not reference equality: `YoutubeBlockUI` rebuilds the `dubtrack` object on every
 * `editor.onChange`, so every keystroke on the page would count as a change. The key
 * changes whenever the worker publishes different content, an appended chunk included;
 * the caller decides with `laPhanMoRong` whether that is an extension or another dub.
 */
export function khoaDubtrack(d: Dubtrack | null): string | null {
  return d === null ? null : `${d.taoLuc}|${d.files.map((f) => f.id).join(',')}`
}
