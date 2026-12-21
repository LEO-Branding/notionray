import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import type { SensorContext } from '../types.js'
import { WORKSPACES, dependencyAuditSensor, parseNpmAuditCounts } from './dependency-audit.js'

const FIXTURE_SACH = JSON.stringify({
  auditReportVersion: 2,
  vulnerabilities: {},
  metadata: { vulnerabilities: { info: 0, low: 0, moderate: 0, high: 0, critical: 0 } },
})
const FIXTURE_CO_VULN = JSON.stringify({
  auditReportVersion: 2,
  vulnerabilities: { x: {} },
  metadata: { vulnerabilities: { info: 0, low: 2, moderate: 1, high: 1, critical: 0 } },
})

function ctxVoi(stdout: string, stderr = '', exitCode = 0): SensorContext {
  return {
    repoRoot: '.',
    runCommand: async () => ({ exitCode, stdout, stderr }),
    changedFiles: async () => [],
  }
}

describe('parseNpmAuditCounts', () => {
  it('đọc đúng 5 số đếm', () => {
    expect(parseNpmAuditCounts(FIXTURE_CO_VULN)).toEqual({ info: 0, low: 2, moderate: 1, high: 1, critical: 0 })
  })
  it('stdout rác → error, không throw', () => {
    expect(parseNpmAuditCounts('khong phai json')).toHaveProperty('error')
  })
  it('JSON thiếu metadata.vulnerabilities (shape đổi) → error nêu rõ', () => {
    const r = parseNpmAuditCounts('{"metadata":{}}')
    expect('error' in r && r.error).toMatch(/shape/)
  })
  it('số đếm sai kiểu → error (không im lặng coi như 0)', () => {
    const r = parseNpmAuditCounts('{"metadata":{"vulnerabilities":{"info":0,"low":0,"moderate":0,"high":"1","critical":0}}}')
    expect(r).toHaveProperty('error')
  })
})

