import { mkdtempSync, readFileSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { readJsonFile, writeFileAtomic } from './fsUtils.js'

let dir: string
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'nt-fs-'))
})
afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

describe('writeFileAtomic', () => {
  it('ghi nội dung và không để lại file .tmp', () => {
    const target = join(dir, 'a.json')
    writeFileAtomic(target, '{"x":1}')
    expect(readFileSync(target, 'utf8')).toBe('{"x":1}')
    expect(existsSync(`${target}.tmp`)).toBe(false)
  })
  it('ghi đè nguyên tử lên file đã có', () => {
    const target = join(dir, 'a.json')
    writeFileAtomic(target, 'cũ')
    writeFileAtomic(target, 'mới')
    expect(readFileSync(target, 'utf8')).toBe('mới')
  })
})

describe('readJsonFile', () => {
  it('trả null khi file không tồn tại', () => {
    expect(readJsonFile(join(dir, 'khong-co.json'))).toBeNull()
  })
  it('đọc lại đúng object đã ghi', () => {
    const target = join(dir, 'b.json')
    writeFileAtomic(target, JSON.stringify({ rev: 3 }))
    expect(readJsonFile<{ rev: number }>(target)).toEqual({ rev: 3 })
  })
  it('NÉM khi file chứa JSON hỏng — hỏng dữ liệu phải nổi lên', () => {
    const target = join(dir, 'c.json')
    writeFileAtomic(target, '{hỏng')
    expect(() => readJsonFile(target)).toThrow()
  })
})
