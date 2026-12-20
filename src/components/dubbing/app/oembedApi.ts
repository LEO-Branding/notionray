import { urlServer } from '../../../lib/gocServer'
import { readSyncSettings } from '../../../sync/syncStore'

/** Title and channel of a YouTube video via the server oEmbed proxy; never throws, `null` means "no title". */
export async function layOembed(
  videoId: string,
  fetchFn: typeof fetch = fetch,
): Promise<{ tieuDe: string; kenh: string } | null> {
  const { apiKey } = readSyncSettings()
  if (apiKey === null) return null
  try {
    const res = await fetchFn(urlServer(`/api/dubbing/oembed?v=${encodeURIComponent(videoId)}`), {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(10_000),
    })
    if (res.status !== 200) return null
    const body = (await res.json()) as { tieuDe?: unknown; kenh?: unknown } | null
    if (typeof body?.tieuDe !== 'string') return null
    return { tieuDe: body.tieuDe, kenh: typeof body.kenh === 'string' ? body.kenh : '' }
  } catch {
    return null
  }
}