describe('dependencyAuditSensor', () => {
  it('0 lỗ hổng → pass, summary có đủ số đếm', async () => {
    const out = await dependencyAuditSensor().run(ctxVoi(FIXTURE_SACH))
    expect(out.status).toBe('pass')
    expect(out.summary).toContain('critical=0')
  })
  it('high > 0 → fail (npm audit exit != 0 khi có vuln — KHÔNG dùng exitCode làm tín hiệu lỗi)', async () => {
    const out = await dependencyAuditSensor().run(ctxVoi(FIXTURE_CO_VULN, '', 1))
    expect(out.status).toBe('fail')
    expect(out.summary).toContain('high=1')
  })
  it('moderate/low > 0 nhưng high+critical = 0 → vẫn pass (ngưỡng chặn là high)', async () => {
    const chiModerate = FIXTURE_CO_VULN.replace('"high":1', '"high":0')
    const out = await dependencyAuditSensor().run(ctxVoi(chiModerate, '', 1))
    expect(out.status).toBe('pass')
  })
  // ciMode truyền tường minh ở hai test dưới: mặc định đọc process.env.CI, mà
  // chính suite này chạy trên CI — để mặc định thì test đổi kết quả theo môi
  // trường chạy, đúng loại test không khóa được gì.
  it('offline NGOÀI CI → skipped kèm lý do', async () => {
    const out = await dependencyAuditSensor({ ciMode: false }).run(
      ctxVoi('', 'npm error network request failed, reason: getaddrinfo ENOTFOUND registry.npmjs.org', 1),
    )
    expect(out.status).toBe('skipped')
    expect(out.summary).toContain('registry')
  })
  it('offline TRÊN CI → fail, không được skipped (skipped tính như pass ở buildReport)', async () => {
    const out = await dependencyAuditSensor({ ciMode: true }).run(
      ctxVoi('', 'npm error network request failed, reason: getaddrinfo ENOTFOUND registry.npmjs.org', 1),
    )
    expect(out.status).toBe('fail')
    expect(out.summary).toContain('CI')
  })
  it('stdout không parse được mà KHÔNG phải offline → fail (shape đổi thì phải biết)', async () => {
    const out = await dependencyAuditSensor().run(ctxVoi('<html>proxy error</html>', '', 1))
    expect(out.status).toBe('fail')
  })
  it('critical > 0, high = 0 → fail (khóa nhánh critical-only của phép cộng đối xứng)', async () => {
    const chiCritical = FIXTURE_CO_VULN.replace('"high":1', '"high":0').replace('"critical":0', '"critical":1')
    const out = await dependencyAuditSensor().run(ctxVoi(chiCritical, '', 1))
    expect(out.status).toBe('fail')
    expect(out.summary).toContain('critical=1')
  })

  /** Fake ctx trả stdout/stderr KHÁC NHAU theo cwd của từng lượt. */
  function ctxTheoCwd(
    map: Record<string, { stdout: string; stderr?: string; exitCode?: number }>,
  ): SensorContext {
    return {
      repoRoot: '.',
      runCommand: async (_cmd, _args, opts) => {
        const r = map[opts?.cwd ?? '.'] ?? { stdout: '', stderr: '', exitCode: 0 }
        return { exitCode: r.exitCode ?? 0, stdout: r.stdout, stderr: r.stderr ?? '' }
      },
      changedFiles: async () => [],
    }
  }

  it('server/ có high → fail, kể cả khi gốc sạch (gate hết mù với phần phơi ra Internet)', async () => {
    const out = await dependencyAuditSensor().run(
      ctxTheoCwd({ '.': { stdout: FIXTURE_SACH }, server: { stdout: FIXTURE_CO_VULN, exitCode: 1 } }),
    )
    expect(out.status).toBe('fail')
    expect(out.summary).toContain('server')
    expect(out.summary).toContain('high=1')
  })

  it('gốc pass + server offline NGOÀI CI → skipped, KHÔNG pass (pass nghĩa là đã quét đủ cả bốn)', async () => {
    const out = await dependencyAuditSensor({ ciMode: false }).run(
      ctxTheoCwd({
        '.': { stdout: FIXTURE_SACH },
        server: { stdout: '', stderr: 'getaddrinfo ENOTFOUND registry.npmjs.org', exitCode: 1 },
        mcp: { stdout: FIXTURE_SACH },
        mobile: { stdout: FIXTURE_SACH },
      }),
    )
    expect(out.status).toBe('skipped')
  })

  it('gốc pass + server offline TRÊN CI → fail', async () => {
    const out = await dependencyAuditSensor({ ciMode: true }).run(
      ctxTheoCwd({
        '.': { stdout: FIXTURE_SACH },
        server: { stdout: '', stderr: 'getaddrinfo ENOTFOUND registry.npmjs.org', exitCode: 1 },
        mcp: { stdout: FIXTURE_SACH },
        mobile: { stdout: FIXTURE_SACH },
      }),
    )
    expect(out.status).toBe('fail')
  })

  it('bốn lượt chạy đúng: gốc, server/, mcp/ và mobile/ với --omit=dev (chống "phủ giả": nhiều lượt cùng quét gốc)', async () => {
    // Không có ca này thì một lần refactor vô ý biến các lượt thành nhiều lần quét
    // gốc và mọi thứ vẫn xanh — đúng kiểu mù mà PR này sinh ra để chữa.
    const goi: { args: string[]; cwd: string | undefined }[] = []
    const ctx: SensorContext = {
      repoRoot: '.',
      runCommand: async (_cmd, args, opts) => {
        goi.push({ args, cwd: opts?.cwd })
        return { exitCode: 0, stdout: FIXTURE_SACH, stderr: '' }
      },
      changedFiles: async () => [],
    }
    await dependencyAuditSensor().run(ctx)
    expect(goi).toEqual([
      { args: ['audit', '--json'], cwd: undefined },
      { args: ['audit', '--json', '--omit=dev'], cwd: 'server' },
      { args: ['audit', '--json', '--omit=dev'], cwd: 'mcp' },
      { args: ['audit', '--json', '--omit=dev'], cwd: 'mobile' },
    ])
  })
})

// WORKSPACES phải là toàn bộ lockfile của repo (gốc, server, mcp, mobile).
// Nếu ai đó thêm một package con mới (lockfile mới) mà quên khai vào
// WORKSPACES trong dependency-audit.ts, gate sẽ âm thầm không quét nó — test
// này glob toàn repo để bắt đúng ca đó.
describe('WORKSPACES khớp với danh sách lockfile thật của repo (chống drift)', () => {
  it('mọi package-lock.json trong repo (trừ node_modules) đều được WORKSPACES khai báo', () => {
    const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..')
    const timThay: string[] = []
    const duyet = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.name === 'node_modules' || entry.name === '.git') continue
        const full = path.join(dir, entry.name)
        if (entry.isDirectory()) {
          duyet(full)
        } else if (entry.name === 'package-lock.json') {
          timThay.push(path.relative(repoRoot, dir).split(path.sep).join('/'))
        }
      }
    }
    duyet(repoRoot)

    // WORKSPACES.cwd undefined = gốc repo → chuẩn hoá về '' để so sánh cùng kiểu
    // với path.relative(repoRoot, repoRoot) === ''.
    const khaiBao = WORKSPACES.map((ws) => ws.cwd ?? '').sort()
    const thucTe = timThay.sort()

    expect(thucTe).toEqual(khaiBao)
  })
})
