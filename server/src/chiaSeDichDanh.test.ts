import { Hono, type MiddlewareHandler } from 'hono'
import { beforeEach, describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import type { Db, PublicLinkRow } from './db.js'
import type { Env } from './env.js'
import { createKeyDb, verifyKeyDb } from './keyAuth.js'
import { taoChiAdmin } from './chiAdmin.js'
import { xoaCacheCay } from './publicTreeCache.js'
import { chuanHoaEmail, quyetDinhNguoiXem, registerChiaSeRoutes, taoKeyAuthTuyChon } from './chiaSeDichDanh.js'

const link = (over: Partial<PublicLinkRow> = {}): PublicLinkRow => ({
  slug: 's', docName: 'leo/page:p1', title: 'T', icon: null, createdAt: '2026-09-15T00:00:00.000Z',
  cheDo: 'trang', yeuCauDanhTinh: false, dongNhan: false, thongBao: true, phamVi: 'dich_danh', ...over,
})
const dbMoi = (danhSach: string[]): Pick<Db, 'duocMoi'> => ({
  async duocMoi(_doc, email) { return danhSach.includes(email) },
})

describe('chuanHoaEmail', () => {
  it('trim + lowercase', () => {
    expect(chuanHoaEmail('  An@X.VN ')).toBe('an@x.vn')
  })
})

describe('quyetDinhNguoiXem', () => {
  it.each([
    ['cong_khai, khách', link({ phamVi: 'cong_khai' }), null, 'cho-phep'],
    ['cong_khai, có key', link({ phamVi: 'cong_khai' }), { id: 'U', email: 'u@x.vn' }, 'cho-phep'],
    ['dich_danh, khách', link(), null, 'can-dang-nhap'],
    ['dich_danh, chủ (không cần mời)', link(), { id: 'leo', email: 'leo@x.vn' }, 'cho-phep'],
    ['dich_danh, email được mời, claim viết HOA', link(), { id: 'U', email: 'An@X.vn' }, 'cho-phep'],
    ['dich_danh, key hợp lệ không được mời', link(), { id: 'U', email: 'khac@x.vn' }, 'khong-duoc-moi'],
    ['dich_danh, key namespace cũ không có email', link(), { id: 'U', email: null }, 'khong-duoc-moi'],
  ] as const)('%s → %s', async (_ten, l, nguoiGoi, mong) => {
    expect(await quyetDinhNguoiXem(dbMoi(['an@x.vn']), l, nguoiGoi)).toBe(mong)
  })
})

/** Workspace doc tối giản: mỗi trang một `Y.Map` với `title` (+ `deletedAt` nếu đã vào thùng rác). */
function workspaceDoc(pages: { id: string; deletedAt?: string }[]): Uint8Array {
  const doc = new Y.Doc()
  const map = doc.getMap('pages')
  for (const p of pages) {
    const entry = new Y.Map<unknown>()
    entry.set('title', `Trang ${p.id}`)
    if (p.deletedAt !== undefined) entry.set('deletedAt', p.deletedAt)
    map.set(p.id, entry)
  }
  return Y.encodeStateAsUpdate(doc)
}

function fakeDb() {
  const keys: { username: string; hash: string }[] = []
  const nguoiDung = new Map<string, { id: string; email: string; role: 'admin' | 'user' }>()
  const docs = new Map<string, Uint8Array>()
  const dong = (slug: string, docName: string) => ({ slug, docName, title: `Riêng ${slug}`, icon: '📘', cheDo: 'form' as const, chuEmail: 'leo@x.vn' })
  const db = {
    async hasApiKey(u: string, h: string) { return keys.some((k) => k.username === u && k.hash === h) },
    async insertApiKey(u: string, _id: string, h: string) { keys.push({ username: u, hash: h }) },
    async docNguoiDung(id: string) {
      const n = nguoiDung.get(id)
      return n === undefined ? null : { ...n, taoLuc: new Date(0), dangNhapCuoi: new Date(0) }
    },
    // Ba dòng cho an@x.vn: p1 sống, p2 gốc đã vào thùng rác,
    // p3 của owner chưa đồng bộ workspace (cây rỗng = "không biết" → vẫn liệt kê).
    async listChiaSeVoiToi(email: string) {
      return email === 'an@x.vn' ? [dong('s1', 'leo/page:p1'), dong('s2', 'leo/page:p2'), dong('s3', 'khac/page:p3')] : []
    },
    async listNguoiDung() { return [...nguoiDung.values()].map(({ id, email }) => ({ id, email })) },
    async fetchDocument(name: string) { return docs.get(name) ?? null },
    async fetchDocumentUpdatedAt(name: string) { return docs.has(name) ? new Date(0) : null },
  }
  docs.set('leo/workspace', workspaceDoc([{ id: 'p1' }, { id: 'p2', deletedAt: '2026-09-18T00:00:00.000Z' }]))
  return { db: db as unknown as Db, nguoiDung }
}

describe('taoKeyAuthTuyChon', () => {
  async function dung() {
    const { db, nguoiDung } = fakeDb()
    nguoiDung.set('U1', { id: 'U1', email: 'An@x.vn', role: 'user' })
    const app = new Hono<Env>()
    app.use('/t', taoKeyAuthTuyChon(db))
    app.get('/t', (c) => c.json({ nguoiGoi: c.get('nguoiGoi') }))
    const key = (await createKeyDb(db, 'U1', 'test', new Date())).key
    const keyCu = (await createKeyDb(db, 'cu', 'test', new Date())).key
    return { app, key, keyCu }
  }
  it('không header → nguoiGoi null, đi tiếp', async () => {
    const { app } = await dung()
    expect(await (await app.request('/t')).json()).toEqual({ nguoiGoi: null })
  })
  it('key đúng → { id, email } từ nguoi_dung; key namespace cũ → email null', async () => {
    const { app, key, keyCu } = await dung()
    expect(await (await app.request('/t', { headers: { Authorization: `Bearer ${key}` } })).json()).toEqual({ nguoiGoi: { id: 'U1', email: 'An@x.vn' } })
    expect(await (await app.request('/t', { headers: { Authorization: `Bearer ${keyCu}` } })).json()).toEqual({ nguoiGoi: { id: 'cu', email: null } })
  })
  it('key sai → 401 unauthorized, KHÔNG rơi về khách vãng lai', async () => {
    const { app } = await dung()
    const res = await app.request('/t', { headers: { Authorization: 'Bearer nk:U1:sai' } })
    expect(res.status).toBe(401)
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    expect(await res.json()).toEqual({ error: 'unauthorized' })
  })
  // Có header nhưng không phải scheme Bearer → 401, KHÔNG được
  // coi như "không header" rồi đi tiếp làm khách (một client gửi nhầm scheme sẽ
  // tưởng mình đã đăng nhập).
  it('key đúng nhưng thiếu tiền tố "Bearer " → 401, không rơi về khách', async () => {
    const { app, key } = await dung()
    for (const header of [key, `bearer ${key}`, `Basic ${key}`]) {
      const res = await app.request('/t', { headers: { Authorization: header } })
      expect(res.status, header).toBe(401)
    }
  })
})

describe('registerChiaSeRoutes', () => {
  beforeEach(() => xoaCacheCay())
  async function dung() {
    const { db, nguoiDung } = fakeDb()
    nguoiDung.set('U1', { id: 'U1', email: 'an@x.vn', role: 'user' })
    nguoiDung.set('A1', { id: 'A1', email: 'admin@x.vn', role: 'admin' })
    const app = new Hono<Env>()
    // Chép nguyên `bearer` của app.ts (không export) — Bearer BẮT BUỘC, đặt `username`.
    const bearer: MiddlewareHandler<Env> = async (c, next) => {
      const header = c.req.header('Authorization') ?? ''
      const username = header.startsWith('Bearer ') ? await verifyKeyDb(db, header.slice('Bearer '.length)) : null
      if (username === null) return c.json({ error: 'unauthorized' }, 401)
      c.set('username', username)
      await next()
    }
    registerChiaSeRoutes(app, { db, bearer, chiAdmin: taoChiAdmin(db) })
    const keyUser = (await createKeyDb(db, 'U1', 't', new Date())).key
    const keyAdmin = (await createKeyDb(db, 'A1', 't', new Date())).key
    const keyCu = (await createKeyDb(db, 'cu', 't', new Date())).key
    return { app, keyUser, keyAdmin, keyCu }
  }
  // Trang gốc đã vào thùng rác (`quyetDinhDocTrang` = 'tu-choi')
  // không được liệt kê — bấm Mở là 404. Cây rỗng (owner chưa đồng bộ workspace)
  // là "không biết", vẫn liệt kê — cùng ngoại lệ với đường đọc `/api/public/doc`.
  // Key namespace cũ (không email) → `khongCoEmail: true` để UI nói
  // "tài khoản này không mời được" thay vì "chưa ai chia sẻ".
  it('GET /api/chia-se/voi-toi: 401 không key; items theo email của TÔI kèm pageId, bỏ gốc đã xoá mềm, giữ owner chưa đồng bộ; namespace cũ → rỗng + khongCoEmail; no-store', async () => {
    const { app, keyUser, keyCu } = await dung()
    expect((await app.request('/api/chia-se/voi-toi')).status).toBe(401)
    const res = await app.request('/api/chia-se/voi-toi', { headers: { Authorization: `Bearer ${keyUser}` } })
    expect(res.status).toBe(200)
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    expect(await res.json()).toEqual({
      items: [
        { slug: 's1', pageId: 'p1', title: 'Riêng s1', icon: '📘', cheDo: 'form', chuEmail: 'leo@x.vn' },
        { slug: 's3', pageId: 'p3', title: 'Riêng s3', icon: '📘', cheDo: 'form', chuEmail: 'leo@x.vn' },
      ],
      khongCoEmail: false,
    })
    expect(await (await app.request('/api/chia-se/voi-toi', { headers: { Authorization: `Bearer ${keyCu}` } })).json()).toEqual({ items: [], khongCoEmail: true })
  })
  it('GET /api/nguoi-dung: admin 200 (id + email), user 403 forbidden, không key 401', async () => {
    const { app, keyUser, keyAdmin } = await dung()
    expect((await app.request('/api/nguoi-dung')).status).toBe(401)
    const cam = await app.request('/api/nguoi-dung', { headers: { Authorization: `Bearer ${keyUser}` } })
    expect(cam.status).toBe(403)
    expect(await cam.json()).toMatchObject({ error: 'forbidden' })
    const ok = await app.request('/api/nguoi-dung', { headers: { Authorization: `Bearer ${keyAdmin}` } })
    expect(ok.status).toBe(200)
    expect(await ok.json()).toEqual({ items: [{ id: 'U1', email: 'an@x.vn' }, { id: 'A1', email: 'admin@x.vn' }] })
  })
})
