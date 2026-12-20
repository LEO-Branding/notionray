import type pg from 'pg'
import * as Y from 'yjs'
import type { BoChuyenDoi, TrangMeta } from '../agentApi.js'
import type { CauHoiSnapshot, Db } from '../db.js'
import { sha256Hex } from '../keyAuth.js'
import { pageIdTrongDoc } from '../publicTree.js'
import { kiemTraUserId } from '../userId.js'
import { ghiMarker, lyDoTuChoi } from './marker.js'
import { LINK_SEED, PHAN_HOI_SEED, SEED_VERSION, TRANG_FORM, TRANG_SEED } from './fixture.js'

export type BoChuyenDoiSeed = Pick<BoChuyenDoi, 'markdownToBlocks' | 'suaNoiDungUpdate' | 'taoTrangUpdate' | 'docDanhSachTrang'>

export interface SeedDeps {
  db: Db
  pool: pg.Pool
  bundle: BoChuyenDoiSeed
  userId: string
  email: string
  /** 64 hex chars → api key `nk:<userId>:<secret>`; null = no key (SSO only). */
  keySecret: string | null
  /** HARNESS_SEED_ALLOW=1 — first seed into an empty database. */
  allow: boolean
  log?: (s: string) => void
}

export class SeedTuChoi extends Error {}

const KEY_ID = 'harness-seed'
const KEY_LABEL = 'harness seed'

/**
 * Writes synthetic data straight into Postgres. MUST run while the server is
 * stopped: Hocuspocus keeps open docs in RAM and would persist them over these
 * rows. Idempotent by create-if-missing — never deletes, so a second run is a
 * no-op and page ids stay stable for scenarios and reviewers.
 */
