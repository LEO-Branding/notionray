import type pg from 'pg'

/**
 * contracts/behaviour.md §1 — the marker is the proof that a database was
 * created by seed and never held real data. Only seed creates the table; the
 * server boot (createDb) must never touch it, or production would look seedable.
 */
export async function docMarker(pool: pg.Pool): Promise<string | null> {
  try {
    const r = await pool.query<{ seed_version: string }>(
      'SELECT seed_version FROM harness_seed ORDER BY seeded_at DESC LIMIT 1',
    )
    return r.rows[0]?.seed_version ?? null
  } catch (err) {
    if ((err as { code?: string }).code === '42P01') return null // undefined_table
    throw err
  }
}

/** One row per seedVersion — a re-run with the same version must not add rows (contract §1 "same data"). */
export async function ghiMarker(pool: pg.Pool, seedVersion: string): Promise<void> {
  await pool.query('CREATE TABLE IF NOT EXISTS harness_seed (seed_version text NOT NULL, seeded_at timestamptz NOT NULL DEFAULT now())')
  await pool.query(
    'INSERT INTO harness_seed (seed_version) SELECT $1 WHERE NOT EXISTS (SELECT 1 FROM harness_seed WHERE seed_version = $1)',
    [seedVersion],
  )
}

/**
 * Cheap guard for `HARNESS_SEED_ALLOW=1` on a DB that has no marker: a marker
 * missing does not by itself prove the DB is empty (e.g. `harness_seed` was
 * dropped by hand, or ALLOW=1 was set against a real DB by mistake). Only rows
 * that do NOT belong to `userId` count: `ghiMarker` is the LAST step of
 * `chaySeed`, so a run that dies mid-way (OOM under the preview unit's
 * --max-old-space-size, Postgres gone, a throw in chaySeed) leaves the seed
 * user's own rows behind with no marker — and the preview unit re-runs the
 * seed on every restart, which must resume, not refuse forever. `false` when
 * `documents`/`nguoi_dung` do not exist yet — an unmigrated DB cannot hold
 * real data either, same reasoning as `docMarker`'s 42P01 catch.
 */
export async function coDuLieuThat(pool: pg.Pool, userId: string): Promise<boolean> {
  try {
    // `name` is `<owner>/<kind>…`; the trailing `/` keeps `notion-review-2/…`
    // out of `notion-review`'s prefix. `_` is a LIKE wildcard and a legal
    // userId character (kiemTraUserId), so escape it — `a_b/%` must not also
    // swallow `aXb/…`.
    const mau = `${userId.replace(/[\\%_]/g, '\\$&')}/%`
    const r = await pool.query<{ n: string }>(
      'SELECT (SELECT count(*) FROM documents WHERE name NOT LIKE $1) + (SELECT count(*) FROM nguoi_dung WHERE id <> $2) AS n',
      [mau, userId],
    )
    return Number(r.rows[0]?.n ?? 0) > 0
  } catch (err) {
    if ((err as { code?: string }).code === '42P01') return false // undefined_table
    throw err
  }
}

/**
 * Single source for "should this run refuse to seed", shared by the CLI's
 * pre-`createDb` early exit (server/src/seed.ts) and `chaySeed`'s own check —
 * extracted so the CLI guard is unit-testable without spawning a process.
 * Returns the refusal message, or null to proceed.
 */
export async function lyDoTuChoi(pool: pg.Pool, allow: boolean, userId: string): Promise<string | null> {
  const marker = await docMarker(pool)
  if (marker !== null) return null
  if (!allow) {
    return 'Từ chối seed: DB không có bảng harness_seed (không do seed tạo) và HARNESS_SEED_ALLOW không phải 1. ' +
      'Đây có thể là DB thật — contracts/behaviour.md §1.'
  }
  if (await coDuLieuThat(pool, userId)) {
    return 'Từ chối seed: DB không có seed marker nhưng documents/nguoi_dung đã có dữ liệu của user khác dù HARNESS_SEED_ALLOW=1 — ' +
      'có thể là DB thật thiếu marker, không phải DB rỗng. contracts/behaviour.md §1.'
  }
  return null
}
