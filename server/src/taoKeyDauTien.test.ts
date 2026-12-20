import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { createDb, type Db } from './db.js'
import { verifyKeyDb } from './keyAuth.js'
import { taoKeyDauTien } from './taoKeyDauTien.js'
import { phanTichThamSo } from './cli/phanTichThamSoTaoKey.js'

describe('phanTichThamSo — không cần Postgres', () => {
  it('thiếu --user → loi', () => {
    expect(phanTichThamSo([])).toHaveProperty('loi')
    expect(phanTichThamSo(['--admin'])).toHaveProperty('loi')
    expect(phanTichThamSo(['--user'])).toHaveProperty('loi')
  })
  it('giá trị tùy chọn bắt đầu bằng -- → loi (không nuốt cờ kế tiếp làm giá trị)', () => {
    expect(phanTichThamSo(['--user', '--admin'])).toHaveProperty('loi')
    expect(phanTichThamSo(['--user', 'leo', '--email', '--admin'])).toHaveProperty('loi')
  })
  it('đủ tham số', () => {
    expect(phanTichThamSo(['--user', 'u1', '--email', 'a@b.c', '--admin'])).toEqual({ userId: 'u1', email: 'a@b.c', admin: true })
    expect(phanTichThamSo(['--user', 'u1'])).toEqual({ userId: 'u1', email: '', admin: false })
  })
})

const url = process.env.DATABASE_URL_TEST
describe.skipIf(!url)('taoKeyDauTien (Postgres thật)', () => {
  let db: Db
  beforeAll(async () => {
    db = await createDb(url as string)
  })
  afterAll(async () => {
    await db.end()
  })
  beforeEach(async () => {
    await (db as unknown as { _truncateForTest(): Promise<void> })._truncateForTest()
  })

  it('tạo key hợp lệ và hàng nguoi_dung role admin', async () => {
    const k = await taoKeyDauTien(db, { userId: 'u1', email: '', admin: true })
    expect(k).toMatch(/^nk:u1:[0-9a-f]{64}$/)
    expect(await verifyKeyDb(db, k)).toBe('u1')
    expect((await db.docNguoiDung('u1'))?.role).toBe('admin')
  })

  it('lần hai tạo key thứ hai, key đầu vẫn hợp lệ, role không bị hạ', async () => {
    const k1 = await taoKeyDauTien(db, { userId: 'u1', email: 'a@b.c', admin: true })
    const k2 = await taoKeyDauTien(db, { userId: 'u1', email: '', admin: false })
    expect(k2).not.toBe(k1)
    expect(await verifyKeyDb(db, k1)).toBe('u1')
    expect(await verifyKeyDb(db, k2)).toBe('u1')
    const u = await db.docNguoiDung('u1')
    expect(u?.role).toBe('admin')
    expect(u?.email).toBe('a@b.c')
  })

  it('người dùng thường: role user', async () => {
    await taoKeyDauTien(db, { userId: 'u2', email: '', admin: false })
    expect((await db.docNguoiDung('u2'))?.role).toBe('user')
  })

  it('userId sai định dạng → ném', async () => {
    await expect(taoKeyDauTien(db, { userId: 'a:b', email: '', admin: false })).rejects.toThrow()
    await expect(taoKeyDauTien(db, { userId: '..', email: '', admin: false })).rejects.toThrow()
  })
})
