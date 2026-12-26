// server/src/dubbingDemo.ts
//
// Demo videos of the /dubbing app: an admin pins one of
// their dubbed pages, signed-out visitors list and play it. The public routes are
// the only unauthenticated reads of a user's PRIVATE page snapshot, so they hand
// out player data only (subtitle rows, dub manifests, voice ids, the tree title)
// and never the page id, the owner or any other block.
import { randomBytes } from 'node:crypto'
import type { Context, Hono } from 'hono'
import type { AgentDeps, BoChuyenDoi, DuLieuLongTieng } from './agentApi.js'
import type { Db, DemoRow } from './db.js'
import type { Env } from './env.js'
import { headerCongKhai } from './headerCongKhai.js'
import { coToTienDaXoa } from './publicTree.js'
import { docCay } from './publicTreeCache.js'

type DbDemo = Pick<Db,
  'fetchDocument' | 'fetchDocumentUpdatedAt' | 'docGiongLocal'
  | 'listDemo' | 'docDemo' | 'listDemoCuaChu' | 'ghimDemo' | 'boGhimDemo' | 'docNguoiDung'>

interface DoanDemo { batDauMs: number; ketThucMs: number; viet: string; goc: string }

/** What one page snapshot yields for a demo; cached per snapshot. */
interface DuLieuDemo {
  doan: DoanDemo[] | null
  /** Normalized manifest JSON strings (known keys only), in page order. */
  dubtracks: string[]
  cacGiong: string[]
}

export interface DemoSong extends DuLieuDemo {
  videoId: string
  tieuDe: string
}

type LyDoBo = 'khong_tim_thay' | 'khong_co_long_tieng'

const TRAN_DANH_SACH = 50
// Memory driven by unauthenticated requests needs a cap, same reasoning as `TRAN_MUC` in publicTreeCache.ts.
const TRAN_CACHE = 64
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/
const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/
const TIEU_DE_MAC_DINH = 'Video demo'

// The entry keeps the videoId it was read for: the key has no videoId, and a pin
// attempt with another videoId on the same snapshot must not answer for the real one.
const cache = new Map<string, { videoId: string; duLieu: DuLieuDemo | null }>()

/** Tests only: each case starts from an empty cache. */
export function xoaCacheDemo(): void {
  cache.clear()
}

const pick = (o: Record<string, unknown>, keys: readonly string[]) =>
  Object.fromEntries(keys.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]))
const laObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null

/**
 * The fence JSON is user-editable text served to anonymous visitors, so only the keys
 * the client's `docDubtrack` reads go out (nested ones included). Values are copied
 * as they are: the bundle already accepted this source with the same validator, and
 * the client applies it again.
 */
export function chuanHoaManifest(source: string): string {
  const m = JSON.parse(source) as Record<string, unknown>
  const lamMang = (x: unknown, keys: readonly string[]) =>
    (Array.isArray(x) ? x : []).map((e) => (laObj(e) ? pick(e, keys) : e))
  return JSON.stringify({
    ...pick(m, ['videoId', 'giong', 'taoLuc', 'phienBan']),
    files: lamMang(m.files, ['id', 'url', 'ms']),
    segments: lamMang(m.segments, ['i', 'file', 'offset', 'dur', 'playStart', 'playDur', 'batDauMs', 'heSo', 'tocDoVideo']),
  })
}