export async function chaySeed(d: SeedDeps): Promise<{ seedVersion: string; trangTaoMoi: number; trangDaCo: number }> {
  const log = d.log ?? ((s: string) => console.log(s))
  if (!kiemTraUserId(d.userId)) throw new Error(`userId không hợp lệ: ${d.userId}`)
  if (d.keySecret !== null && !/^[0-9a-f]{64}$/.test(d.keySecret)) throw new Error('keySecret phải là 64 hex')

  const tuChoi = await lyDoTuChoi(d.pool, d.allow, d.userId)
  if (tuChoi !== null) throw new SeedTuChoi(tuChoi)

  const now = new Date()
  await d.db.upsertNguoiDung({ id: d.userId, email: d.email, role: 'user' }, now)

  if (d.keySecret !== null) {
    const hash = sha256Hex(d.keySecret)
    if (!(await d.db.hasApiKey(d.userId, hash))) {
      // `insertApiKey` has no ON CONFLICT and the PK is (username, id): a re-seed
      // with a different secret (next CI run on a reused DB) would crash, so the
      // stale row under our fixed id is replaced.
      await d.db.deleteApiKey(d.userId, KEY_ID)
      await d.db.insertApiKey(d.userId, KEY_ID, hash, KEY_LABEL, now)
    }
  }

  // Workspace meta — one Y.Doc kept locally; bundle returns diff updates.
  const tenWs = `${d.userId}/workspace`
  const ws = new Y.Doc()
  const wsCu = await d.db.fetchDocument(tenWs)
  if (wsCu !== null) Y.applyUpdate(ws, wsCu)
  const daCo = new Set(d.bundle.docDanhSachTrang(Y.encodeStateAsUpdate(ws)).map((p) => p.id))
  const tatCa: { meta: TrangMeta; blocks: () => unknown[] }[] = [
    ...TRANG_SEED.map((t, i) => ({
      meta: { id: t.id, title: t.title, order: i, createdAt: now.toISOString(), ...(t.icon ? { icon: t.icon } : {}), ...(t.parentId ? { parentId: t.parentId } : {}) },
      blocks: () => d.bundle.markdownToBlocks(t.markdown),
    })),
    {
      meta: { id: TRANG_FORM.id, title: TRANG_FORM.title, order: TRANG_SEED.length, createdAt: now.toISOString(), icon: '📝' },
      blocks: () => [
        ...d.bundle.markdownToBlocks(`# ${TRANG_FORM.title}\n\nĐiền giúp mình vài câu.`),
        ...TRANG_FORM.cauHoi.map((c) => ({ id: c.blockId, type: 'formQuestion', props: { data: JSON.stringify(c.data) } })),
      ],
    },
  ]
  let trangTaoMoi = 0
  let trangDaCo = 0
  for (const t of tatCa) {
    if (daCo.has(t.meta.id)) { trangDaCo += 1; continue }
    // Content written FIRST so `lienKet` (internal ?page= links, same scanner
    // as the agent route — agentApi.ts registerAgentRoutes) is known before the
    // workspace meta is built; a page doc that already exists (leftover from a
    // partial prior run) keeps `lienKet` empty rather than reopening its content.
    const tenTrang = `${d.userId}/page:${t.meta.id}`
    let lienKet: string[] = []
    if ((await d.db.fetchDocument(tenTrang)) === null) {
      const page = new Y.Doc()
      Y.applyUpdate(page, d.bundle.suaNoiDungUpdate(null, t.blocks(), 'replace'))
      lienKet = pageIdTrongDoc(page)
      await d.db.storeDocument(tenTrang, Y.encodeStateAsUpdate(page))
    }
    const meta = lienKet.length > 0 ? { ...t.meta, lienKet } : t.meta
    Y.applyUpdate(ws, d.bundle.taoTrangUpdate(Y.encodeStateAsUpdate(ws), meta))
    trangTaoMoi += 1
  }
  if (trangTaoMoi > 0) await d.db.storeDocument(tenWs, Y.encodeStateAsUpdate(ws))

  for (const l of LINK_SEED) {
    if ((await d.db.readPublicLinkBySlug(l.slug)) !== null) continue
    // `insertPublicLink` uses ON CONFLICT DO NOTHING against BOTH the slug PK
    // and the doc_name UNIQUE constraint; the slug is free (checked above) so a
    // `false` here means doc_name already belongs to a different slug — a
    // fixture/DB state the seed cannot repair silently.
    const inserted = await d.db.insertPublicLink(l.slug, `${d.userId}/page:${l.pageId}`, d.userId, l.title, null, l.cheDo)
    if (!inserted) throw new Error(`insertPublicLink không ghi được: slug=${l.slug} đã có doc_name khác trỏ tới ${d.userId}/page:${l.pageId}`)
  }

  const docForm = `${d.userId}/page:${TRANG_FORM.id}`
  // Same strip as the submit route: the snapshot stored with a response never carries answer/note.
  const cauHoi: CauHoiSnapshot[] = TRANG_FORM.cauHoi.map(({ blockId, data: { answer: _a, note: _n, ...snap } }) => {
    void _a; void _n
    return { blockId, ...snap }
  })
  for (const p of PHAN_HOI_SEED) {
    if ((await d.db.readPhanHoi(d.userId, docForm, p.id)) !== null) continue
    // `p.traLoi` is `Partial<Record<...>>` (an optional question may be left out)
    // — drop the absent keys rather than let `undefined` through to
    // `insertPhanHoi`'s `Record<string, string[]>`.
    const traLoi = Object.fromEntries(Object.entries(p.traLoi).filter((e): e is [string, string[]] => e[1] !== undefined))
    await d.db.insertPhanHoi({ id: p.id, docName: docForm, owner: d.userId, ten: p.ten, email: p.email, cauHoi, traLoi })
  }

  await ghiMarker(d.pool, SEED_VERSION)
  log(`[seed] user=${d.userId} trang mới=${trangTaoMoi} đã có=${trangDaCo} link=${LINK_SEED.length} phản hồi=${PHAN_HOI_SEED.length}`)
  return { seedVersion: SEED_VERSION, trangTaoMoi, trangDaCo }
}
