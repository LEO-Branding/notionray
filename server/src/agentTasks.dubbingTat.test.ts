import { afterEach, describe, expect, it } from 'vitest'
import { dungApp, taoTrang, VID, donDungApp } from './agentTasks.fixture.js'

// Admin key on purpose: a plain user is stopped by chiAdmin (403) before the handler,
// so only an admin proves the flag itself rejects the task.
describe('agent_tasks — NOTIONRAY_DUBBING tắt', () => {
  afterEach(donDungApp)

  const dung = async (dubbing: boolean) => {
    const ctx = await dungApp({}, null, { dubbing })
    const post = (body: unknown) => ctx.app.request('/api/agent/tasks', {
      method: 'POST', headers: { ...ctx.coKeyAlice, 'content-type': 'application/json' }, body: JSON.stringify(body),
    })
    return { ...ctx, post }
  }
  const url = `https://www.youtube.com/watch?v=${VID}`
  const DUBBING_TAT = { error: 'dubbing_tat', message: 'Dubbing is turned off on this server.' }

  it('long_tieng → 404 dubbing_tat, không ghi hàng task', async () => {
    const { app, coKeyAlice, post, store } = await dung(false)
    const pageId = await taoTrang(app, coKeyAlice)
    const res = await post({ loai: 'long_tieng', pageId, duLieu: { videoId: VID, giong: 'alloy' } })
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual(DUBBING_TAT)
    expect(store.tasks.size).toBe(0)
  })

  it('phu_de mang longTiengSau → 404 dubbing_tat, không ghi hàng task', async () => {
    const { app, coKeyAlice, post, store } = await dung(false)
    const pageId = await taoTrang(app, coKeyAlice)
    const res = await post({ loai: 'phu_de', pageId, duLieu: { url, videoId: VID, longTiengSau: { giong: 'alloy' } } })
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual(DUBBING_TAT)
    expect(store.tasks.size).toBe(0)
  })

  it('phu_de không longTiengSau và viet_bai vẫn tạo được', async () => {
    const { app, coKeyAlice, post, store } = await dung(false)
    const pageId = await taoTrang(app, coKeyAlice)
    expect((await post({ loai: 'phu_de', pageId, duLieu: { url, videoId: VID } })).status).toBe(201)
    expect((await post({ loai: 'viet_bai', pageId, prompt: 'Viết bài' })).status).toBe(201)
    expect(store.tasks.size).toBe(2)
  })

  it('phu_de mang longTiengSau đã có trong kho → /xong 200 nhưng không tạo hàng long_tieng', async () => {
    const { app, coKeyAlice, taskDb, store } = await dung(false)
    const pageId = await taoTrang(app, coKeyAlice)
    // A row stored before the flag was switched off: submit-time rejection cannot cover it.
    await taskDb.taoTask({ id: 'tc-phu-de', username: 'alice', loai: 'phu_de', pageId, prompt: '', duLieu: { url, videoId: VID, longTiengSau: { giong: 'alloy' } }, trangThai: 'cho' })
    const goi = (path: string, body: unknown = {}) => app.request(path, {
      method: 'POST', headers: { ...coKeyAlice, 'content-type': 'application/json' }, body: JSON.stringify(body),
    })
    expect((await goi('/api/agent/tasks/tc-phu-de/nhan')).status).toBe(200)
    const bang = ['| Thời gian | EN | VI |', '| --- | --- | --- |', '| 00:00.0–00:04.2 | Hello | Xin chào |'].join('\n')
    expect((await goi('/api/agent/tasks/tc-phu-de/xong', { markdown: bang })).status).toBe(200)
    const lt = [...store.tasks.values()].filter((t) => t.loai === 'long_tieng')
    expect(lt.filter((t) => t.trangThai === 'cho')).toHaveLength(0)
    // Visible failed row, like the chain's other refusals, so the owner sees why no dubbing followed.
    expect(lt).toMatchObject([{ trangThai: 'loi', loi: 'dubbing_tat' }])
  })

  it('cờ bật → long_tieng vẫn 201', async () => {
    const { app, coKeyAlice, post } = await dung(true)
    const pageId = await taoTrang(app, coKeyAlice)
    expect((await post({ loai: 'long_tieng', pageId, duLieu: { videoId: VID, giong: 'alloy' } })).status).toBe(201)
  })
})