function trichDuLieu(chuyenDoi: BoChuyenDoi, bytes: Uint8Array, videoId: string, ten: string): DuLieuDemo | null {
  let du: DuLieuLongTieng | null
  try {
    du = chuyenDoi.docDuLieuLongTieng(bytes, videoId)
  } catch (e) {
    // A page the bundle cannot read is "no dub" for the public list, never a 500 for every demo.
    console.error('[dubbing-demo] cannot read the dub data of page', ten, e)
    return null
  }
  if (du === null || du.dubtracks.length === 0) return null
  // Same rule as the editor's own-video path (`timDuLieu`): a voice written twice keeps its later block,
  // moved to the end, so the guest sees one dub per voice and the default is the latest.
  const moiGiong: typeof du.dubtracks = []
  for (const d of du.dubtracks) {
    const cu = moiGiong.findIndex((x) => x.giong === d.giong)
    if (cu !== -1) moiGiong.splice(cu, 1)
    moiGiong.push(d)
  }
  let dubtracks: string[]
  try {
    dubtracks = moiGiong.map((d) => chuanHoaManifest(d.source))
  } catch (e) {
    console.error('[dubbing-demo] cannot re-serialize a dub manifest of page', ten, e)
    return null
  }
  // Field by field: the bundle's objects carry more than the public contract allows.
  return {
    doan: du.bang === null ? null : du.bang.map((h) => ({ batDauMs: h.batDauMs, ketThucMs: h.ketThucMs, viet: h.viet, goc: h.goc })),
    dubtracks,
    cacGiong: moiGiong.map((d) => d.giong),
  }
}

/**
 * The live rule, for the public list, the detail and the pin alike: the page is
 * in the owner's tree and neither it nor an ancestor is trashed (checked on every call, so trashing takes
 * effect at once), the owner is currently an admin (also per call), and its persisted snapshot has ≥ 1 dubtrack for `videoId`.
 */
async function xetDemo(
  db: DbDemo, chuyenDoi: BoChuyenDoi, row: Pick<DemoRow, 'owner' | 'pageId' | 'videoId'>,
): Promise<DemoSong | LyDoBo> {
  // Before the cache: a demotion changes no page `updated_at`, so a cached entry would keep serving it.
  if ((await db.docNguoiDung(row.owner))?.role !== 'admin') return 'khong_tim_thay'
  const cay = await docCay(db, `${row.owner}/workspace`)
  const node = cay.get(row.pageId)
  if (node === undefined || coToTienDaXoa(cay, row.pageId)) return 'khong_tim_thay'
  const ten = `${row.owner}/page:${row.pageId}`
  const updatedAt = await db.fetchDocumentUpdatedAt(ten)
  if (updatedAt === null) return 'khong_co_long_tieng'
  const khoa = `${ten}@${updatedAt.toISOString()}`
  let muc = cache.get(khoa)
  if (muc === undefined || muc.videoId !== row.videoId) {
    const bytes = await db.fetchDocument(ten)
    if (bytes === null) return 'khong_co_long_tieng'
    muc = { videoId: row.videoId, duLieu: trichDuLieu(chuyenDoi, bytes, row.videoId, ten) }
  }
  // Delete then set moves the entry to the end, so eviction drops the least recently used one.
  cache.delete(khoa)
  if (cache.size >= TRAN_CACHE) {
    const cuNhat = cache.keys().next()
    if (!cuNhat.done) cache.delete(cuNhat.value)
  }
  // An unreadable page (`duLieu: null`) is cached too: the same bytes fail the same way, and
  // skipping it would let anonymous requests force a full decode each time.
  cache.set(khoa, muc)
  if (muc.duLieu === null) return 'khong_co_long_tieng'
  return { videoId: row.videoId, tieuDe: node.title.trim() === '' ? TIEU_DE_MAC_DINH : node.title, ...muc.duLieu }
}

export async function docDemoSong(db: DbDemo, chuyenDoi: BoChuyenDoi, row: DemoRow): Promise<DemoSong | null> {
  const kq = await xetDemo(db, chuyenDoi, row)
  return typeof kq === 'string' ? null : kq
}

/**
 * `GET /api/dubbing/demo[/:id]` are public (app.ts puts them behind
 * `rateLimitCongKhai` only); `/api/dubbing/ghim*` sit behind bearer + `chiAdmin`.
 * The two prefixes are disjoint so each `app.use` covers exactly one group.
 */
