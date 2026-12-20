import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { docKeyFile, docKeyTuMay, duongDanKeyFile, ghiKeyFile } from './keyFile.js'

let dir: string
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'nt-mcp-key-')) })
afterEach(() => rmSync(dir, { recursive: true, force: true }))

describe('duongDanKeyFile', () => {
  it('defaults to <home>/.notionray/agent-key and honours NOTION_AGENT_KEY_FILE', () => {
    expect(duongDanKeyFile({}, '/h')).toBe(join('/h', '.notionray', 'agent-key'))
    expect(duongDanKeyFile({ NOTION_AGENT_KEY_FILE: '/x/k' }, '/h')).toBe('/x/k')
  })
})

describe('docKeyTuMay', () => {
  it('only the legacy ~/.notion-test/agent-key exists → still read', () => {
    ghiKeyFile(join(dir, '.notion-test', 'agent-key'), 'nk:old:1')
    expect(docKeyTuMay({}, dir)).toBe('nk:old:1')
  })
  it('both exist → the new file wins', () => {
    ghiKeyFile(join(dir, '.notion-test', 'agent-key'), 'nk:old:1')
    ghiKeyFile(join(dir, '.notionray', 'agent-key'), 'nk:new:2')
    expect(docKeyTuMay({}, dir)).toBe('nk:new:2')
  })
  it('neither exists → null; an explicit NOTION_AGENT_KEY_FILE never falls back to the legacy file', () => {
    expect(docKeyTuMay({}, dir)).toBeNull()
    ghiKeyFile(join(dir, '.notion-test', 'agent-key'), 'nk:old:1')
    expect(docKeyTuMay({ NOTION_AGENT_KEY_FILE: join(dir, 'khong-co') }, dir)).toBeNull()
  })
})

describe('docKeyFile / ghiKeyFile', () => {
  it('missing file → null; written file round-trips trimmed; permissions are private on POSIX', () => {
    const p = join(dir, 'sub', 'agent-key')
    expect(docKeyFile(p)).toBeNull()
    ghiKeyFile(p, 'nk:leo:abc')
    expect(readFileSync(p, 'utf8')).toBe('nk:leo:abc\n')
    expect(docKeyFile(p)).toBe('nk:leo:abc')
    if (process.platform !== 'win32') {
      expect(statSync(p).mode & 0o777).toBe(0o600)
      expect(statSync(join(dir, 'sub')).mode & 0o777).toBe(0o700)
    }
  })
  it('unreadable path (a directory) → throws an error naming that path, on every platform', () => {
    const p = join(dir, 'la-thu-muc')
    mkdirSync(p)
    expect(() => docKeyFile(p)).toThrow(p)
  })
  it('legacy fallback: an unreadable legacy file is named in the error, not the new path', () => {
    const cu = join(dir, '.notion-test', 'agent-key')
    mkdirSync(cu, { recursive: true })
    expect(() => docKeyTuMay({}, dir)).toThrow(cu)
  })
  it('empty or whitespace-only file → null', () => {
    const p = join(dir, 'agent-key')
    ghiKeyFile(p, '   ')
    expect(docKeyFile(p)).toBeNull()
  })
  it('rewriting an existing file re-tightens permissions (atomic rename replaces the old inode, not open()-on-create)', () => {
    const p = join(dir, 'agent-key')
    writeFileSync(p, 'old\n', { mode: 0o644 })
    ghiKeyFile(p, 'nk:leo:abc')
    expect(readFileSync(p, 'utf8')).toBe('nk:leo:abc\n')
    if (process.platform !== 'win32') {
      expect(statSync(p).mode & 0o777).toBe(0o600)
    }
  })
  // Write-then-chmod on the final path leaves the new key sitting
  // in a loosened-mode file for a moment if the old file had one. Writing a
  // temp file (0600 from creation) then renaming over the target closes that
  // window — the target either has the old content or the new one, never a
  // world-readable in-between.
  it('writes via a temp file, no leftover *.tmp after a successful write', () => {
    const p = join(dir, 'agent-key')
    ghiKeyFile(p, 'nk:leo:abc')
    const soTep = readdirSync(dir)
    expect(soTep).toEqual(['agent-key'])
  })
  it('rename failing mid-write cleans up the temp file and propagates the error', () => {
    // Point the target AT an existing directory so writeFileSync(tmp, …)
    // succeeds (creating the real temp file) but renameSync(tmp, duongDan)
    // fails (can't rename a file onto a directory) — a real, unmocked way to
    // exercise the cleanup-on-throw path.
    const p = join(dir, 'agent-key')
    mkdirSync(p)
    expect(() => ghiKeyFile(p, 'nk:leo:abc')).toThrow()
    const conLai = readdirSync(dir)
    expect(conLai).toEqual(['agent-key'])
    expect(conLai.some((f) => f.includes('.tmp'))).toBe(false)
  })
})
