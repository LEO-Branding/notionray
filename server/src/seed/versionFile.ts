import { writeFile } from 'node:fs/promises'

/**
 * Writes `seedVersion` to `path`, or does nothing when `path` is undefined
 * (`HARNESS_SEED_VERSION_FILE` not set — interactive/manual runs read the last
 * stdout line instead, see seed.ts). Extracted out of seed.ts so the write is
 * unit-testable without spawning the CLI — in particular that a
 * stale file left over from a previous run is fully OVERWRITTEN, not appended
 * to: `verify.yml`'s bash step relies on `set -e` to stop `node
 * server/dist/seed.js` failing from ever reaching the `cat` of this file, but
 * nothing there turns red if someone drops the `set -e` (or adds `|| true`).
 */
export async function ghiFileSeedVersion(path: string | undefined, seedVersion: string): Promise<void> {
  if (path === undefined) return
  await writeFile(path, seedVersion, 'utf8')
}