export function registerDubbingDemoRoutes(app: Hono<Env>, deps: { db: DbDemo; agent: AgentDeps | null }): void {
  const { db } = deps
  const layChuyenDoi = () => deps.agent?.layChuyenDoi() ?? null
  const loiBundle = (c: Context<Env>) =>
    c.json({ error: 'agent_unavailable', lyDo: deps.agent?.layLyDoBundle() ?? null }, 503, headerCongKhai)
  // `moTa` stays behind the bearer-only `GET /api/agent/giong-local`; a guest only needs names.
  const giongLocal = async () => (await db.docGiongLocal()).map((g) => ({ id: g.id, ten: g.ten }))

  app.get('/api/dubbing/demo', async (c) => {
    const chuyenDoi = layChuyenDoi()
    if (chuyenDoi === null) return loiBundle(c)
    const items: { id: string; videoId: string; tieuDe: string; cacGiong: string[] }[] = []
    // Sequential on purpose: an anonymous request should not fan out on the shared pg pool.
    for (const row of await db.listDemo(TRAN_DANH_SACH)) {
      let s: DemoSong | null
      try {
        s = await docDemoSong(db, chuyenDoi, row)
      } catch (e) {
        // One unreadable pin must not turn the whole public list into a 500.
        console.warn(`[dubbing-demo] skipped demo ${row.id}`, e)
        continue
      }
      if (s !== null) items.push({ id: row.id, videoId: s.videoId, tieuDe: s.tieuDe, cacGiong: s.cacGiong })
    }
    return c.json({ items, giongLocal: await giongLocal() }, 200, headerCongKhai)
  })

  // Voice names for any public render of a dubbed page: `docGiongLocal` reaches the client only for admins.
  app.get('/api/dubbing/giong', async (c) => c.json({ giong: await giongLocal() }, 200, headerCongKhai))

  app.get('/api/dubbing/demo/:id', async (c) => {
    const chuyenDoi = layChuyenDoi()
    if (chuyenDoi === null) return loiBundle(c)
    const id = c.req.param('id')
    const row = ID_RE.test(id) ? await db.docDemo(id) : null
    const s = row === null ? null : await docDemoSong(db, chuyenDoi, row)
    if (s === null) return c.json({ error: 'khong_tim_thay' }, 404, headerCongKhai)
    return c.json(
      { videoId: s.videoId, tieuDe: s.tieuDe, doan: s.doan, dubtracks: s.dubtracks, giongLocal: await giongLocal() },
      200, headerCongKhai,
    )
  })

  app.get('/api/dubbing/ghim', async (c) => {
    const rows = await db.listDemoCuaChu(c.get('username'))
    return c.json({ items: rows.map((r) => ({ id: r.id, pageId: r.pageId })) })
  })

  app.post('/api/dubbing/ghim', async (c) => {
    const chuyenDoi = layChuyenDoi()
    if (chuyenDoi === null) return loiBundle(c)
    let body: unknown
    try {
      body = await c.req.json()
    } catch {
      body = null
    }
    const { pageId, videoId } = typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {}
    if (typeof pageId !== 'string' || !ID_RE.test(pageId) || typeof videoId !== 'string' || !VIDEO_ID_RE.test(videoId)) {
      return c.json({ error: 'invalid_body' }, 400)
    }
    // Owner is always the caller: an admin pins only pages of their own workspace.
    const owner = c.get('username')
    const kq = await xetDemo(db, chuyenDoi, { owner, pageId, videoId })
    if (typeof kq === 'string') return c.json({ error: kq }, 404)
    // The public id is random, never the page id: the demo link must not reveal it.
    const { id } = await db.ghimDemo({ id: randomBytes(9).toString('base64url'), owner, pageId, videoId })
    return c.json({ id })
  })

  app.delete('/api/dubbing/ghim/:id', async (c) => {
    const daXoa = await db.boGhimDemo(c.get('username'), c.req.param('id'))
    return daXoa ? c.json({ ok: true }) : c.json({ error: 'khong_tim_thay' }, 404)
  })
}
