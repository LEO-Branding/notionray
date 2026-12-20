import pg from 'pg'
import { createDb } from './db.js'
import { ensureDom } from './domGia.js'
import { chaySeed, SeedTuChoi, type BoChuyenDoiSeed } from './seed/chaySeed.js'
import { EMAIL_SEED_MAC_DINH, USER_ID_MAC_DINH } from './seed/fixture.js'
import { lyDoTuChoi } from './seed/marker.js'
import { ghiFileSeedVersion } from './seed/versionFile.js'

// node server/dist/seed.js — run with the server STOPPED (see chaySeed.ts).
// Env: DATABASE_URL (required), HARNESS_SEED_USER_ID (default notion-review),
// HARNESS_SEED_EMAIL (default notion-review@example.com),
// HARNESS_SEED_KEY_SECRET (64 hex, optional), HARNESS_SEED_ALLOW=1 (first run),
// HARNESS_SEED_VERSION_FILE (optional — path to write the seedVersion to,
// e.g. for a CI step to `cat` into $GITHUB_ENV without parsing stdout).
// Last stdout line is ALSO the seedVersion (contracts/behaviour.md §1), kept
// for interactive/manual runs — verify.yml reads the file instead, since a
// stray trailing log line on stdout would silently corrupt `tail -n 1`.
const url = process.env.DATABASE_URL
if (!url) { console.error('[seed] thiếu DATABASE_URL'); process.exit(1) }

const pool = new pg.Pool({ connectionString: url })
const userId = process.env.HARNESS_SEED_USER_ID || USER_ID_MAC_DINH
const email = process.env.HARNESS_SEED_EMAIL || EMAIL_SEED_MAC_DINH
// Refuse BEFORE createDb: createDb runs the server's CREATE TABLE/ALTER TABLE
// migrations, and a refused seed must not have touched the target schema at
// all. `lyDoTuChoi` is the same guard chaySeed re-runs once db/bundle are
// ready (unit-tested in seed/marker.test.ts) — shared so this early exit is
// not a second hand-written copy of the refusal rule.
const tuChoiSom = await lyDoTuChoi(pool, process.env.HARNESS_SEED_ALLOW === '1', userId)
if (tuChoiSom !== null) {
  console.error(`[seed] ${tuChoiSom}`)
  await pool.end()
  process.exit(1)
}

ensureDom()
const bundle = (await import(new URL('../agent-bundle/chuyenDoi.mjs', import.meta.url).href)) as BoChuyenDoiSeed
const db = await createDb(url)
try {
  const r = await chaySeed({
    db, pool, bundle,
    userId,
    email,
    keySecret: process.env.HARNESS_SEED_KEY_SECRET || null,
    allow: process.env.HARNESS_SEED_ALLOW === '1',
  })
  console.log(r.seedVersion)
  await ghiFileSeedVersion(process.env.HARNESS_SEED_VERSION_FILE, r.seedVersion)
} catch (err) {
  console.error(err instanceof SeedTuChoi ? `[seed] ${err.message}` : err)
  process.exitCode = 1
} finally {
  await pool.end()
  await db.end()
}
