import { useCallback, useEffect, useState } from 'react'

export type ManDub =
  | { man: 'nha' }
  | { man: 'them' }
  | { man: 'bookmark' }
  | { man: 'yt'; videoId: string }
  | { man: 'video'; pageId: string }
  | { man: 'demo'; id: string }

// Same grammar as `returnToHopLe` in ssoNonce.ts of the SSO plugin; keep the two in step.
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/
const YT_RE = /^[A-Za-z0-9_-]{11}$/

/** Precedence `v` > `page` > `demo` > `yt` > `tab=bookmark` > `them`; a present-but-invalid `v`/`demo`/`yt` goes home rather than falling through. */
export function docManDub(search: string): ManDub {
  const q = new URLSearchParams(search)
  const v = q.get('v')
  const id = v ?? q.get('page')
  if (id !== null) return ID_RE.test(id) ? { man: 'video', pageId: id } : { man: 'nha' }
  const demo = q.get('demo')
  if (demo !== null) return ID_RE.test(demo) ? { man: 'demo', id: demo } : { man: 'nha' }
  const yt = q.get('yt')
  if (yt !== null) return YT_RE.test(yt) ? { man: 'yt', videoId: yt } : { man: 'nha' }
  if (q.get('tab') === 'bookmark') return { man: 'bookmark' }
  return q.get('them') === '1' ? { man: 'them' } : { man: 'nha' }
}

export function urlManDub(m: ManDub): string {
  if (m.man === 'them') return '/dubbing?them=1'
  if (m.man === 'bookmark') return '/dubbing?tab=bookmark'
  if (m.man === 'yt') return `/dubbing?yt=${m.videoId}`
  if (m.man === 'video') return `/dubbing?v=${m.pageId}`
  if (m.man === 'demo') return `/dubbing?demo=${m.id}`
  return '/dubbing'
}

/** Chỉ nhận đúng dạng `urlManDub` sinh ra: chốt chống open-redirect cho nơi nhận `returnTo` mà không đi qua plugin. */
export function returnToDubHopLe(s: string): boolean {
  return s.startsWith('/dubbing') && urlManDub(docManDub(s.slice('/dubbing'.length))) === s
}

export function useManDub(): {
  man: ManDub
  dieuHuong(m: ManDub, tuyChon?: { thay?: boolean }): void
  quayLai(): void
} {
  const [man, datMan] = useState<ManDub>(() => docManDub(window.location.search))

  // `?page=` is the notes-app deep link; the app's canonical form is `?v=`.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search)
    if (!q.has('v') && q.has('page')) {
      const m = docManDub(window.location.search)
      window.history.replaceState(window.history.state, '', urlManDub(m))
    }
  }, [])

  useEffect(() => {
    const khiPop = () => datMan(docManDub(window.location.search))
    window.addEventListener('popstate', khiPop)
    return () => window.removeEventListener('popstate', khiPop)
  }, [])

  const dieuHuong = useCallback((m: ManDub, tuyChon?: { thay?: boolean }) => {
    if (tuyChon?.thay) window.history.replaceState(window.history.state, '', urlManDub(m))
    else window.history.pushState({ dub: 1 }, '', urlManDub(m))
    datMan(m)
  }, [])

  // Only entries this app pushed carry `{ dub: 1 }`; on a deep link `back()` would leave the app.
  const quayLai = useCallback(() => {
    const trangThai = window.history.state as { dub?: number } | null
    if (trangThai?.dub) {
      window.history.back()
      return
    }
    window.history.replaceState(window.history.state, '', '/dubbing')
    datMan({ man: 'nha' })
  }, [])

  return { man, dieuHuong, quayLai }
}
