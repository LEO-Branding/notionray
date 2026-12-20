import { choDocGhiXong } from './docManager'

// A page reload kills timers and in-flight writes. Anything that holds a client-side
// debounce registers a flush here so a deliberate reload (e.g. "Retry 3D") does not lose it.
const hamXa = new Set<() => void | Promise<void>>()

export function dangKyXaTruocKhiTaiLai(xa: () => void | Promise<void>): () => void {
  hamXa.add(xa)
  return () => { hamXa.delete(xa) }
}

export async function xaTruocKhiTaiLai(timeoutMs = 1500): Promise<void> {
  // Flushes may write into a Y.Doc, so the doc wait comes after them.
  const dangXa = [...hamXa].map(async (xa) => {
    try {
      await xa()
    } catch (e) {
      console.warn('[reload] flush failed', e)
    }
  })
  await Promise.race([Promise.all(dangXa), new Promise((r) => setTimeout(r, timeoutMs))])
  await choDocGhiXong(timeoutMs)
}

/** Reloads even when the flush fails or times out: the user asked for the reload. */
export async function taiLaiSauKhiXa(taiLai: () => void = () => location.reload()): Promise<void> {
  try {
    await xaTruocKhiTaiLai()
  } catch (e) {
    console.warn('[reload] flush failed', e)
  } finally {
    taiLai()
  }
}
