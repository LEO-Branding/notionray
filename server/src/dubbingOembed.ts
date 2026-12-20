import type { Hono, MiddlewareHandler } from 'hono'
import type { Env } from './env.js'

export interface KetQuaOembed {
  tieuDe: string
  kenh: string
}

export type LayOembed = (videoId: string) => Promise<KetQuaOembed | null>

const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/
const OEMBED_URL = 'https://www.youtube.com/oembed'

interface MucCache {
  ketQua: KetQuaOembed
  hetHan: number
}

/**
 * YouTube oEmbed behind a cache: the browser cannot call it reliably, and the
 * same video is asked for by many users. Never throws on upstream trouble (any
 * failure is `null`, and failures are not cached so a retry can succeed).
 */
export function taoOembed(o: {
  fetchFn?: typeof fetch
  timeoutMs?: number
  now?: () => number
  toiDa?: number
  ttlMs?: number
} = {}): LayOembed {
  const fetchFn = o.fetchFn ?? fetch
  const timeoutMs = o.timeoutMs ?? 8000
  const now = o.now ?? Date.now
  const toiDa = o.toiDa ?? 500
  const ttlMs = o.ttlMs ?? 86_400_000
  // A bad timeout is a config bug: fail at build time, not as a `null` on every call.
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) throw new RangeError(`timeoutMs must be a finite positive number, got ${timeoutMs}`)
  // Map iteration order is insertion order, so re-inserting on hit makes the first key the least recently used.
  const cache = new Map<string, MucCache>()

  return async (videoId) => {
    const co = cache.get(videoId)
    if (co !== undefined) {
      if (co.hetHan > now()) {
        cache.delete(videoId)
        cache.set(videoId, co)
        return co.ketQua
      }
      cache.delete(videoId)
    }
    // Outside the try: a signal that throws is a programming error, not an upstream failure.
    const signal = AbortSignal.timeout(timeoutMs)
    const url = `${OEMBED_URL}?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}`
    let ketQua: KetQuaOembed
    try {
      const res = await fetchFn(url, { signal })
      if (!res.ok) {
        console.warn('[dubbing-oembed] upstream status', { videoId, status: res.status })
        return null
      }
      const than = (await res.json()) as { title?: unknown; author_name?: unknown } | null
      if (typeof than?.title !== 'string') {
        console.warn('[dubbing-oembed] upstream body has no title', { videoId })
        return null
      }
      ketQua = {
        tieuDe: than.title.slice(0, 300),
        kenh: typeof than.author_name === 'string' ? than.author_name.slice(0, 200) : '',
      }
    } catch (e) {
      console.warn('[dubbing-oembed] upstream error', { videoId, error: e instanceof Error ? e.name : typeof e })
      return null
    }
    cache.set(videoId, { ketQua, hetHan: now() + ttlMs })
    if (cache.size > toiDa) {
      const cu = cache.keys().next().value
      if (cu !== undefined) cache.delete(cu)
    }
    return ketQua
  }
}

/**
 * `GET /api/dubbing/oembed?v=<id>`. Bearer + gate are registered here on the
 * exact path, not on `/api/dubbing/*`, so a future route under /api/dubbing/
 * does not inherit this gate.
 */
export function registerDubbingOembedRoutes(app: Hono<Env>, deps: {
  bearer: MiddlewareHandler<Env>
  gate: MiddlewareHandler<Env>
  layOembed: LayOembed
}): void {
  app.use('/api/dubbing/oembed', deps.bearer)
  app.use('/api/dubbing/oembed', deps.gate)
  app.get('/api/dubbing/oembed', async (c) => {
    const v = c.req.query('v') ?? ''
    if (!VIDEO_ID_RE.test(v)) return c.json({ error: 'invalid_video' }, 400)
    const ketQua = await deps.layOembed(v)
    if (ketQua === null) return c.json({ error: 'oembed_loi' }, 502)
    return c.json(ketQua)
  })
}
