const DANG_ORIGIN = /^[a-z][a-z0-9+.-]*:\/\/(\[[0-9a-f:.]+\]|[a-z0-9.-]+)(:\d{1,5})?$/

/**
 * Parses `CORS_ORIGINS` (comma-separated). The scheme is not limited to http(s)
 * because a native shell serves its pages from origins like `capacitor://localhost`.
 */
export function docCorsOrigins(tho: string | undefined): string[] {
  const ra: string[] = []
  for (const phan of (tho ?? '').split(',')) {
    const muc = phan.trim().toLowerCase().replace(/\/$/, '')
    if (muc === '') continue
    if (!DANG_ORIGIN.test(muc)) {
      throw new Error(`CORS_ORIGINS: "${phan.trim()}" is not an origin (scheme://host[:port], no path, no wildcard)`)
    }
    if (!ra.includes(muc)) ra.push(muc)
  }
  return ra
}

/**
 * Origin check for the WebSocket upgrade. A missing Origin passes: those clients
 * are not browsers (Node, MCP), and auth is the Bearer token inside the Hocuspocus
 * message, never a cookie, so a foreign page gains nothing from the socket itself.
 * Origin equal to the request Host passes because every proxy in front of the
 * server keeps Host (Vite `server.proxy`/`preview.proxy`, Caddy `reverse_proxy`).
 */
export function choPhepOriginWs(
  origin: string | undefined,
  host: string | undefined,
  cauHinh: { baseUrl: string; corsOrigins: readonly string[] },
): boolean {
  if (origin === undefined || origin.trim() === '') return true
  const o = origin.trim().toLowerCase()
  if (cauHinh.corsOrigins.includes(o)) return true
  try {
    const url = new URL(o)
    if ((url.protocol === 'http:' || url.protocol === 'https:') && url.host === host?.toLowerCase()) return true
  } catch {
    return false
  }
  try {
    return o === new URL(cauHinh.baseUrl).origin
  } catch {
    return false
  }
}
