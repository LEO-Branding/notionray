import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Server } from '@hocuspocus/server'
import type { BoChuyenDoi } from './agentApi.js'
import { buildApp } from './app.js'
import { loadConfig } from './config.js'
import type { Db } from './db.js'
import type { GiongLocal } from './giongLocal.js'
import { createKeyDb } from './keyAuth.js'

// Khuôn fakeDb/dungApp của agentTasks.fixture.ts, thu gọn: route giong-local chỉ
// cần bearer + chiAdmin + hai method Db, không đụng Y.Doc nên không cần bundle.
const ssoGia = async (): Promise<never> => {
  throw new Error('test này không đi qua SSO')
}

let dir: string
let collabServer: Server

async function dungApp(dubbing = true) {
  dir = mkdtempSync(join(tmpdir(), 'nt-giong-local-'))
  let ds: GiongLocal[] = []
  const keys: { username: string; hash: string }[] = []
  const vaiTro = { alice: 'admin' as 'admin' | 'user' }
  const db = {
    async hasApiKey(u: string, h: string) {
      return keys.some((k) => k.username === u && k.hash === h)
    },
    async insertApiKey(u: string, _id: string, h: string) {
      keys.push({ username: u, hash: h })
    },
    async ping() {
      return true
    },
    async docNguoiDung(id: string) {
      return { id, email: '', role: vaiTro.alice, taoLuc: new Date(), dangNhapCuoi: new Date() }
    },
    async docGiongLocal() {
      return ds
    },
    async thayGiongLocal(moi: GiongLocal[]) {
      ds = moi
    },
  } as unknown as Db
  const config = loadConfig({
    BASE_URL: 'https://notes.example.com',
    SSO_JWKS_URL: 'https://id.example.com/api/auth/jwks',
    SSO_ISSUER: 'https://id.example.com',
    SSO_AUDIENCE: 'https://id.example.com',
    DATA_DIR: dir,
    DATABASE_URL: 'postgres://unused',
    PUBLIC_SHELL_PATH: './public.html',
    ...(dubbing ? { NOTIONRAY_DUBBING: '1' } : {}),
  })
  collabServer = new Server({})
  const agent = { collab: collabServer.hocuspocus, db, // Cổng agent_unavailable chỉ hỏi bundle có sống không; route này không dùng nó.
    layChuyenDoi: () => ({}) as BoChuyenDoi, layLyDoBundle: () => null }
  const app = buildApp({ db, config, xacMinhDangNhap: ssoGia, agent, telegram: null, taskWebhook: null })
  const key = (await createKeyDb(db, 'alice', 'test', new Date())).key
  return {
    app,
    vaiTro,
    docDs: () => ds,
    co: { Authorization: `Bearer ${key}`, 'content-type': 'application/json' },
  }
}

const URL = '/api/agent/giong-local'
const GIONG = [
  { id: 'local:co-lan', ten: 'Cô Lan', moTa: 'Giọng nữ miền Bắc' },
  { id: 'local:anh-minh', ten: 'Anh Minh', moTa: '' },
]

describe('PUT/GET /api/agent/giong-local', () => {
  let t: Awaited<ReturnType<typeof dungApp>>
  beforeEach(async () => {
    t = await dungApp()
  })
  afterEach(async () => {
    await collabServer.destroy()
    rmSync(dir, { recursive: true, force: true })
  })

  const put = (body: string) => t.app.request(URL, { method: 'PUT', headers: t.co, body })

  it('PUT hợp lệ → 200 ok, GET trả đúng thứ tự body', async () => {
    const res = await put(JSON.stringify({ giong: GIONG }))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true })
    const get = await t.app.request(URL, { headers: t.co })
    expect(get.status).toBe(200)
    expect(await get.json()).toEqual({ giong: GIONG })
  })

  it('PUT hai lần cùng body → GET như nhau', async () => {
    await put(JSON.stringify({ giong: GIONG }))
    await put(JSON.stringify({ giong: GIONG }))
    const get = await t.app.request(URL, { headers: t.co })
    expect(await get.json()).toEqual({ giong: GIONG })
  })

  it('PUT danh sách rỗng → 200 ok và xoá sạch danh sách cũ', async () => {
    await put(JSON.stringify({ giong: GIONG }))
    const res = await put(JSON.stringify({ giong: [] }))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true })
    const get = await t.app.request(URL, { headers: t.co })
    expect(await get.json()).toEqual({ giong: [] })
  })

  const xau: [string, string][] = [
    ['id trùng', JSON.stringify({ giong: [GIONG[0], GIONG[0]] })],
    ['id sai mẫu', JSON.stringify({ giong: [{ id: 'Local:X', ten: 'X', moTa: '' }] })],
    ['101 phần tử', JSON.stringify({ giong: Array.from({ length: 101 }, (_, i) => ({ id: `local:v${i}`, ten: 'V', moTa: '' })) })],
    ['không phải JSON', '{không phải json'],
  ]
  it.each(xau)('PUT %s → 400 invalid_body, danh sách cũ giữ nguyên', async (_ten, body) => {
    await put(JSON.stringify({ giong: GIONG }))
    const res = await put(body)
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'invalid_body' })
    expect(t.docDs()).toEqual(GIONG)
  })

  it('không bearer → 401 cho cả hai verb', async () => {
    expect((await t.app.request(URL, { method: 'PUT', body: '{}' })).status).toBe(401)
    expect((await t.app.request(URL)).status).toBe(401)
  })

  it('user không phải admin → 403 cho cả hai verb', async () => {
    t.vaiTro.alice = 'user'
    expect((await put(JSON.stringify({ giong: GIONG }))).status).toBe(403)
    expect((await t.app.request(URL, { headers: t.co })).status).toBe(403)
    expect(t.docDs()).toEqual([])
  })
})

describe('NOTIONRAY_DUBBING tắt', () => {
  afterEach(async () => {
    await collabServer.destroy()
    rmSync(dir, { recursive: true, force: true })
  })

  it('GET /api/agent/giong-local của admin → 404 (route không đăng ký)', async () => {
    const t = await dungApp(false)
    expect((await t.app.request(URL, { headers: t.co })).status).toBe(404)
  })
})
