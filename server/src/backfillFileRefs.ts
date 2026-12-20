// node server/dist/backfillFileRefs.js
//
// One-shot after deploying the file store: hash the files that predate the
// `sha256` column and seed `file_refs` from every page's blocks, so the
// first GC run starts incremental. Safe to run while the server is up —
// see `backfill/chayBackfill.ts` for why. Env: DATABASE_URL (required).
import { createDb } from './db.js'
import { ensureDom } from './domGia.js'
import { kiemBundle } from './agentApi.js'
import { chayBackfill } from './backfill/chayBackfill.js'

const url = process.env.DATABASE_URL
if (!url) { console.error('[backfill] thiếu DATABASE_URL'); process.exit(1) }

ensureDom()
const bundle = kiemBundle(await import(new URL('../agent-bundle/chuyenDoi.mjs', import.meta.url).href))
const db = await createDb(url)
try {
  const kq = await chayBackfill(db, bundle, console.log)
  console.log(JSON.stringify(kq))
} catch (e) {
  console.error('[backfill] lỗi:', e)
  process.exitCode = 1
} finally {
  await db.end()
}
