const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/

// Duplicated on purpose from server/src/duLieuTask.ts (two tsconfig programs, no
// cross-import). The one shared test table lives in tools/fixtures/youtube-url-cases.json
// and is read by both youtubeUrl.test.ts and server/src/duLieuTask.test.ts — add new
// cases THERE so a change to either implementation is checked against both.
export function docVideoId(url: string): string | null {
  let u: URL
  try { u = new URL(url) } catch { return null }
  const host = u.hostname.replace(/^www\.|^m\./, '')
  if (host !== 'youtube.com' && host !== 'youtu.be' && host !== 'youtube-nocookie.com') return null
  let id: string | null = null
  if (host === 'youtu.be') id = u.pathname.slice(1).split('/')[0] ?? null
  else if (u.pathname === '/watch') id = u.searchParams.get('v')
  else {
    const m = /^\/(?:shorts|live|embed)\/([^/]+)/.exec(u.pathname)
    id = m?.[1] ?? null
  }
  return id !== null && VIDEO_ID.test(id) ? id : null
}
