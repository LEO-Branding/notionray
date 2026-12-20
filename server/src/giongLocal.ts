// server/src/giongLocal.ts
//
// Validation of the local (VieNeu) TTS voice ids and lists the dub-worker pushes.
// Pure: no Hono, no db — the route only maps `null` to 400.

export interface GiongLocal {
  id: string
  ten: string
  moTa: string
}

export const MAU_ID_GIONG_LOCAL = /^local:[a-z0-9-]{1,48}$/
export const TRAN_GIONG_LOCAL = 100
const TRAN_TEN = 64
const TRAN_MO_TA = 200

export function laIdGiongLocal(id: string): boolean {
  return MAU_ID_GIONG_LOCAL.test(id)
}

export function kiemDanhSachGiongLocal(body: unknown): GiongLocal[] | null {
  if (typeof body !== 'object' || body === null) return null
  const ds = (body as { giong?: unknown }).giong
  if (!Array.isArray(ds) || ds.length > TRAN_GIONG_LOCAL) return null
  const daThay = new Set<string>()
  const ra: GiongLocal[] = []
  for (const phanTu of ds) {
    if (typeof phanTu !== 'object' || phanTu === null) return null
    const { id, ten, moTa } = phanTu as Record<string, unknown>
    if (typeof id !== 'string' || !laIdGiongLocal(id) || daThay.has(id)) return null
    if (typeof ten !== 'string') return null
    const tenGon = ten.trim()
    if (tenGon.length < 1 || tenGon.length > TRAN_TEN) return null
    if (moTa !== undefined && typeof moTa !== 'string') return null
    if ((moTa ?? '').length > TRAN_MO_TA) return null
    daThay.add(id)
    ra.push({ id, ten: tenGon, moTa: moTa ?? '' })
  }
  return ra
}
