import { Hono } from 'hono'
import { describe, expect, it } from 'vitest'
import type { Db } from './db.js'
import { laRouteMoChoUser, taoChiAdmin } from './chiAdmin.js'
import type { Env } from './env.js'

function appVoiRole(roles: Record<string, 'admin' | 'user'>) {
  const db: Pick<Db, 'docNguoiDung'> = {
    async docNguoiDung(id) {
      const role = roles[id]
      return role === undefined ? null : { id, email: '', role, taoLuc: new Date(), dangNhapCuoi: new Date() }
    },
  }
  const app = new Hono<Env>()
  app.use('*', async (c, next) => { c.set('username', c.req.header('x-user') ?? ''); await next() })
  app.use('/api/ai/*', taoChiAdmin(db))
  app.get('/api/ai/ping', (c) => c.json({ ok: true }))
  app.get('/api/khac', (c) => c.json({ ok: true }))
  return app
}

describe('chiAdmin', () => {
  const app = appVoiRole({ A: 'admin', U: 'user' })
  it('admin qua', async () => {
    expect((await app.request('/api/ai/ping', { headers: { 'x-user': 'A' } })).status).toBe(200)
  })
  it('user → 403 kèm thông điệp tiếng Việt', async () => {
    const res = await app.request('/api/ai/ping', { headers: { 'x-user': 'U' } })
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: 'forbidden', message: 'This feature is for administrators only.' })
  })
  it('chưa có dòng nguoi_dung (key cũ) → 403', async () => {
    expect((await app.request('/api/ai/ping', { headers: { 'x-user': 'X' } })).status).toBe(403)
  })
  it('route ngoài phạm vi không bị chặn', async () => {
    expect((await app.request('/api/khac', { headers: { 'x-user': 'U' } })).status).toBe(200)
  })
})

describe('laRouteMoChoUser', () => {
  it.each([
    ['POST', '/api/agent/tasks', true],
    ['GET', '/api/agent/tasks/abc123', true],
    ['GET', '/api/agent/giong-local', true],
    ['GET', '/api/agent/tasks', false],
    ['PUT', '/api/agent/giong-local', false],
    ['POST', '/api/agent/tasks/abc123/nhan', false],
    ['POST', '/api/agent/tasks/abc123/tien-do', false],
    ['POST', '/api/agent/tasks/abc123/xong', false],
    ['POST', '/api/agent/tasks/abc123/loi', false],
    ['GET', '/api/agent/tasks/abc123/nhan', false],
    ['POST', '/api/agent/tasks/abc123', false],
    ['GET', '/api/agent/pages', false],
    ['GET', '/api/ai/tasks', true],
    ['POST', '/api/ai/tasks', false],
    ['GET', '/api/ai/tasks/abc123', false],
    ['GET', '/api/dubbing/oembed', true],
    ['POST', '/api/dubbing/oembed', false],
    ['GET', '/api/dubbing/demo', false],
    ['POST', '/api/ai/stream', false],
    ['GET', '/api/ai/stream', false],
  ])('%s %s → %s', (method, path, mong) => {
    expect(laRouteMoChoUser(method, path)).toBe(mong)
  })

  it.each([[true, 200], [false, 403]])('cờ=%s: user POST /api/agent/tasks → %s', async (co, mong) => {
    const db: Pick<Db, 'docNguoiDung'> = {
      async docNguoiDung(id) { return { id, email: '', role: 'user', taoLuc: new Date(), dangNhapCuoi: new Date() } },
    }
    const chiAdmin = taoChiAdmin(db)
    const app = new Hono<Env>()
    app.use('*', async (c, next) => { c.set('username', 'U'); await next() })
    app.use('/api/agent/*', (c, next) => (co && laRouteMoChoUser(c.req.method, c.req.path) ? next() : chiAdmin(c, next)))
    app.post('/api/agent/tasks', (c) => c.json({ ok: true }))
    expect((await app.request('/api/agent/tasks', { method: 'POST' })).status).toBe(mong)
  })

  it('user qua POST /api/agent/tasks nhưng bị 403 ở GET /api/agent/tasks', async () => {
    const roles: Record<string, 'admin' | 'user'> = { U: 'user' }
    const db: Pick<Db, 'docNguoiDung'> = {
      async docNguoiDung(id) {
        return { id, email: '', role: roles[id], taoLuc: new Date(), dangNhapCuoi: new Date() }
      },
    }
    const chiAdmin = taoChiAdmin(db)
    const app = new Hono<Env>()
    app.use('*', async (c, next) => { c.set('username', c.req.header('x-user') ?? ''); await next() })
    app.use('/api/agent/*', (c, next) => (laRouteMoChoUser(c.req.method, c.req.path) ? next() : chiAdmin(c, next)))
    app.post('/api/agent/tasks', (c) => c.json({ ok: true }))
    app.get('/api/agent/tasks', (c) => c.json({ ok: true }))
    const headers = { 'x-user': 'U' }
    expect((await app.request('/api/agent/tasks', { method: 'POST', headers })).status).toBe(200)
    const res = await app.request('/api/agent/tasks', { headers })
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: 'forbidden', message: 'This feature is for administrators only.' })
  })
})
