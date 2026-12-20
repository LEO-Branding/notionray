import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import pg from 'pg'
import { createDb, type Db } from '../db.js'
import { coDuLieuThat, docMarker, ghiMarker, lyDoTuChoi } from './marker.js'

const url = process.env.DATABASE_URL_TEST
describe.skipIf(!url)('marker (Postgres thật)', () => {
  let db: Db
  let pool: pg.Pool
  beforeAll(async () => {
    db = await createDb(url as string)
    pool = new pg.Pool({ connectionString: url })
  })
  afterAll(async () => { await pool.query('DROP TABLE IF EXISTS harness_seed'); await pool.end(); await db.end() })
  beforeEach(async () => {
    await (db as unknown as { _truncateForTest(): Promise<void> })._truncateForTest()
    await pool.query('DROP TABLE IF EXISTS harness_seed')
  })

  describe('docMarker / ghiMarker', () => {
    it('returns null before the marker table exists', async () => {
      expect(await docMarker(pool)).toBeNull()
    })

    it('ghiMarker creates the table and a re-write with the same version does not append a row', async () => {
      await ghiMarker(pool, 'v1')
      expect(await docMarker(pool)).toBe('v1')
      await ghiMarker(pool, 'v1')
      const n = await pool.query('SELECT count(*) AS n FROM harness_seed')
      expect(Number(n.rows[0].n)).toBe(1)
    })
  })

  describe('coDuLieuThat', () => {
    it('false on a freshly-truncated DB (documents and nguoi_dung both empty)', async () => {
      expect(await coDuLieuThat(pool, 'notion-review')).toBe(false)
    })

    it('true when documents has a row of another owner', async () => {
      await db.storeDocument('someone/workspace', new Uint8Array([1, 2, 3]))
      expect(await coDuLieuThat(pool, 'notion-review')).toBe(true)
    })

    it('true when nguoi_dung has a row, even with documents empty', async () => {
      await db.upsertNguoiDung({ id: 'real-user', email: 'real@example.com', role: 'user' }, new Date())
      expect(await coDuLieuThat(pool, 'notion-review')).toBe(true)
    })

    it('false when the only rows belong to the seed user (leftover from a run that died before ghiMarker)', async () => {
      await db.upsertNguoiDung({ id: 'notion-review', email: 'seed@example.com', role: 'user' }, new Date())
      await db.storeDocument('notion-review/workspace', new Uint8Array([1, 2, 3]))
      await db.storeDocument('notion-review/page:seed-1', new Uint8Array([1, 2, 3]))
      expect(await coDuLieuThat(pool, 'notion-review')).toBe(false)
    })

    it('true when the seed user exists next to a foreign document', async () => {
      await db.upsertNguoiDung({ id: 'notion-review', email: 'seed@example.com', role: 'user' }, new Date())
      await db.storeDocument('someone/workspace', new Uint8Array([1, 2, 3]))
      expect(await coDuLieuThat(pool, 'notion-review')).toBe(true)
    })

    it('a userId that is a prefix of another owner does not hide rows of that owner', async () => {
      await db.storeDocument('notion-review-2/workspace', new Uint8Array([1, 2, 3]))
      expect(await coDuLieuThat(pool, 'notion-review')).toBe(true)
    })

    it('an underscore in userId is matched literally, not as a LIKE wildcard', async () => {
      await db.storeDocument('seedXuser/workspace', new Uint8Array([1, 2, 3]))
      expect(await coDuLieuThat(pool, 'seed_user')).toBe(true)
      await (db as unknown as { _truncateForTest(): Promise<void> })._truncateForTest()
      await db.storeDocument('seed_user/workspace', new Uint8Array([1, 2, 3]))
      expect(await coDuLieuThat(pool, 'seed_user')).toBe(false)
    })
  })

  describe('lyDoTuChoi', () => {
    it('marker present → never refuses, regardless of allow', async () => {
      await ghiMarker(pool, 'v1')
      expect(await lyDoTuChoi(pool, false, 'notion-review')).toBeNull()
      expect(await lyDoTuChoi(pool, true, 'notion-review')).toBeNull()
    })

    it('no marker, allow=false → refuses even on an empty DB', async () => {
      expect(await lyDoTuChoi(pool, false, 'notion-review')).toMatch(/HARNESS_SEED_ALLOW/)
    })

    it('no marker, allow=true, DB empty → does not refuse (the CI fresh-DB path)', async () => {
      expect(await lyDoTuChoi(pool, true, 'notion-review')).toBeNull()
    })

    it('no marker, allow=true, DB has real rows → still refuses (cheap guard against a real DB missing only the marker)', async () => {
      await db.storeDocument('someone/workspace', new Uint8Array([1, 2, 3]))
      expect(await lyDoTuChoi(pool, true, 'notion-review')).toMatch(/dữ liệu/)
    })

    it('no marker, allow=true, only rows of the seed user itself → does not refuse (re-run after a run that died mid-way)', async () => {
      await db.upsertNguoiDung({ id: 'notion-review', email: 'seed@example.com', role: 'user' }, new Date())
      await db.storeDocument('notion-review/page:seed-1', new Uint8Array([1, 2, 3]))
      expect(await lyDoTuChoi(pool, true, 'notion-review')).toBeNull()
    })
  })

  // Every test above runs against a DB `createDb` already migrated (`beforeAll`),
  // so `docMarker`'s `42P01` catch is exercised, but `coDuLieuThat`'s never is —
  // and `coDuLieuThat`'s 42P01 branch is exactly the one the real CLI hits:
  // `server/src/seed.ts` calls `lyDoTuChoi` BEFORE `createDb`, on whatever state
  // the target DB is actually in. A bare DB (no tables at all)
  // proves that branch without throwing, independent of the migrated fixture.
  describe('trên DB TRẦN, chưa migrate (không bảng nào) — mô phỏng thứ tự thật của seed.ts: lyDoTuChoi TRƯỚC createDb', () => {
    const dbTran = `notion_test_tran_${process.pid}`
    let poolTran: pg.Pool

    beforeAll(async () => {
      // `pool` (ngoài describe cha) trỏ vào DB đã migrate — dùng nó làm kết nối
      // "admin" để CREATE/DROP DATABASE, vì CREATE DATABASE không chạy được khi
      // đang kết nối vào chính DB đó.
      await pool.query(`DROP DATABASE IF EXISTS ${dbTran}`)
      await pool.query(`CREATE DATABASE ${dbTran}`)
      const bareUrl = new URL(url as string)
      bareUrl.pathname = `/${dbTran}`
      poolTran = new pg.Pool({ connectionString: bareUrl.toString() })
    })
    afterAll(async () => {
      await poolTran.end()
      await pool.query(`DROP DATABASE IF EXISTS ${dbTran}`)
    })

    it('coDuLieuThat: false trên DB trần (documents/nguoi_dung chưa tồn tại), không ném lỗi', async () => {
      expect(await coDuLieuThat(poolTran, 'notion-review')).toBe(false)
    })

    it('lyDoTuChoi: không marker, allow=true, DB trần → không từ chối (nhánh CI seed lần đầu thật)', async () => {
      expect(await lyDoTuChoi(poolTran, true, 'notion-review')).toBeNull()
    })

    it('lyDoTuChoi: không marker, allow=false, DB trần → vẫn từ chối', async () => {
      expect(await lyDoTuChoi(poolTran, false, 'notion-review')).toMatch(/HARNESS_SEED_ALLOW/)
    })
  })
})
