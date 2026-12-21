import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  chuyenDoi, dungApp, taoTrang, VID, donDungApp, trangBang, trangDub, hashCua, manifestDub, HANG_DUB, xoaTrangMem,
} from './agentTasks.fixture.js'

describe('agent_tasks — phu_de mang longTiengSau', () => {
  afterEach(donDungApp)

  const dung = async () => {
    const ctx = await dungApp({}, null, { dubbingMoChoUser: true, longTiengNgay: 3 })
    // Pages go through `/api/agent/pages` (admin only), so carol is promoted just for setup.
    const taoTrangCarol = async () => {
      ctx.roles.carol = 'admin'
      try { return await taoTrang(ctx.app, ctx.coKeyCarol) } finally { ctx.roles.carol = 'user' }
    }
    const post = (key: Record<string, string>, body: unknown) => ctx.app.request('/api/agent/tasks', {
      method: 'POST', headers: { ...key, 'content-type': 'application/json' }, body: JSON.stringify(body),
    })
    const url = `https://www.youtube.com/watch?v=${VID}`
    const phuDeChuoi = (pageId: string, giong: string) => ({ loai: 'phu_de', pageId, duLieu: { url, videoId: VID, longTiengSau: { giong } } })
    const phuDe = (pageId: string) => ({ loai: 'phu_de', pageId, duLieu: { url, videoId: VID } })
    return { ...ctx, taoTrangCarol, post, phuDeChuoi, phuDe }
  }

  it('user + local voice → 201 { id, longTiengSau: true }; stored duLieu keeps the voice', async () => {
    const { post, phuDeChuoi, coKeyCarol, taoTrangCarol, store } = await dung()
    store.giongLocal.add('local:x')
    const res = await post(coKeyCarol, phuDeChuoi(await taoTrangCarol(), 'local:x'))
    expect(res.status).toBe(201)
    const body = await res.json()
    expect(body).toEqual({ id: expect.any(String), longTiengSau: true })
    expect(store.tasks.get(body.id)?.duLieu).toMatchObject({ longTiengSau: { giong: 'local:x' } })
  })

  it('user + discontinued voice id → 400 invalid_body, no task', async () => {
    const { post, phuDeChuoi, coKeyCarol, taoTrangCarol, store } = await dung()
    const res = await post(coKeyCarol, phuDeChuoi(await taoTrangCarol(), 'BV421_vivn_streaming'))
    expect(res.status).toBe(400)
    expect((await res.json()).error).toBe('invalid_body')
    expect(store.tasks.size).toBe(0)
  })

  it('user + OpenAI voice → 403 giong_chi_admin, no task', async () => {
    const { post, phuDeChuoi, coKeyCarol, taoTrangCarol, store } = await dung()
    const res = await post(coKeyCarol, phuDeChuoi(await taoTrangCarol(), 'alloy'))
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: 'giong_chi_admin', message: 'OpenAI voices are for administrators only.' })
    expect(store.tasks.size).toBe(0)
  })

  it('removed local voice → 400 giong_local_khong_con, no task', async () => {
    const { post, phuDeChuoi, coKeyCarol, taoTrangCarol, store } = await dung()
    const res = await post(coKeyCarol, phuDeChuoi(await taoTrangCarol(), 'local:da-xoa'))
    expect(res.status).toBe(400)
    expect((await res.json()).error).toBe('giong_local_khong_con')
    expect(store.tasks.size).toBe(0)
  })

  it('malformed longTiengSau → 400 invalid_body, no task', async () => {
    const { post, phuDeChuoi, coKeyCarol, taoTrangCarol, store } = await dung()
    const res = await post(coKeyCarol, phuDeChuoi(await taoTrangCarol(), 'khong-co'))
    expect(res.status).toBe(400)
    expect((await res.json()).error).toBe('invalid_body')
    expect(store.tasks.size).toBe(0)
  })

  it('phu_de without longTiengSau → 201 body is exactly { id }', async () => {
    const { post, phuDe, coKeyCarol, taoTrangCarol } = await dung()
    const res = await post(coKeyCarol, phuDe(await taoTrangCarol()))
    expect(res.status).toBe(201)
    expect(await res.json()).toEqual({ id: expect.any(String) })
  })

  it('admin + OpenAI voice → 201', async () => {
    const { app, post, phuDeChuoi, coKeyAlice } = await dung()
    const pageId = await taoTrang(app, coKeyAlice)
    const res = await post(coKeyAlice, phuDeChuoi(pageId, 'alloy'))
    expect(res.status).toBe(201)
  })
})

