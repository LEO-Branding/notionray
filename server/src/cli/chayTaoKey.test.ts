import { describe, expect, it, vi } from 'vitest'
import { chayTaoKey, type PhuThuocTaoKey } from './chayTaoKey.js'

function phuThuoc(tao: PhuThuocTaoKey['taoKey'] = async () => 'nk:u:k') {
  const end = vi.fn(async () => {})
  const ra: string[] = []
  const loi: string[] = []
  const deps: PhuThuocTaoKey = {
    taoDb: vi.fn(async () => ({ end }) as never),
    taoKey: tao,
    ghiKey: (s) => ra.push(s),
    ghiLoi: (s) => loi.push(s),
  }
  return { deps, end, ra, loi }
}

describe('chayTaoKey', () => {
  it('tham số sai → 2, không mở DB', async () => {
    const p = phuThuoc()
    expect(await chayTaoKey(['--user'], { DATABASE_URL: 'x' }, p.deps)).toBe(2)
    expect(p.deps.taoDb).not.toHaveBeenCalled()
    expect(p.loi.join('')).not.toBe('')
  })

  it('thiếu DATABASE_URL → 1, không mở DB', async () => {
    const p = phuThuoc()
    expect(await chayTaoKey(['--user', 'u'], {}, p.deps)).toBe(1)
    expect(p.deps.taoDb).not.toHaveBeenCalled()
    expect(p.loi.join('')).toContain('DATABASE_URL')
  })

  it('thành công → 0, key ra stdout, đóng DB', async () => {
    const p = phuThuoc()
    expect(await chayTaoKey(['--user', 'u'], { DATABASE_URL: 'x' }, p.deps)).toBe(0)
    expect(p.ra).toEqual(['nk:u:k\n'])
    expect(p.end).toHaveBeenCalledOnce()
  })

  it('tạo key ném → 1, nêu lý do, vẫn đóng DB, không in gì ra stdout', async () => {
    const p = phuThuoc(async () => {
      throw new Error('user id không hợp lệ')
    })
    expect(await chayTaoKey(['--user', 'u'], { DATABASE_URL: 'x' }, p.deps)).toBe(1)
    expect(p.loi.join('')).toContain('user id không hợp lệ')
    expect(p.ra).toEqual([])
    expect(p.end).toHaveBeenCalledOnce()
  })
})
