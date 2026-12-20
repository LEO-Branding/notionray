// server/src/manifestTungPhan.ts
//
// "M' extends M" rule, for the progressive dub (`/tien-do`). The player
// has its own copy because the server cannot import `src/`; both implement the
// same four rules. Only `taoLuc`, `videoId` and `giong` plus the two array
// prefixes matter: the validator (`docManifestDubtrack`) has already vouched
// for the shape of whatever reaches here as `moi`.
import { isDeepStrictEqual } from 'node:util'

const laObject = (x: unknown): x is Record<string, unknown> =>
  x !== null && typeof x === 'object' && !Array.isArray(x)

function laTienTo(cu: unknown, moi: unknown, giong: (a: unknown, b: unknown) => boolean): boolean {
  if (!Array.isArray(cu) || !Array.isArray(moi) || moi.length < cu.length) return false
  return cu.every((x, k) => giong(x, moi[k]))
}

const cungIdVaUrl = (a: unknown, b: unknown) =>
  laObject(a) && laObject(b) && a.id === b.id && a.url === b.url

export function laPhanMoRong(cu: unknown, moi: unknown): boolean {
  if (!laObject(cu) || !laObject(moi)) return false
  if (cu.taoLuc !== moi.taoLuc || cu.videoId !== moi.videoId || cu.giong !== moi.giong) return false
  return laTienTo(cu.files, moi.files, cungIdVaUrl) && laTienTo(cu.segments, moi.segments, isDeepStrictEqual)
}