describe('agent_tasks — /xong of a phu_de chains the long_tieng', () => {
  afterEach(() => { vi.restoreAllMocks(); return donDungApp() })

  const GIONG = 'local:giong-a'
  const BANG = '| Thời gian | Gốc | Tiếng Việt |\n| --- | --- | --- |\n| 00:00.0–00:04.2 | Hello | Xin chào |\n'
  const BANG_HAI_HANG = ['| Thời gian | Gốc | Tiếng Việt |', '| --- | --- | --- |', ...HANG_DUB, ''].join('\n')

  const dung = async (tuyChon: { longTiengNgay?: number; dubbingMoChoUser?: boolean } = {}) => {
    const ctx = await dungApp({}, null, { dubbingMoChoUser: tuyChon.dubbingMoChoUser ?? true, longTiengNgay: tuyChon.longTiengNgay ?? 3 })
    const json = { 'content-type': 'application/json' }
    // Pages go through `/api/agent/pages` (admin only), so carol is promoted just for setup.
    const taoTrangCarol = async (markdown = trangBang([]).split('\n').slice(0, 3).join('\n')) => {
      ctx.roles.carol = 'admin'
      try { return await taoTrang(ctx.app, ctx.coKeyCarol, markdown) } finally { ctx.roles.carol = 'user' }
    }
    const post = (key: Record<string, string>, body: unknown) => ctx.app.request('/api/agent/tasks', {
      method: 'POST', headers: { ...key, ...json }, body: JSON.stringify(body),
    })
    const goi = (key: Record<string, string>, path: string, body?: unknown) => ctx.app.request(path, {
      method: 'POST', headers: { ...key, ...json }, body: JSON.stringify(body ?? {}),
    })
    const url = `https://www.youtube.com/watch?v=${VID}`
    const phuDeChuoi = (pageId: string, giong: string = GIONG) => ({ loai: 'phu_de', pageId, duLieu: { url, videoId: VID, longTiengSau: { giong } } })
    const phuDe = (pageId: string) => ({ loai: 'phu_de', pageId, duLieu: { url, videoId: VID } })
    const nhan = async (key: Record<string, string>, id: string) => {
      expect((await goi(key, `/api/agent/tasks/${id}/nhan`)).status).toBe(200)
    }
    const xong = (key: Record<string, string>, id: string, markdown = BANG) =>
      goi(key, `/api/agent/tasks/${id}/xong`, { markdown })
    const longTiengCua = (username: string) => [...ctx.store.tasks.values()].filter((t) => t.username === username && t.loai === 'long_tieng')
    // Submit as carol, claim as the admin worker; returns the phu_de id.
    const guiVaNhan = async (pageId: string, giong?: string) => {
      const { id } = await (await post(ctx.coKeyCarol, phuDeChuoi(pageId, giong))).json()
      await nhan(ctx.coKeyAlice, id)
      return id as string
    }
    return { ...ctx, taoTrangCarol, post, goi, phuDeChuoi, phuDe, nhan, xong, longTiengCua, guiVaNhan }
  }

  it('chained phu_de /xong → exactly one long_tieng for the owner, pending, with the voice', async () => {
    const { app, xong, guiVaNhan, taoTrangCarol, longTiengCua, coKeyAlice } = await dung()
    const pageId = await taoTrangCarol()
    const id = await guiVaNhan(pageId)
    expect((await xong(coKeyAlice, id)).status).toBe(200)
    const lt = longTiengCua('carol')
    expect(lt).toHaveLength(1)
    expect(lt[0]).toMatchObject({ username: 'carol', trangThai: 'cho', pageId, duLieu: { videoId: VID, giong: GIONG } })
    const cho = await (await app.request('/api/agent/tasks?trangThai=cho', { headers: coKeyAlice })).json()
    expect(cho.tasks.map((t: { id: string }) => t.id)).toContain(lt[0].id)
  })

  it('second /xong of the same task (409) creates nothing more', async () => {
    const { xong, guiVaNhan, taoTrangCarol, longTiengCua, coKeyAlice } = await dung()
    const id = await guiVaNhan(await taoTrangCarol())
    expect((await xong(coKeyAlice, id)).status).toBe(200)
    expect((await xong(coKeyAlice, id)).status).toBe(409)
    expect(longTiengCua('carol')).toHaveLength(1)
  })

  it('phu_de without longTiengSau → no long_tieng', async () => {
    const { post, phuDe, nhan, xong, taoTrangCarol, longTiengCua, coKeyAlice, coKeyCarol } = await dung()
    const { id } = await (await post(coKeyCarol, phuDe(await taoTrangCarol()))).json()
    await nhan(coKeyAlice, id)
    expect((await xong(coKeyAlice, id)).status).toBe(200)
    expect(longTiengCua('carol')).toHaveLength(0)
  })

  it('cap reached at chain time → one long_tieng row loi het_luot_ngay; /xong still 200', async () => {
    const { post, xong, guiVaNhan, taoTrangCarol, longTiengCua, taskDb, coKeyAlice, coKeyCarol } = await dung({ longTiengNgay: 1 })
    const pageId = await taoTrangCarol()
    const id = await guiVaNhan(pageId)
    // The cap is hit after the phu_de was accepted: its POST is cap-checked too.
    const trangKhac = await taoTrangCarol()
    expect((await post(coKeyCarol, { loai: 'long_tieng', pageId: trangKhac, duLieu: { videoId: VID, giong: 'local:giong-b' } })).status).toBe(201)
    expect((await xong(coKeyAlice, id)).status).toBe(200)
    const ltMoi = longTiengCua('carol').filter((t) => t.pageId === pageId)
    expect(ltMoi).toHaveLength(1)
    expect(ltMoi[0]).toMatchObject({ trangThai: 'loi', loi: 'het_luot_ngay' })
    expect(await taskDb.demTaskWorker24h('carol')).toBe(1)
  })

  it('owner demoted from admin before /xong with an OpenAI voice → long_tieng row loi giong_chi_admin; /xong still 200', async () => {
    const { post, xong, nhan, phuDeChuoi, taoTrangCarol, longTiengCua, roles, store, taskDb, coKeyAlice, coKeyCarol } = await dung()
    const pageId = await taoTrangCarol()
    roles.carol = 'admin'
    const { id } = await (await post(coKeyCarol, phuDeChuoi(pageId, 'alloy'))).json()
    roles.carol = 'user'
    await nhan(coKeyAlice, id)
    expect((await xong(coKeyAlice, id)).status).toBe(200)
    const lt = longTiengCua('carol')
    expect(lt).toHaveLength(1)
    expect(lt[0]).toMatchObject({ pageId, trangThai: 'loi', loi: 'giong_chi_admin' })
    expect(await taskDb.demTaskWorker24h('carol')).toBe(0)
    expect([...store.tasks.values()].filter((t) => t.trangThai === 'cho')).toHaveLength(0)
  })

  it('DUBBING_MO_CHO_USER off at /xong for a non-admin owner → long_tieng row loi forbidden, nothing queued; /xong still 200', async () => {
    const { post, xong, nhan, phuDeChuoi, taoTrangCarol, longTiengCua, roles, store, taskDb, coKeyAlice, coKeyCarol } = await dung({ dubbingMoChoUser: false })
    const pageId = await taoTrangCarol()
    // With the flag off only an admin can submit; carol loses the role before /xong.
    roles.carol = 'admin'
    const { id } = await (await post(coKeyCarol, phuDeChuoi(pageId))).json()
    roles.carol = 'user'
    await nhan(coKeyAlice, id)
    expect((await xong(coKeyAlice, id)).status).toBe(200)
    const lt = longTiengCua('carol')
    expect(lt).toHaveLength(1)
    expect(lt[0]).toMatchObject({ pageId, trangThai: 'loi', loi: 'forbidden' })
    expect(await taskDb.demTaskWorker24h('carol')).toBe(0)
    expect([...store.tasks.values()].filter((t) => t.trangThai === 'cho')).toHaveLength(0)
  })

  it('reuse hit → long_tieng with dungLaiTu, page gets the dubtrack, not counted', async () => {
    const { xong, guiVaNhan, taoTrangCarol, longTiengCua, taskDb, store, coKeyAlice } = await dung()
    const pageA = await taoTrangCarol(trangDub())
    store.files.add('f1')
    store.refs.push({ fileId: 'f1', owner: 'carol', pageId: pageA, taskId: null, videoId: VID, giong: GIONG, bangHash: hashCua() })
    store.docs.set(`carol/page:${pageA}`, chuyenDoi.suaNoiDungUpdate(
      null, chuyenDoi.markdownToBlocks(trangDub('Xin chào', manifestDub(['f1'], GIONG))), 'replace'))
    const pageB = await taoTrangCarol()
    const id = await guiVaNhan(pageB)
    expect((await xong(coKeyAlice, id, BANG_HAI_HANG)).status).toBe(200)
    const lt = longTiengCua('carol').filter((t) => t.pageId === pageB)
    expect(lt).toHaveLength(1)
    expect(lt[0]).toMatchObject({ dungLaiTu: pageA, trangThai: 'xong' })
    expect(store.refs.filter((r) => r.pageId === pageB && r.taskId === lt[0].id)).toHaveLength(1)
    expect(await taskDb.demTaskWorker24h('carol')).toBe(0)
  })

  it('existing local voice → one pending long_tieng carrying that voice', async () => {
    const { xong, guiVaNhan, taoTrangCarol, longTiengCua, store, coKeyAlice } = await dung()
    store.giongLocal.add('local:x')
    const pageId = await taoTrangCarol()
    const id = await guiVaNhan(pageId, 'local:x')
    expect((await xong(coKeyAlice, id)).status).toBe(200)
    const lt = longTiengCua('carol')
    expect(lt).toHaveLength(1)
    expect(lt[0]).toMatchObject({ pageId, trangThai: 'cho', duLieu: { giong: 'local:x' } })
  })

  it('reuse with the daily cap already spent still reuses', async () => {
    const { post, xong, guiVaNhan, taoTrangCarol, longTiengCua, taskDb, store, coKeyAlice, coKeyCarol } = await dung({ longTiengNgay: 1 })
    const pageA = await taoTrangCarol(trangDub())
    store.files.add('f1')
    store.refs.push({ fileId: 'f1', owner: 'carol', pageId: pageA, taskId: null, videoId: VID, giong: GIONG, bangHash: hashCua() })
    store.docs.set(`carol/page:${pageA}`, chuyenDoi.suaNoiDungUpdate(
      null, chuyenDoi.markdownToBlocks(trangDub('Xin chào', manifestDub(['f1'], GIONG))), 'replace'))
    const pageB = await taoTrangCarol()
    const id = await guiVaNhan(pageB)
    const trangKhac = await taoTrangCarol()
    expect((await post(coKeyCarol, { loai: 'long_tieng', pageId: trangKhac, duLieu: { videoId: VID, giong: 'local:giong-b' } })).status).toBe(201)
    expect(await taskDb.demTaskWorker24h('carol')).toBe(1)
    expect((await xong(coKeyAlice, id, BANG_HAI_HANG)).status).toBe(200)
    const lt = longTiengCua('carol').filter((t) => t.pageId === pageB)
    expect(lt).toHaveLength(1)
    expect(lt[0]).toMatchObject({ dungLaiTu: pageA, trangThai: 'xong' })
    expect(await taskDb.demTaskWorker24h('carol')).toBe(1)
  })

  it('/xong of a long_tieng task does not chain another one', async () => {
    const { post, nhan, xong, taoTrangCarol, longTiengCua, store, coKeyAlice, coKeyCarol } = await dung()
    const pageId = await taoTrangCarol(trangDub())
    store.files.add('f1')
    const { id } = await (await post(coKeyCarol, { loai: 'long_tieng', pageId, duLieu: { videoId: VID, giong: GIONG } })).json()
    await nhan(coKeyAlice, id)
    expect((await xong(coKeyAlice, id, manifestDub(['f1'], GIONG))).status).toBe(200)
    expect(longTiengCua('carol')).toHaveLength(1)
  })

  it('local voice removed before /xong → long_tieng row loi giong_local_khong_con', async () => {
    const { xong, guiVaNhan, taoTrangCarol, longTiengCua, store, taskDb, coKeyAlice } = await dung()
    store.giongLocal.add('local:x')
    const pageId = await taoTrangCarol()
    const id = await guiVaNhan(pageId, 'local:x')
    store.giongLocal.delete('local:x')
    expect((await xong(coKeyAlice, id)).status).toBe(200)
    const lt = longTiengCua('carol')
    expect(lt).toHaveLength(1)
    expect(lt[0]).toMatchObject({ pageId, trangThai: 'loi', loi: 'giong_local_khong_con' })
    expect(await taskDb.demTaskWorker24h('carol')).toBe(0)
  })

  it('page deleted before /xong → 404, no long_tieng', async () => {
    const { xong, guiVaNhan, taoTrangCarol, longTiengCua, hocuspocus, coKeyAlice } = await dung()
    const pageId = await taoTrangCarol()
    const id = await guiVaNhan(pageId)
    await xoaTrangMem(hocuspocus, 'carol', pageId)
    expect((await xong(coKeyAlice, id)).status).toBe(404)
    expect(longTiengCua('carol')).toHaveLength(0)
  })

  it('taoTaskLongTieng throws → /xong still 200, error logged', async () => {
    const { xong, guiVaNhan, taoTrangCarol, longTiengCua, coKeyAlice } = await dung()
    const id = await guiVaNhan(await taoTrangCarol())
    // createId is the first call of taoTaskLongTieng and nothing else on /xong uses it.
    // layChuyenDoi() returns a fresh spread of the shared module on every call, so the spy goes on the module.
    vi.spyOn(chuyenDoi, 'createId').mockImplementationOnce(() => { throw new Error('boom') })
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect((await xong(coKeyAlice, id)).status).toBe(200)
    expect(longTiengCua('carol')).toHaveLength(0)
    expect(err).toHaveBeenCalledWith('[agent-tasks] chain long_tieng failed', expect.objectContaining({ username: 'carol', pageId: expect.any(String) }), expect.any(Error))
  })

  it('admin own chained phu_de → long_tieng created without the cap', async () => {
    const { app, post, nhan, xong, phuDeChuoi, longTiengCua, taskDb, coKeyAlice } = await dung({ longTiengNgay: 1 })
    const otra = await taoTrang(app, coKeyAlice)
    expect((await post(coKeyAlice, { loai: 'long_tieng', pageId: otra, duLieu: { videoId: VID, giong: 'alloy' } })).status).toBe(201)
    const pageId = await taoTrang(app, coKeyAlice, trangBang([]).split('\n').slice(0, 3).join('\n'))
    const { id } = await (await post(coKeyAlice, phuDeChuoi(pageId, 'alloy'))).json()
    await nhan(coKeyAlice, id)
    expect((await xong(coKeyAlice, id)).status).toBe(200)
    const lt = longTiengCua('alice').filter((t) => t.pageId === pageId)
    expect(lt).toHaveLength(1)
    expect(lt[0]).toMatchObject({ trangThai: 'cho', duLieu: { giong: 'alloy' } })
    expect(await taskDb.demTaskWorker24h('alice')).toBe(2)
  })
})
