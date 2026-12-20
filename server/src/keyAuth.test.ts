import { describe, it, expect } from 'vitest'
import { verifyKeyDb, createKeyDb } from './keyAuth.js'
import type { Db } from './db.js'

// Fake Db tối giản — chỉ phần api_keys
function fakeDb() {
  const rows: { username: string; id: string; hash: string; label: string }[] = []
  return {
    rows,
    db: {
      async hasApiKey(u: string, h: string) {
        return rows.some((r) => r.username === u && r.hash === h)
      },
      async insertApiKey(u: string, id: string, h: string, label: string) {
        rows.push({ username: u, id, hash: h, label })
      },
      async listApiKeys(u: string) {
        return rows.filter((r) => r.username === u).map((r) => ({ id: r.id, label: r.label, createdAt: '' }))
      },
    } as unknown as Db,
  }
}

describe('keyAuth', () => {
  it('createKeyDb sinh key đúng format nk:<username>:<64hex>, verify lại được', async () => {
    const { db } = fakeDb()
    const { key, id } = await createKeyDb(db, 'leo', 'máy A', new Date())
    expect(key).toMatch(/^nk:leo:[0-9a-f]{64}$/)
    expect(id).toMatch(/^[0-9a-f]{8}$/)
    expect(await verifyKeyDb(db, key)).toBe('leo')
  })
  it('verifyKeyDb từ chối: sai format, username lạ, secret sai', async () => {
    const { db } = fakeDb()
    const { key } = await createKeyDb(db, 'leo', 'x', new Date())
    expect(await verifyKeyDb(db, 'bậy bạ')).toBeNull()
    expect(await verifyKeyDb(db, key.replace('nk:leo:', 'nk:khac:'))).toBeNull()
    // Đổi ký tự cuối sang MỘT ký tự khác hẳn ký tự gốc — nếu cứ ghép cứng '0',
    // 1/16 lần secret ngẫu nhiên vốn đã kết thúc bằng '0' thì chuỗi không đổi
    // và test tự thành công dù bug thật (flaky).
    const kyTuCuoi = key.at(-1)
    const kyTuKhac = kyTuCuoi === '0' ? '1' : '0'
    expect(await verifyKeyDb(db, key.slice(0, -1) + kyTuKhac)).toBeNull()
  })
  it('username "." / ".." bị từ chối dù DB có dòng khớp — cùng chốt với kiemTraUserId (userId.ts)', async () => {
    const { db } = fakeDb()
    for (const u of ['.', '..']) {
      const { key } = await createKeyDb(db, u, 'x', new Date())
      expect(await verifyKeyDb(db, key)).toBeNull()
    }
  })
  it('user id kiểu better-auth (chữ hoa + số, 32 ký tự) đi trọn vòng tạo → verify', async () => {
    const { db } = fakeDb()
    const id = 'Ab3xYz9Qw8Er7Ty6Ui5Op4As3Df2Gh1J'
    const { key } = await createKeyDb(db, id, 'máy B', new Date())
    expect(await verifyKeyDb(db, key)).toBe(id)
  })
})
