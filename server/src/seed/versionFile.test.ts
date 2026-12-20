import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ghiFileSeedVersion } from './versionFile.js'

describe('ghiFileSeedVersion', () => {
  let dir: string
  let file: string
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'seed-version-'))
    file = join(dir, 'seed-version.txt')
  })
  afterEach(async () => { await rm(dir, { recursive: true, force: true }) })

  it('writes the seedVersion verbatim when a path is given', async () => {
    await ghiFileSeedVersion(file, '2026-09-19.1')
    expect(await readFile(file, 'utf8')).toBe('2026-09-19.1')
  })

  it('path undefined (HARNESS_SEED_VERSION_FILE not set) → writes nothing', async () => {
    await ghiFileSeedVersion(undefined, '2026-09-19.1')
    await expect(readFile(file, 'utf8')).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('overwrites a stale file left by a previous run — no leftover trailing content from the old version', async () => {
    await ghiFileSeedVersion(file, '2026-09-17.1')
    await ghiFileSeedVersion(file, '2026-09-19.1')
    expect(await readFile(file, 'utf8')).toBe('2026-09-19.1')
  })
})
