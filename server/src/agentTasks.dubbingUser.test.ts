import { afterEach, describe, expect, it } from 'vitest'
import { registerAgentRoutes } from './agentApi.js'
import { Hono } from 'hono'
import type { Env } from './env.js'
import { registerTaskRoutes } from './agentTasks.js'
import { LOI_QUET_TREO } from './db.js'
import {
  chuyenDoi,
  dungApp,
  taoTrang,
  VID,
  trangDub,
  hashCua,
  manifestDub,
  donDungApp,
} from './agentTasks.fixture.js'

describe('agent_tasks — user thường sau cờ DUBBING_MO_CHO_USER', () => {
  afterEach(donDungApp)

  const dung = async (tuyChon: { dubbingMoChoUser?: boolean; longTiengNgay?: number }) => {
    const ctx = await dungApp({}, null, tuyChon)
    // Pages go through `/api/agent/pages` (admin only), so carol is promoted just for setup.
    const taoTrangCarol = async (markdown?: string) => {
      ctx.roles.carol = 'admin'
      try { return await taoTrang(ctx.app, ctx.coKeyCarol, markdown) } finally { ctx.roles.carol = 'user' }
    }
    const post = (key: Record<string, string>, body: unknown) => ctx.app.request('/api/agent/tasks', {
      method: 'POST', headers: { ...key, 'content-type': 'application/json' }, body: JSON.stringify(body),
    })
    const phuDe = (pageId: string) => ({ loai: 'phu_de', pageId, duLieu: { url: `https://www.youtube.com/watch?v=${VID}`, videoId: VID } })
    const longTieng = (pageId: string, giong: string) => ({ loai: 'long_tieng', pageId, duLieu: { videoId: VID, giong } })
    return { ...ctx, taoTrangCarol, post, phuDe, longTieng }
  }

  it('cờ tắt → user 403 forbidden như chiAdmin, không tạo task', async () => {
    const { post, phuDe, coKeyCarol, taoTrangCarol, tasks } = await dung({})
    const res = await post(coKeyCarol, phuDe(await taoTrangCarol()))
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: 'forbidden', message: 'This feature is for administrators only.' })
    expect(tasks.size).toBe(0)
  })

  it('cờ tắt: GET giong-local, GET task và POST với body hỏng đều 403 forbidden ngay ở cổng', async () => {
    const { app, post, coKeyCarol, tasks } = await dung({})
    const kiem = async (res: Response) => {
      expect(res.status).toBe(403)
      expect(await res.json()).toEqual({ error: 'forbidden', message: 'This feature is for administrators only.' })
    }
    await kiem(await app.request('/api/agent/giong-local', { headers: coKeyCarol }))
    await kiem(await app.request('/api/agent/tasks/khong-co', { headers: coKeyCarol }))
    await kiem(await post(coKeyCarol, { loai: 'khong-hop-le' }))
    expect(tasks.size).toBe(0)
  })

  it('cờ bật: phu_de → 201; viet_bai → 403 forbidden', async () => {
    const { post, phuDe, coKeyCarol, taoTrangCarol, tasks } = await dung({ dubbingMoChoUser: true })
    const pageId = await taoTrangCarol()
    expect((await post(coKeyCarol, phuDe(pageId))).status).toBe(201)
    const vb = await post(coKeyCarol, { loai: 'viet_bai', pageId, prompt: 'x' })
    expect(vb.status).toBe(403)
    expect((await vb.json()).error).toBe('forbidden')
    expect(tasks.size).toBe(1)
  })

  it('cờ bật: giọng OpenAI → 403 giong_chi_admin; giọng đã ngừng hỗ trợ → 400 invalid_body; local → 201', async () => {
    const { post, longTieng, coKeyCarol, taoTrangCarol, store } = await dung({ dubbingMoChoUser: true })
    const pageId = await taoTrangCarol()
    const openai = await post(coKeyCarol, longTieng(pageId, 'alloy'))
    expect(openai.status).toBe(403)
    expect(await openai.json()).toEqual({ error: 'giong_chi_admin', message: 'OpenAI voices are for administrators only.' })
    expect(store.tasks.size).toBe(0)
    const cu = await post(coKeyCarol, longTieng(pageId, 'BV421_vivn_streaming'))
    expect(cu.status).toBe(400)
    expect((await cu.json()).error).toBe('invalid_body')
    expect(store.tasks.size).toBe(0)
    store.giongLocal.add('local:x')
    expect((await post(coKeyCarol, longTieng(pageId, 'local:x'))).status).toBe(201)
  })

  it('cờ bật: chỉ ba route mở, mọi route agent khác vẫn 403', async () => {
    const { app, post, phuDe, coKeyCarol, taoTrangCarol } = await dung({ dubbingMoChoUser: true })
    const pageId = await taoTrangCarol()
    const { id } = await (await post(coKeyCarol, phuDe(pageId))).json()
    expect((await app.request(`/api/agent/tasks/${id}`, { headers: coKeyCarol })).status).toBe(200)
    expect((await app.request('/api/agent/giong-local', { headers: coKeyCarol })).status).toBe(200)
    for (const [method, path] of [
      ['GET', '/api/agent/tasks?trangThai=cho'], ['POST', `/api/agent/tasks/${id}/nhan`], ['POST', `/api/agent/tasks/${id}/xong`],
      ['POST', `/api/agent/tasks/${id}/tien-do`], ['POST', `/api/agent/tasks/${id}/loi`], ['PUT', '/api/agent/giong-local'],
      ['GET', '/api/agent/pages'], ['POST', '/api/agent/pages'],
    ]) {
      const res = await app.request(path, { method, headers: { ...coKeyCarol, 'content-type': 'application/json' }, body: method === 'GET' ? undefined : '{}' })
      expect(res.status, `${method} ${path}`).toBe(403)
    }
  })

  it('cờ bật: user đọc được GET /api/ai/tasks?pageId= của chính mình', async () => {
    const { app, post, phuDe, coKeyCarol, coKeyAlice, taoTrangCarol } = await dung({ dubbingMoChoUser: true })
    const pageCarol = await taoTrangCarol()
    const { id } = await (await post(coKeyCarol, phuDe(pageCarol))).json()
    const pageAlice = await taoTrang(app, coKeyAlice)
    await post(coKeyAlice, phuDe(pageAlice))
    const res = await app.request(`/api/ai/tasks?pageId=${pageCarol}`, { headers: coKeyCarol })
    expect(res.status).toBe(200)
    expect((await res.json()).tasks.map((t: { id: string }) => t.id)).toEqual([id])
    const cuaAlice = await app.request(`/api/ai/tasks?pageId=${pageAlice}`, { headers: coKeyCarol })
    expect((await cuaAlice.json()).tasks).toEqual([])
  })

  it('cờ tắt: user GET /api/ai/tasks → 403 forbidden', async () => {
    const { app, coKeyCarol } = await dung({})
    const res = await app.request('/api/ai/tasks?pageId=p1', { headers: coKeyCarol })
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: 'forbidden', message: 'This feature is for administrators only.' })
  })

  it('cờ bật: mọi route /api/ai khác vẫn 403 với user', async () => {
    const { app, coKeyCarol } = await dung({ dubbingMoChoUser: true })
    for (const [method, path] of [
      ['POST', '/api/ai/stream'], ['GET', '/api/ai/stream'], ['POST', '/api/ai/tasks'], ['GET', '/api/ai/tasks/abc'],
    ]) {
      const res = await app.request(path, { method, headers: { ...coKeyCarol, 'content-type': 'application/json' }, body: method === 'GET' ? undefined : '{}' })
      expect(res.status, `${method} ${path}`).toBe(403)
    }
  })

  it('trần ngày: chỉ long_tieng tính lượt; lượt thứ 4 bị 429 het_luot_ngay, khi đó phu_de cũng bị chặn; admin thì không', async () => {
    const { app, post, phuDe, longTieng, coKeyCarol, coKeyAlice, taoTrangCarol } = await dung({ dubbingMoChoUser: true, longTiengNgay: 3 })
    const pageCarol = await taoTrangCarol(trangDub())
    for (let i = 0; i < 4; i++) expect((await post(coKeyCarol, phuDe(pageCarol))).status).toBe(201)
    for (const giong of ['local:giong-b', 'local:giong-c', 'local:giong-d']) {
      expect((await post(coKeyCarol, longTieng(pageCarol, giong))).status).toBe(201)
    }
    const chan = await post(coKeyCarol, longTieng(pageCarol, 'local:giong-e'))
    expect(chan.status).toBe(429)
    expect(await chan.json()).toEqual({ error: 'het_luot_ngay', message: "You have used up today's dubbing quota — try again in 24 hours." })
    expect((await post(coKeyCarol, phuDe(pageCarol))).status).toBe(429)
    const pageAlice = await taoTrang(app, coKeyAlice)
    for (let i = 0; i < 4; i++) expect((await post(coKeyAlice, phuDe(pageAlice))).status).toBe(201)
  })

  it('long_tieng kết thúc loi không tính lượt, trừ lỗi quét treo mà /xong còn hồi sinh được', async () => {
    const { post, longTieng, coKeyCarol, taoTrangCarol, store, taskDb } = await dung({ dubbingMoChoUser: true, longTiengNgay: 3 })
    const pageCarol = await taoTrangCarol(trangDub())
    const ids: string[] = []
    for (const giong of ['local:giong-b', 'local:giong-c']) {
      ids.push((await (await post(coKeyCarol, longTieng(pageCarol, giong))).json()).id)
    }
    expect(await taskDb.demTaskWorker24h('carol')).toBe(2)
    Object.assign(store.tasks.get(ids[0])!, { trangThai: 'loi', loi: 'yt-dlp: video không tồn tại' })
    expect(await taskDb.demTaskWorker24h('carol')).toBe(1)
    Object.assign(store.tasks.get(ids[1])!, { trangThai: 'loi', loi: LOI_QUET_TREO })
    expect(await taskDb.demTaskWorker24h('carol')).toBe(1)
  })

  it('dùng lại không tính và không bị chặn khi đã hết lượt', async () => {
    const { post, longTieng, coKeyCarol, taoTrangCarol, store, taskDb } = await dung({ dubbingMoChoUser: true, longTiengNgay: 3 })
    const giong = 'local:giong-a'
    const pageA = await taoTrangCarol(trangDub())
    const pageB = await taoTrangCarol(trangDub())
    store.files.add('f1')
    store.refs.push({ fileId: 'f1', owner: 'carol', pageId: pageA, taskId: null, videoId: VID, giong, bangHash: hashCua() })
    store.docs.set(`carol/page:${pageA}`, chuyenDoi.suaNoiDungUpdate(
      null, chuyenDoi.markdownToBlocks(trangDub('Xin chào', manifestDub(['f1'], giong))), 'replace'))
    for (const g of ['local:giong-b', 'local:giong-c', 'local:giong-d']) {
      expect((await post(coKeyCarol, longTieng(pageA, g))).status).toBe(201)
    }
    const demWorker = () => taskDb.demTaskWorker24h('carol')
    expect(await demWorker()).toBe(3)
    const res = await post(coKeyCarol, longTieng(pageB, giong))
    expect(res.status).toBe(201)
    const { id } = await res.json()
    expect(store.tasks.get(id)).toMatchObject({ dungLaiTu: pageA })
    expect(await demWorker()).toBe(3)
    expect((await post(coKeyCarol, longTieng(pageA, 'local:giong-f'))).status).toBe(429)
  })

  describe('worker routes act on the task owner', () => {
    const dungWorker = async () => {
      const ctx = await dung({ dubbingMoChoUser: true })
      const json = { 'content-type': 'application/json' }
      const goi = (key: Record<string, string>, path: string, body?: unknown) => ctx.app.request(path, {
        method: 'POST', headers: { ...key, ...json }, body: JSON.stringify(body ?? {}),
      })
      const docMarkdown = async (pageId: string) => {
        ctx.roles.carol = 'admin'
        try {
          const res = await ctx.app.request(`/api/agent/pages/${pageId}`, { headers: ctx.coKeyCarol })
          return (await res.json()).markdown as string
        } finally { ctx.roles.carol = 'user' }
      }
      // The gate keeps worker routes admin-only, so the non-admin branch of
      // `chuHieuLuc` is reached by mounting the handlers without that gate.
      const khongCong = new Hono<Env>()
      khongCong.use('*', async (c, next) => { c.set('username', c.req.header('x-user') ?? ''); await next() })
      registerTaskRoutes(khongCong, { agent: ctx.agent, taskDb: ctx.taskDb, tran: ctx.config.tran, dubbingMoChoUser: true })
      const quaHandler = (user: string, path: string, body: unknown = {}) => khongCong.request(path, {
        method: 'POST', headers: { 'x-user': user, ...json }, body: JSON.stringify(body),
      })
      return { ...ctx, goi, docMarkdown, quaHandler }
    }

    it('admin lists every owner\'s pending tasks; a user is refused at the gate', async () => {
      const { app, post, phuDe, coKeyAlice, coKeyCarol, taoTrangCarol } = await dungWorker()
      const { id } = await (await post(coKeyCarol, phuDe(await taoTrangCarol()))).json()
      const alice = await (await app.request('/api/agent/tasks?trangThai=cho', { headers: coKeyAlice })).json()
      expect(alice.tasks.map((t: { id: string }) => t.id)).toEqual([id])
      expect((await app.request('/api/agent/tasks?trangThai=cho', { headers: coKeyCarol })).status).toBe(403)
    })

    it('admin /nhan then /xong on a user\'s phu_de writes into the owner\'s page', async () => {
      const { post, phuDe, goi, docMarkdown, coKeyAlice, coKeyCarol, taoTrangCarol, store } = await dungWorker()
      const pageId = await taoTrangCarol('Mồi')
      const { id } = await (await post(coKeyCarol, phuDe(pageId))).json()
      expect((await goi(coKeyAlice, `/api/agent/tasks/${id}/nhan`)).status).toBe(200)
      const md = '| Thời gian | Gốc | Tiếng Việt |\n| --- | --- | --- |\n| 00:00.0 | Hello | Xin chào |\n'
      expect((await goi(coKeyAlice, `/api/agent/tasks/${id}/xong`, { markdown: md })).status).toBe(200)
      expect(await docMarkdown(pageId)).toContain('Xin chào')
      expect(store.docs.has(`alice/page:${pageId}`)).toBe(false)
      expect(store.tasks.get(id)).toMatchObject({ trangThai: 'xong', username: 'carol' })
    })

    it('admin /tien-do and /xong on a user\'s long_tieng: owner sees the partial manifest, refs belong to the owner', async () => {
      const { app, post, longTieng, goi, coKeyAlice, coKeyCarol, taoTrangCarol, store } = await dungWorker()
      store.files.add('f1')
      const pageId = await taoTrangCarol()
      const { id } = await (await post(coKeyCarol, longTieng(pageId, 'local:giong-a'))).json()
      await goi(coKeyAlice, `/api/agent/tasks/${id}/nhan`)
      const manifest = JSON.parse(manifestDub(['f1'], 'local:giong-a').split('```dubtrack\n')[1].split('\n```')[0])
      expect((await goi(coKeyAlice, `/api/agent/tasks/${id}/tien-do`, { manifest })).status).toBe(200)
      const cuaChu = await (await app.request(`/api/agent/tasks/${id}`, { headers: coKeyCarol })).json()
      expect(cuaChu.task.ketQuaTam).toEqual(manifest)
      const xong = await goi(coKeyAlice, `/api/agent/tasks/${id}/xong`, { markdown: manifestDub(['f1'], 'local:giong-a') })
      expect(xong.status).toBe(200)
      expect(store.refs.filter((r) => r.taskId === id).map((r) => r.owner)).toEqual(['carol'])
      expect(store.docs.has(`alice/page:${pageId}`)).toBe(false)
    })

    it('admin /loi on a user\'s task fails that task', async () => {
      const { post, phuDe, goi, coKeyAlice, coKeyCarol, taoTrangCarol, store } = await dungWorker()
      const { id } = await (await post(coKeyCarol, phuDe(await taoTrangCarol()))).json()
      await goi(coKeyAlice, `/api/agent/tasks/${id}/nhan`)
      expect((await goi(coKeyAlice, `/api/agent/tasks/${id}/loi`, { thongBao: 'hỏng' })).status).toBe(200)
      expect(store.tasks.get(id)).toMatchObject({ trangThai: 'loi', loi: 'hỏng' })
    })

    it('admin works on their own task (owner resolves to the caller)', async () => {
      const { app, post, phuDe, goi, coKeyAlice, store } = await dungWorker()
      const pageId = await taoTrang(app, coKeyAlice, 'Mồi')
      const { id } = await (await post(coKeyAlice, phuDe(pageId))).json()
      expect((await goi(coKeyAlice, `/api/agent/tasks/${id}/nhan`)).status).toBe(200)
      expect((await goi(coKeyAlice, `/api/agent/tasks/${id}/xong`, { markdown: '| a | b |\n| --- | --- |\n| Xin chào | x |\n' })).status).toBe(200)
      expect(store.tasks.get(id)).toMatchObject({ trangThai: 'xong', username: 'alice' })
      const res = await app.request(`/api/agent/pages/${pageId}`, { headers: coKeyAlice })
      expect((await res.json()).markdown).toContain('Xin chào')
    })

    it('admin on an unknown task id → 404', async () => {
      const { goi, coKeyAlice } = await dungWorker()
      expect((await goi(coKeyAlice, '/api/agent/tasks/khong-co/nhan')).status).toBe(404)
    })

    it('a non-admin stays own-scoped: another user\'s task → 404, untouched', async () => {
      const { post, phuDe, quaHandler, coKeyCarol, taoTrangCarol, store } = await dungWorker()
      const { id } = await (await post(coKeyCarol, phuDe(await taoTrangCarol()))).json()
      expect((await quaHandler('dave', `/api/agent/tasks/${id}/nhan`)).status).toBe(404)
      expect((await quaHandler('dave', `/api/agent/tasks/${id}/loi`, { thongBao: 'x' })).status).toBe(404)
      expect((await quaHandler('dave', `/api/agent/tasks/${id}/xong`, { markdown: 'x' })).status).toBe(404)
      expect((await quaHandler('dave', `/api/agent/tasks/${id}/tien-do`, { manifest: {} })).status).toBe(404)
      expect(store.tasks.get(id)).toMatchObject({ trangThai: 'cho' })
      // The owner herself passes through the same ungated handler.
      expect((await quaHandler('carol', `/api/agent/tasks/${id}/nhan`)).status).toBe(200)
    })

    describe('GET /api/agent/pages/:id?taskId= reads the task owner\'s page', () => {
      const BANG = trangDub()
      const docQuaTask = (app: Hono<Env>, key: Record<string, string>, pageId: string, taskId: string) =>
        app.request(`/api/agent/pages/${pageId}?taskId=${encodeURIComponent(taskId)}`, { headers: key })

      it('admin + a running long_tieng of a user → 200 with the user\'s markdown; without taskId → 404', async () => {
        const { app, post, longTieng, goi, coKeyAlice, coKeyCarol, taoTrangCarol } = await dungWorker()
        const pageId = await taoTrangCarol(BANG)
        const { id } = await (await post(coKeyCarol, longTieng(pageId, 'local:giong-a'))).json()
        await goi(coKeyAlice, `/api/agent/tasks/${id}/nhan`)
        const res = await docQuaTask(app, coKeyAlice, pageId, id)
        expect(res.status).toBe(200)
        const doc = await res.json()
        expect(doc.markdown).toContain('Xin chào')
        expect(doc.meta.id).toBe(pageId)
        expect((await app.request(`/api/agent/pages/${pageId}`, { headers: coKeyAlice })).status).toBe(404)
      })

      it('task not running (cho, then loi) → 400 invalid_body', async () => {
        const { app, post, longTieng, goi, coKeyAlice, coKeyCarol, taoTrangCarol } = await dungWorker()
        const pageId = await taoTrangCarol(BANG)
        const { id } = await (await post(coKeyCarol, longTieng(pageId, 'local:giong-a'))).json()
        const cho = await docQuaTask(app, coKeyAlice, pageId, id)
        expect(cho.status).toBe(400)
        expect(await cho.json()).toEqual({ error: 'invalid_body' })
        await goi(coKeyAlice, `/api/agent/tasks/${id}/nhan`)
        await goi(coKeyAlice, `/api/agent/tasks/${id}/loi`, { thongBao: 'hỏng' })
        expect((await docQuaTask(app, coKeyAlice, pageId, id)).status).toBe(400)
      })

      it('task flipped to loi by the sweeper → still 200 (/xong revives it)', async () => {
        const { app, post, longTieng, goi, coKeyAlice, coKeyCarol, taoTrangCarol, tasks } = await dungWorker()
        const pageId = await taoTrangCarol(BANG)
        const { id } = await (await post(coKeyCarol, longTieng(pageId, 'local:giong-a'))).json()
        await goi(coKeyAlice, `/api/agent/tasks/${id}/nhan`)
        Object.assign(tasks.get(id)!, { trangThai: 'loi' as const, loi: LOI_QUET_TREO })
        expect((await docQuaTask(app, coKeyAlice, pageId, id)).status).toBe(200)
      })

      it('task of another page of the same owner → 400', async () => {
        const { app, post, longTieng, goi, coKeyAlice, coKeyCarol, taoTrangCarol } = await dungWorker()
        const pageA = await taoTrangCarol(BANG)
        const pageB = await taoTrangCarol(BANG)
        const { id } = await (await post(coKeyCarol, longTieng(pageA, 'local:giong-a'))).json()
        await goi(coKeyAlice, `/api/agent/tasks/${id}/nhan`)
        const res = await docQuaTask(app, coKeyAlice, pageB, id)
        expect(res.status).toBe(400)
        expect(await res.json()).toEqual({ error: 'invalid_body' })
      })

      it('unknown or empty taskId → 400', async () => {
        const { app, coKeyAlice, taoTrangCarol } = await dungWorker()
        const pageId = await taoTrangCarol(BANG)
        expect((await docQuaTask(app, coKeyAlice, pageId, 'khong-co')).status).toBe(400)
        expect((await docQuaTask(app, coKeyAlice, pageId, '')).status).toBe(400)
      })

      it('non-admin caller with taskId → 403 at the gate, 400 at the handler', async () => {
        const { app, agent, post, longTieng, goi, coKeyAlice, coKeyCarol, taoTrangCarol } = await dungWorker()
        const pageId = await taoTrangCarol(BANG)
        const { id } = await (await post(coKeyCarol, longTieng(pageId, 'local:giong-a'))).json()
        await goi(coKeyAlice, `/api/agent/tasks/${id}/nhan`)
        expect((await docQuaTask(app, coKeyCarol, pageId, id)).status).toBe(403)
        // The gate keeps /api/agent/pages admin-only; mount the handler bare to
        // prove its own role check (the owner and a stranger are both refused).
        const khongCong = new Hono<Env>()
        khongCong.use('*', async (c, next) => { c.set('username', c.req.header('x-user') ?? ''); await next() })
        registerAgentRoutes(khongCong, agent)
        for (const user of ['dave', 'carol']) {
          const res = await docQuaTask(khongCong, { 'x-user': user }, pageId, id)
          expect(res.status, user).toBe(400)
          expect(await res.json()).toEqual({ error: 'invalid_body' })
        }
      })
    })
  })
})
