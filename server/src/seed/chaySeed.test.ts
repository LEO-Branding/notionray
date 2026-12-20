import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import pg from 'pg'
import { createHash } from 'node:crypto'
import { createDb, type Db } from '../db.js'
import { ensureDom } from '../domGia.js'
import { trichCauHoiTuBytes } from '../formCauHoi.js'
import { chaySeed, SeedTuChoi, type BoChuyenDoiSeed } from './chaySeed.js'
import { docMarker } from './marker.js'
import { LINK_SEED, PHAN_HOI_SEED, SEED_VERSION, TRANG_FORM, TRANG_SEED } from './fixture.js'

const url = process.env.DATABASE_URL_TEST
describe.skipIf(!url)('chaySeed (Postgres thật)', () => {
  let db: Db
  let pool: pg.Pool
  let bundle: BoChuyenDoiSeed
  const user = 'notion-review'
  const email = 'seed-test@example.com'
  beforeAll(async () => {
    db = await createDb(url as string)
    pool = new pg.Pool({ connectionString: url })
    ensureDom()
    // Same source the agent routes are tested against (agentApi.test.ts:61-64) —
    // not the built bundle. server/tsconfig.json has rootDir src/, so the
    // cross-project import needs the same @ts-expect-error those tests carry;
    // without it `npm run typecheck --prefix server` (required check build-test) goes red.
    // @ts-expect-error — cross import server → app; see the long comment block in
    // `contract.test.ts` (nodenext ⇄ bundler: adding a `.js` suffix pulls the whole
    // app import tree into the server program).
    const mod = await import('../../../src/agent/chuyenDoiHeadless')
    bundle = mod as unknown as BoChuyenDoiSeed
  })
  afterAll(async () => { await pool.query('DROP TABLE IF EXISTS harness_seed'); await pool.end(); await db.end() })
  beforeEach(async () => {
    await (db as unknown as { _truncateForTest(): Promise<void> })._truncateForTest()
    await pool.query('DROP TABLE IF EXISTS harness_seed')
  })
  const dem = async (sql: string) => Number((await pool.query(sql)).rows[0].n)
  const deps = (over: Partial<Parameters<typeof chaySeed>[0]> = {}) =>
    ({ db, pool, bundle, userId: user, email, keySecret: 'a'.repeat(64), allow: true, log: () => {}, ...over })

  it('refuses an empty DB without marker and without HARNESS_SEED_ALLOW', async () => {
    await expect(chaySeed(deps({ allow: false }))).rejects.toBeInstanceOf(SeedTuChoi)
    // Also cover nguoi_dung/api_keys: a refactor that moves the marker check
    // below `upsertNguoiDung` would still pass a documents-only assertion.
    expect(await dem('SELECT count(*) AS n FROM documents')).toBe(0)
    expect(await dem('SELECT count(*) AS n FROM nguoi_dung')).toBe(0)
    expect(await dem('SELECT count(*) AS n FROM api_keys')).toBe(0)
  })

  it('HARNESS_SEED_ALLOW=1 on a DB with no marker but existing rows still refuses (cheap guard against a real DB missing only the marker)', async () => {
    await db.storeDocument('someone-real/workspace', new Uint8Array([9, 9, 9]))
    await expect(chaySeed(deps({ allow: true }))).rejects.toBeInstanceOf(SeedTuChoi)
    // The seed's own writes never started.
    expect(await db.fetchDocument(`${user}/page:seed-p01`)).toBeNull()
    expect(await dem(`SELECT count(*) AS n FROM nguoi_dung WHERE id = '${user}'`)).toBe(0)
  })

  it('first run with allow=true seeds everything and writes the marker', async () => {
    const r = await chaySeed(deps())
    expect(r.seedVersion).toBe(SEED_VERSION)
    expect((await pool.query('SELECT email FROM nguoi_dung WHERE id = $1', [user])).rows[0].email).toBe(email)
    expect(r.trangTaoMoi).toBe(TRANG_SEED.length + 1)
    expect(await docMarker(pool)).toBe(SEED_VERSION)
    expect(await dem('SELECT count(*) AS n FROM documents')).toBe(TRANG_SEED.length + 1 + 1) // pages + form + workspace
    expect(await dem('SELECT count(*) AS n FROM public_links')).toBe(LINK_SEED.length)
    expect(await dem('SELECT count(*) AS n FROM form_phan_hoi')).toBe(PHAN_HOI_SEED.length)
    expect(await dem(`SELECT count(*) AS n FROM nguoi_dung WHERE id = '${user}'`)).toBe(1)
    const hash = createHash('sha256').update('a'.repeat(64)).digest('hex')
    expect(await db.hasApiKey(user, hash)).toBe(true)
    const keys = await db.listApiKeys(user)
    expect(keys).toHaveLength(1)
    expect(keys[0].id).toBe('harness-seed')
    expect(keys[0].label).toBe('harness seed')
    const ws = await db.fetchDocument(`${user}/workspace`)
    const pages = bundle.docDanhSachTrang(ws as Uint8Array)
    expect(pages.map((p) => p.id).sort()).toEqual([...TRANG_SEED.map((p) => p.id), TRANG_FORM.id].sort())
    // Tree shape: seed-p02 is a child of the published seed-p01; seed-p10 is a
    // separate root (S04 relies on it NOT being under seed-p01).
    expect(pages.find((p) => p.id === 'seed-p02')?.parentId).toBe('seed-p01')
    expect(pages.find((p) => p.id === 'seed-p10')?.parentId).toBeUndefined()
    // lienKet: seed-p09 carries an internal `?page=seed-p02` link in its
    // fixture markdown — the workspace meta must record it (regression for the
    // "seed never writes lienKet" finding).
    expect(pages.find((p) => p.id === 'seed-p09')?.lienKet).toContain('seed-p02')
    const linkForm = await db.readPublicLinkBySlug('seed-form')
    expect(linkForm?.docName).toBe(`${user}/page:seed-form`)
    expect(linkForm?.cheDo).toBe('form')
    const linkTrang = await db.readPublicLinkBySlug('seed-trang-cong-khai')
    expect(linkTrang?.cheDo).toBe('trang')
    expect(linkTrang?.docName).toBe(`${user}/page:seed-p01`)
  })

  it('form page really carries the 3 formQuestion blocks the server can read', async () => {
    await chaySeed(deps())
    const bytes = await db.fetchDocument(`${user}/page:${TRANG_FORM.id}`)
    const cauHoi = trichCauHoiTuBytes(bytes as Uint8Array)
    expect(cauHoi.map((c) => c.blockId)).toEqual(TRANG_FORM.cauHoi.map((c) => c.blockId))
    expect(cauHoi[0].prompt).toBe('Họ tên của bạn?')
  })

  it('second run (marker present, allow=false) is idempotent: same seedVersion, same row counts, nothing recreated', async () => {
    await chaySeed(deps())
    const truoc = {
      docs: await dem('SELECT count(*) AS n FROM documents'),
      links: await dem('SELECT count(*) AS n FROM public_links'),
      ph: await dem('SELECT count(*) AS n FROM form_phan_hoi'),
      keys: await dem('SELECT count(*) AS n FROM api_keys'),
    }
    const r = await chaySeed(deps({ allow: false }))
    expect(r.seedVersion).toBe(SEED_VERSION)
    expect(r.trangTaoMoi).toBe(0)
    expect(r.trangDaCo).toBe(TRANG_SEED.length + 1)
    expect({
      docs: await dem('SELECT count(*) AS n FROM documents'),
      links: await dem('SELECT count(*) AS n FROM public_links'),
      ph: await dem('SELECT count(*) AS n FROM form_phan_hoi'),
      keys: await dem('SELECT count(*) AS n FROM api_keys'),
    }).toEqual(truoc)
    expect(await dem('SELECT count(*) AS n FROM harness_seed')).toBe(1)
  })

  it('second run leaves an already-seeded page doc byte-for-byte untouched and does not disturb a foreign row (row counts alone would miss a silent overwrite)', async () => {
    await chaySeed(deps())
    const tenTrang = `${user}/page:seed-p01`
    const modified = new TextEncoder().encode('modified-bytes-not-a-real-ydoc-update')
    await db.storeDocument(tenTrang, modified)
    const tenNgoaiLai = 'other/page:x'
    const ngoaiLai = new TextEncoder().encode('foreign-row-must-survive-a-reseed')
    await db.storeDocument(tenNgoaiLai, ngoaiLai)

    await chaySeed(deps({ allow: false }))

    expect(await db.fetchDocument(tenTrang)).toEqual(modified)
    expect(await db.fetchDocument(tenNgoaiLai)).toEqual(ngoaiLai)
  })

  it('keySecret null → no api key row; everything else seeded', async () => {
    await chaySeed(deps({ keySecret: null }))
    expect(await dem('SELECT count(*) AS n FROM api_keys')).toBe(0)
    expect(await dem('SELECT count(*) AS n FROM public_links')).toBe(2)
  })

  it('throws when insertPublicLink silently no-ops (doc_name UNIQUE conflict under a different slug)', async () => {
    // Pre-existing link on a DIFFERENT slug pointing at the same doc_name the
    // seed fixture wants for seed-p01. readPublicLinkBySlug('seed-trang-cong-khai')
    // is null (that slug is free) so chaySeed attempts the insert; Postgres'
    // ON CONFLICT DO NOTHING on the doc_name UNIQUE constraint then returns 0 rows.
    await db.insertPublicLink('slug-khac', `${user}/page:seed-p01`, user, 'Khác', null, 'trang')
    await expect(chaySeed(deps())).rejects.toThrow(/insertPublicLink/)
  })

  it('rejects a userId that is not a valid user id', async () => {
    await expect(chaySeed(deps({ userId: 'a/b' }))).rejects.toThrow(/userId/)
  })

  it('re-seeding with a different keySecret on a reused DB replaces the row, not appends (the only delete path)', async () => {
    await chaySeed(deps({ keySecret: 'a'.repeat(64) }))
    await chaySeed(deps({ keySecret: 'b'.repeat(64), allow: false }))
    expect(await dem('SELECT count(*) AS n FROM api_keys')).toBe(1)
    const hashA = createHash('sha256').update('a'.repeat(64)).digest('hex')
    const hashB = createHash('sha256').update('b'.repeat(64)).digest('hex')
    expect(await db.hasApiKey(user, hashB)).toBe(true)
    expect(await db.hasApiKey(user, hashA)).toBe(false)
    const keys = await db.listApiKeys(user)
    expect(keys).toHaveLength(1)
    expect(keys[0].id).toBe('harness-seed')
  })
})
