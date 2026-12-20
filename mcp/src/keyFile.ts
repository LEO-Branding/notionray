import { chmodSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { homedir } from 'node:os'
import path from 'node:path'

/** Where `login` stores the key and where the MCP reads it when env NOTION_AGENT_KEY is absent. */
export function duongDanKeyFile(env: NodeJS.ProcessEnv, home: string = homedir()): string {
  const tuEnv = env.NOTION_AGENT_KEY_FILE?.trim()
  return tuEnv !== undefined && tuEnv !== '' ? tuEnv : path.join(home, '.notionray', 'agent-key')
}

/** Key file of the pre-rename releases; still read so an existing login keeps working. */
function duongDanKeyFileCu(home: string): string {
  return path.join(home, '.notion-test', 'agent-key')
}

/** Reads the key the MCP should use when env NOTION_AGENT_KEY is absent: the
 *  default new-path file, else the legacy one. An explicit NOTION_AGENT_KEY_FILE
 *  is the user's own choice and never falls back. */
export function docKeyTuMay(env: NodeJS.ProcessEnv, home: string = homedir()): string | null {
  const key = docKeyFile(duongDanKeyFile(env, home))
  if (key !== null || env.NOTION_AGENT_KEY_FILE?.trim()) return key
  return docKeyFile(duongDanKeyFileCu(home))
}

/** A key file that exists but cannot be read. Node's own message does not
 *  always carry the path (EISDIR on Linux: "illegal operation on a directory,
 *  read"), and with the legacy fallback the caller cannot tell which file failed. */
export class LoiDocKeyFile extends Error {
  readonly code: string | undefined
  constructor(readonly duongDan: string, cause: unknown) {
    super(`${duongDan}: ${cause instanceof Error ? cause.message : String(cause)}`, { cause })
    this.name = 'LoiDocKeyFile'
    this.code = (cause as NodeJS.ErrnoException | null)?.code
  }
}

export function docKeyFile(duongDan: string): string | null {
  let raw: string
  try {
    raw = readFileSync(duongDan, 'utf8')
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw new LoiDocKeyFile(duongDan, e)
  }
  const key = raw.trim()
  return key === '' ? null : key
}

export function ghiKeyFile(duongDan: string, key: string): void {
  // mode is ignored on Windows (ACL model); on POSIX the key is private to the user.
  const dir = path.dirname(duongDan)
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  // POSIX open()/mkdir() only apply `mode` when creating — an already-existing
  // dir/file (re-login) keeps whatever looser mode it had.
  // chmodSync re-tightens unconditionally; no-op on Windows, throws nothing.
  chmodSync(dir, 0o700)
  // Write to a uniquely-named temp file (0600 from creation, same dir so the
  // rename below stays on one filesystem) then rename over the target. A
  // write-then-chmod straight to `duongDan` would leave a re-login's new key
  // sitting in a file that still carries the OLD (possibly loosened) mode for
  // the gap between those two calls; rename replaces the whole inode in one
  // step, so the target is never observable at anything but 0600.
  const tmp = path.join(dir, `agent-key.${process.pid}.${randomBytes(4).toString('hex')}.tmp`)
  try {
    writeFileSync(tmp, `${key.trim()}\n`, { mode: 0o600 })
    chmodSync(tmp, 0o600)
    renameSync(tmp, duongDan)
  } catch (e) {
    rmSync(tmp, { force: true })
    throw e
  }
}
