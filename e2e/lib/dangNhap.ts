import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import path from 'node:path'
import type { Page } from '@playwright/test'
import { envChoTaoKey, keyTuStdout } from './keyCli'

export const SYNC_KEY = 'notion-test:sync'
export const NGUOI_DUNG_KEY = 'notion-test:nguoi-dung'

export function seedUserId(): string { return process.env.HARNESS_SEED_USER_ID || 'notion-review' }

export function seedEmail(): string { return process.env.HARNESS_SEED_EMAIL || 'notion-review@example.com' }

export function seedApiKey(): string {
  const secret = process.env.HARNESS_SEED_KEY_SECRET
  if (!secret) throw new Error('e2e: thiếu HARNESS_SEED_KEY_SECRET — seed phải chạy với cùng secret (verify.yml)')
  return `nk:${seedUserId()}:${secret}`
}

/** Key id the seed writes (server/src/seed/chaySeed.ts KEY_ID); the default `apiKeyId` of `datKey`. */
export const SEED_KEY_ID = 'harness-seed'

/** Same trick as two-tabs.spec.ts: write the sync settings, reload so the app picks them up. */
export async function datKey(page: Page, apiKey: string, deviceId: string, apiKeyId: string | null = SEED_KEY_ID): Promise<void> {
  await page.goto('/')
  await page.evaluate(
    ([k, v]) => localStorage.setItem(k, v),
    [SYNC_KEY, JSON.stringify({ apiKey, apiKeyId, deviceId, deviceLabel: deviceId })] as const,
  )
  await page.reload()
}

/**
 * The SSO exchange writes the key and reloads (`location.replace`) in the same task, so a caller that
 * has just seen the key can still land its `page.evaluate` on the document being torn down ("Execution context
 * was destroyed"). Retry after the reload's `load`: localStorage survives it, so the second read is the same key.
 */
export async function docSyncSettings(page: Page): Promise<{ apiKey?: string; apiKeyId?: string } | null> {
  for (let lan = 1; ; lan++) {
    try {
      const raw = await page.evaluate((k) => localStorage.getItem(k), SYNC_KEY)
      return raw === null ? null : (JSON.parse(raw) as { apiKey?: string; apiKeyId?: string })
    } catch (e) {
      if (lan >= 3 || !/Execution context was destroyed/.test(String(e))) throw e
      await page.waitForLoadState('load')
    }
  }
}

const ADMIN_SUB = 'notion-review-admin'
// e2e chạy workers: 1 và CLI không áp trần 20 key/user, nên một key admin cho cả tiến trình.
let keyAdmin: string | undefined

/** Runs the compiled taoKey CLI against the e2e stack's database; the key is printed on stdout. */
export function taoKeyCli(o: { sub: string; email: string; admin: boolean }): string {
  const cli = path.join(process.cwd(), 'server/dist/cli/taoKey.js')
  if (!existsSync(cli)) throw new Error(`e2e: không thấy ${cli} — chạy từ gốc repo sau npm run build --prefix server`)
  const args = [cli, '--user', o.sub, '--email', o.email, ...(o.admin ? ['--admin'] : [])]
  try {
    // A sync spawn blocks the worker, so Playwright's own timeout cannot fire on an unreachable database.
    const out = execFileSync(process.execPath, args, {
      env: envChoTaoKey(process.env),
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: 60_000,
      killSignal: 'SIGKILL',
    })
    return keyTuStdout(out, o.sub)
  } catch (e) {
    const stderr = (e as { stderr?: unknown }).stderr
    if (typeof stderr === 'string' && stderr !== '') throw new Error(`e2e: taoKey thoát lỗi: ${stderr.trim()}`)
    throw e
  }
}

/** Admin key from the taoKey CLI (`/api/agent/*` is admin-only), stored in the page's sync settings. */
export async function dangNhapAdmin(page: Page): Promise<string> {
  const key = layKeyAdmin()
  await datKey(page, key, 'e2e-admin', null)
  return key
}

/** The shared admin key without a page, for specs that only call `/api/agent/*` (see `datGiongLocalE2E`). */
export function layKeyAdmin(): string {
  keyAdmin ??= taoKeyCli({ sub: ADMIN_SUB, email: 'admin@example.com', admin: true })
  return keyAdmin
}

/**
 * Ordinary `user` key from the CLI, optionally reopening `returnTo` (e.g. `/dubbing`). The `sub` is random per call:
 * the preview stack's DB persists between runs and the daily dub cap is per user, so a fixed sub would block a rerun within 24 h.
 */
export async function dangNhapUser(page: Page, returnTo?: string): Promise<string> {
  const sub = `notion-review-user-${randomBytes(6).toString('hex')}`
  const key = taoKeyCli({ sub, email: `${sub}@example.com`, admin: false })
  await datKey(page, key, `e2e-${sub}`, null)
  if (returnTo) await page.goto(returnTo)
  return key
}
