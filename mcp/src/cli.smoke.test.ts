// `laEntry(...)` dispatch glue in index.ts (argv/env wiring, the
// EACCES-class branch on the key file) has no coverage — everything below it
// is tested via DI, but the wiring itself only runs when the built binary is
// actually spawned. This test does exactly that against `dist/index.js`.
//
// Requires a build: `cd mcp && npm run build` (CI's `verify` job builds
// before running tests; locally the suite below is skipped with a message if
// `dist/index.js` is missing rather than building it itself mid-test-run).
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, describe, expect, it } from 'vitest'

const DIST = fileURLToPath(new URL('../dist/index.js', import.meta.url))
const DIST_EXISTS = existsSync(DIST)

/** Strip every NOTION_AGENT_* var inherited from the dev/CI shell so a real
 *  key sitting in the outer environment can't make a case pass by accident. */
function envSach(over: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const env = { ...process.env, ...over }
  for (const k of ['NOTION_AGENT_KEY', 'NOTION_AGENT_KEY_FILE', 'NOTION_AGENT_URL'] as const) {
    if (!(k in over)) delete env[k]
  }
  return env
}

function chay(env: NodeJS.ProcessEnv): { status: number | null; stdout: string; stderr: string } {
  const r = spawnSync(process.execPath, [DIST], { env, encoding: 'utf8', timeout: 10_000 })
  return { status: r.status, stdout: r.stdout, stderr: r.stderr }
}

describe.skipIf(!DIST_EXISTS)('cli dispatch smoke (spawns dist/index.js — chưa build thì skip, xem docblock đầu file)', () => {
  const dirs: string[] = []
  afterAll(() => { for (const d of dirs) rmSync(d, { recursive: true, force: true }) })

  it('không có key ở đâu cả (env rỗng + NOTION_AGENT_KEY_FILE trỏ đường không tồn tại + HOME trỏ thư mục rỗng) → thoát 1, stderr nêu lệnh login', () => {
    const home = mkdtempSync(join(tmpdir(), 'nt-mcp-smoke-home-'))
    dirs.push(home)
    const r = chay(envSach({
      NOTION_AGENT_KEY: '',
      NOTION_AGENT_KEY_FILE: join(home, 'khong-ton-tai', 'agent-key'),
      // `duongDanKeyFile` falls back to `homedir()` when NOTION_AGENT_KEY_FILE
      // is absent; it's set explicitly above so this isn't load-bearing for
      // this case, but pointed at the same empty dir for belt-and-suspenders
      // (`homedir()` reads USERPROFILE on win32, HOME elsewhere).
      HOME: home,
      USERPROFILE: home,
    }))
    expect(r.status).toBe(1)
    expect(r.stderr).toContain('login')
  })

  it('NOTION_AGENT_KEY_FILE trỏ vào một thư mục (đọc ném EISDIR — bản portable của EACCES) → thoát 1, stderr nêu đường dẫn', () => {
    const nhuTep = mkdtempSync(join(tmpdir(), 'nt-mcp-smoke-dir-'))
    dirs.push(nhuTep)
    const r = chay(envSach({
      NOTION_AGENT_KEY: '',
      NOTION_AGENT_KEY_FILE: nhuTep,
    }))
    expect(r.status).toBe(1)
    expect(r.stderr).toContain(nhuTep)
  })

  it('NOTION_AGENT_KEY hợp lệ + NOTION_AGENT_URL không phải https → thoát 1 với lỗi URL, chứng minh env thắng file key', () => {
    const r = chay(envSach({
      NOTION_AGENT_KEY: 'nk:leo:0123456789abcdef',
      NOTION_AGENT_URL: 'http://example.com',
    }))
    expect(r.status).toBe(1)
    expect(r.stderr).toContain('https')
    // Nếu đường vòng file key được đi vào thay vì đường env, lỗi sẽ là
    // HUONG_DAN_LAY_KEY ("Chưa có key…") chứ không phải lỗi URL — loại trừ
    // nhầm lẫn đó bằng một câu phủ định.
    expect(r.stderr).not.toContain('Chưa có key')
  })
})

// Same rule as the `e2e` sensor: a missing prerequisite may skip locally but
// must never turn into a silent green on CI — `verify.yml` builds `mcp/dist`
// before the tests, and if that step disappears this is what says so.
describe.skipIf(DIST_EXISTS)('cli dispatch smoke — dist/index.js chưa build', () => {
  it.skipIf(!process.env.CI)('CI phải build mcp/dist trước khi chạy test (npm run build --prefix mcp)', () => {
    throw new Error(`thiếu ${DIST} — verify.yml phải chạy 'npm run build --prefix mcp' trước vitest`)
  })
})
