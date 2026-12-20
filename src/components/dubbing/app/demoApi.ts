// Collab-free by design: the guest bundle (`AppDub.tsx` closure) reaches this file, and
// `appDubIsolation.test.ts` fails on any `collab/` import, type-only ones included.
import { urlServer } from '../../../lib/gocServer'
import { LoiAi } from '../../../ai/goiAiStream'
import { t } from '../../../i18n/dich'
import type { DoanPhuDe } from '../../../blocknote/blocks/youtube/timDuLieu'
import { readSyncSettings } from '../../../sync/syncStore'
import type { GiongChon } from '../giongDub'

export interface TheDemo {
  id: string
  videoId: string
  tieuDe: string
  cacGiong: string[]
}

export interface ChiTietDemo {
  videoId: string
  tieuDe: string
  doan: DoanPhuDe[] | null
  dubtracks: string[]
  giongLocal: GiongChon[]
}

const TIMEOUT_MS = 10_000
const laChuoi = (x: unknown): x is string => typeof x === 'string'
const laSo = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x)
const laObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null
const docMang = (x: unknown): unknown[] => (Array.isArray(x) ? x : [])

function docGiongLocal(x: unknown): GiongChon[] {
  return docMang(x).flatMap((g) => (laObj(g) && laChuoi(g.id) && laChuoi(g.ten) ? [{ id: g.id, ten: g.ten }] : []))
}

function docDoan(x: unknown): DoanPhuDe[] | null {
  if (!Array.isArray(x)) return null
  return x.flatMap((d) =>
    laObj(d) && laSo(d.batDauMs) && laSo(d.ketThucMs) && laChuoi(d.viet) && laChuoi(d.goc)
      ? [{ batDauMs: d.batDauMs, ketThucMs: d.ketThucMs, viet: d.viet, goc: d.goc }]
      : [],
  )
}

/** Public list; any failure reads as "no demos" so the guest home just shows no grid. */
export async function layDanhSachDemo(fetchFn: typeof fetch = fetch): Promise<{ items: TheDemo[]; giongLocal: GiongChon[] }> {
  const rong = { items: [], giongLocal: [] }
  try {
    const res = await fetchFn(urlServer('/api/dubbing/demo'), { signal: AbortSignal.timeout(TIMEOUT_MS) })
    if (res.status !== 200) {
      // 404 = server without the demo table yet; anything else is worth a trace, since the grid just vanishes.
      if (res.status !== 404) console.warn(`[dubbing] demo list failed (HTTP ${res.status})`)
      return rong
    }
    const body: unknown = await res.json()
    if (!laObj(body)) return rong
    const items = docMang(body.items).flatMap((t): TheDemo[] =>
      laObj(t) && laChuoi(t.id) && laChuoi(t.videoId) && laChuoi(t.tieuDe)
        ? [{ id: t.id, videoId: t.videoId, tieuDe: t.tieuDe, cacGiong: docMang(t.cacGiong).filter(laChuoi) }]
        : [],
    )
    return { items, giongLocal: docGiongLocal(body.giongLocal) }
  } catch (e) {
    console.warn('[dubbing] demo list failed', e)
    return rong
  }
}

export async function layChiTietDemo(
  id: string,
  fetchFn: typeof fetch = fetch,
): Promise<{ ok: true; du: ChiTietDemo } | { ok: false; ma: 'khong_con' | 'loi' }> {
  try {
    const res = await fetchFn(urlServer(`/api/dubbing/demo/${encodeURIComponent(id)}`), { signal: AbortSignal.timeout(TIMEOUT_MS) })
    if (res.status === 404) return { ok: false, ma: 'khong_con' }
    if (res.status !== 200) return { ok: false, ma: 'loi' }
    const b: unknown = await res.json()
    if (!laObj(b) || !laChuoi(b.videoId)) return { ok: false, ma: 'loi' }
    return {
      ok: true,
      du: {
        videoId: b.videoId,
        tieuDe: laChuoi(b.tieuDe) ? b.tieuDe : '',
        doan: docDoan(b.doan),
        dubtracks: docMang(b.dubtracks).filter(laChuoi),
        giongLocal: docGiongLocal(b.giongLocal),
      },
    }
  } catch {
    return { ok: false, ma: 'loi' }
  }
}

function dauBearer(): HeadersInit {
  const { apiKey } = readSyncSettings()
  return apiKey === null ? {} : { Authorization: `Bearer ${apiKey}` }
}

async function maLoi(res: Response): Promise<string | null> {
  try {
    const b: unknown = await res.json()
    return laObj(b) && laChuoi(b.error) ? b.error : null
  } catch {
    return null
  }
}

/** pageId → demo id of the caller's own pins; a failing read only hides the "Demo" badge. */
export async function layGhimCuaToi(fetchFn: typeof fetch = fetch): Promise<Map<string, string>> {
  const ghim = new Map<string, string>()
  try {
    const res = await fetchFn(urlServer('/api/dubbing/ghim'), { headers: dauBearer(), signal: AbortSignal.timeout(TIMEOUT_MS) })
    if (res.status !== 200) {
      if (res.status !== 404) console.warn(`[dubbing] demo pins failed (HTTP ${res.status})`)
      return ghim
    }
    const b: unknown = await res.json()
    for (const it of laObj(b) ? docMang(b.items) : []) {
      if (laObj(it) && laChuoi(it.id) && laChuoi(it.pageId)) ghim.set(it.pageId, it.id)
    }
  } catch (e) {
    // Treated as nothing pinned.
    console.warn('[dubbing] demo pins failed', e)
  }
  return ghim
}

async function goiGhim(fetchFn: typeof fetch, url: string, init: RequestInit, chapNhan: number[] = []): Promise<Response> {
  let res: Response
  try {
    res = await fetchFn(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) })
  } catch {
    throw new LoiAi(t('khung.ai.khongGoiDuocMayChu'))
  }
  if (!res.ok && !chapNhan.includes(res.status)) throw new LoiAi(t('khung.dub.ghimHttp', { status: res.status }), await maLoi(res))
  return res
}

export async function ghimDemo(pageId: string, videoId: string, fetchFn: typeof fetch = fetch): Promise<string> {
  const res = await goiGhim(fetchFn, urlServer('/api/dubbing/ghim'), {
    method: 'POST',
    headers: { ...dauBearer(), 'content-type': 'application/json' },
    body: JSON.stringify({ pageId, videoId }),
  })
  const b: unknown = await res.json().catch(() => null)
  if (!laObj(b) || !laChuoi(b.id)) throw new LoiAi(t('khung.dub.ghimPhanHoiSai'))
  return b.id
}

export async function boGhimDemo(id: string, fetchFn: typeof fetch = fetch): Promise<void> {
  // 404: the pin is already gone (removed from another tab or device), which is the state the caller wants.
  await goiGhim(fetchFn, urlServer(`/api/dubbing/ghim/${encodeURIComponent(id)}`), { method: 'DELETE', headers: dauBearer() }, [404])
}
