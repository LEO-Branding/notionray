import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  dungApp,
  taoTrang,
  donDungApp,
} from './agentTasks.fixture.js'

describe('tien-do (progressive dub)', () => {
  let app: Awaited<ReturnType<typeof dungApp>>['app']
  let coKeyAlice: Awaited<ReturnType<typeof dungApp>>['coKeyAlice']
  let store: Awaited<ReturnType<typeof dungApp>>['store']

  beforeEach(async () => {
    ;({ app, coKeyAlice, store } = await dungApp())
    for (const f of ['f1', 'f2', 'f3']) store.files.add(f)
  })
  afterEach(donDungApp)

  const json = { 'content-type': 'application/json' }
  const segmento = (i: number, file: number, playStart: number) => ({ i, file, offset: 0, dur: 1000, playStart, playDur: 1000 })
  const manifest = (ids: string[], playStarts: number[] = ids.map((_, k) => k * 1000)) => ({
    videoId: 'dQw4w9WgXcQ', giong: 'alloy', taoLuc: '2026-09-21T00:00:00.000Z', phienBan: 2,
    files: ids.map((id) => ({ id, url: '/api/files/' + id, ms: 1000 })),
    segments: playStarts.map((p, k) => segmento(k, k, p)),
  })
  const taoTask = async (than: object = { loai: 'long_tieng', prompt: '', duLieu: { videoId: 'dQw4w9WgXcQ', giong: 'alloy' } }, nhan = true) => {
    const pageId = await taoTrang(app, coKeyAlice, 'Nội dung mồi')
    const { id } = await (await app.request('/api/agent/tasks', {
      method: 'POST', headers: { ...coKeyAlice, ...json }, body: JSON.stringify({ ...than, pageId }),
    })).json()
    if (nhan) await app.request(`/api/agent/tasks/${id}/nhan`, { method: 'POST', headers: coKeyAlice })
    return id as string
  }
  const tienDo = (id: string, body: unknown) => app.request(`/api/agent/tasks/${id}/tien-do`, {
    method: 'POST', headers: { ...coKeyAlice, ...json }, body: typeof body === 'string' ? body : JSON.stringify(body),
  })
  const layTask = async (id: string) => (await (await app.request(`/api/agent/tasks/${id}`, { headers: coKeyAlice })).json()).task

  it('200 and GET shows ketQuaTam while running', async () => {
    const id = await taoTask()
    expect((await layTask(id)).ketQuaTam).toBeUndefined()
    const res = await tienDo(id, { manifest: manifest(['f1']) })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({})
    expect((await layTask(id)).ketQuaTam).toEqual(manifest(['f1']))
  })

  it('an identical repost → 200; an extending repost replaces the stored manifest', async () => {
    const id = await taoTask()
    expect((await tienDo(id, { manifest: manifest(['f1']) })).status).toBe(200)
    expect((await tienDo(id, { manifest: manifest(['f1']) })).status).toBe(200)
    expect((await tienDo(id, { manifest: manifest(['f1', 'f2']) })).status).toBe(200)
    expect((await layTask(id)).ketQuaTam.files).toHaveLength(2)
  })

  it('a non-extending repost → 409 khong_noi_tiep, stored manifest unchanged', async () => {
    const id = await taoTask()
    await tienDo(id, { manifest: manifest(['f1', 'f2']) })
    const res = await tienDo(id, { manifest: manifest(['f1', 'f3']) })
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: 'khong_noi_tiep' })
    expect((await layTask(id)).ketQuaTam).toEqual(manifest(['f1', 'f2']))
  })

  it('task still in cho → 409 khong_dang_chay', async () => {
    const id = await taoTask(undefined, false)
    const res = await tienDo(id, { manifest: manifest(['f1']) })
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: 'khong_dang_chay' })
  })

  it('a phu_de task → 409 khong_dang_chay', async () => {
    const id = await taoTask({ loai: 'phu_de', prompt: '', duLieu: { url: 'https://youtu.be/dQw4w9WgXcQ', videoId: 'dQw4w9WgXcQ' } })
    const res = await tienDo(id, { manifest: manifest(['f1']) })
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: 'khong_dang_chay' })
  })

  it('unknown task → 404 not_found', async () => {
    const res = await tienDo('khong-co', { manifest: manifest(['f1']) })
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ error: 'not_found' })
  })

  it('a file id the owner does not have → 400 file_khong_ton_tai, nothing stored', async () => {
    const id = await taoTask()
    const res = await tienDo(id, { manifest: manifest(['f1', 'khong-co']) })
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'file_khong_ton_tai' })
    expect((await layTask(id)).ketQuaTam).toBeUndefined()
    expect((await layTask(id)).trangThai).toBe('dang_chay')
  })

  it('a manifest over 1 MiB → 413 payload_too_large', async () => {
    const id = await taoTask()
    const m = { ...manifest(['f1']), rac: 'x'.repeat(1024 * 1024) }
    const res = await tienDo(id, { manifest: m })
    expect(res.status).toBe(413)
    expect(await res.json()).toEqual({ error: 'payload_too_large' })
  })

  it('bad bodies → 400 invalid_body', async () => {
    const id = await taoTask()
    for (const body of ['{', '[]', {}, { manifest: 'x' }, { manifest: null }, { manifest: { ...manifest(['f1']), videoId: 'x' } }]) {
      const res = await tienDo(id, body)
      expect(res.status, JSON.stringify(body)).toBe(400)
      expect(await res.json()).toEqual({ error: 'invalid_body' })
    }
  })

  it('an appended segment whose playStart is below the previous one → 400 invalid_body', async () => {
    const id = await taoTask()
    await tienDo(id, { manifest: manifest(['f1', 'f2'], [0, 1000]) })
    const res = await tienDo(id, { manifest: manifest(['f1', 'f2', 'f3'], [0, 1000, 500]) })
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'invalid_body' })
  })

  // Two overlapping posts. Whichever read the old value last must
  // not overwrite a longer manifest that landed in between.
  it('a shorter post that loses the race → 409 khong_noi_tiep, the longer manifest stays', async () => {
    const id = await taoTask()
    store.chenGhiTam.truoc = (t) => { store.tasks.get(t)!.ketQuaTam = manifest(['f1', 'f2']) }
    const res = await tienDo(id, { manifest: manifest(['f1']) })
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: 'khong_noi_tiep' })
    expect((await layTask(id)).ketQuaTam).toEqual(manifest(['f1', 'f2']))
  })

  it('a longer post that loses the race to a shorter one still lands (re-read, still extends)', async () => {
    const id = await taoTask()
    store.chenGhiTam.truoc = (t) => { store.tasks.get(t)!.ketQuaTam = manifest(['f1']) }
    const res = await tienDo(id, { manifest: manifest(['f1', 'f2']) })
    expect(res.status).toBe(200)
    expect((await layTask(id)).ketQuaTam).toEqual(manifest(['f1', 'f2']))
  })

  it('the task leaves dang_chay during the post → 409 khong_dang_chay', async () => {
    const id = await taoTask()
    store.chenGhiTam.truoc = (t) => { Object.assign(store.tasks.get(t)!, { trangThai: 'loi', loi: 'x', ketQuaTam: null }) }
    const res = await tienDo(id, { manifest: manifest(['f1']) })
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: 'khong_dang_chay' })
  })

  // The worker logs the code; a bare 500 carries none.
  it.each(['tam', 'loc'] as const)('Postgres throws (%s) → 503 store_failed', async (cho) => {
    const id = await taoTask()
    store.loiRefs[cho] = true
    const res = await tienDo(id, { manifest: manifest(['f1']) })
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({ error: 'store_failed' })
    expect((await layTask(id)).trangThai).toBe('dang_chay')
  })

  // A final manifest that rewrites the partial one is logged, not
  // rejected — /xong is the worker's last call, a 4xx would throw the dub away.
  it.each([
    ['does not extend', ['f1', 'f3'], true],
    ['extends', ['f1', 'f2', 'f3'], false],
  ] as const)('/xong with a final manifest that %s the partial one → 200 (files %s)', async (_, ids, canhBao) => {
    const id = await taoTask()
    await tienDo(id, { manifest: manifest(['f1', 'f2']) })
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const md = '## Lồng tiếng\n\n```dubtrack\n' + JSON.stringify(manifest([...ids])) + '\n```\n'
      const xong = await app.request(`/api/agent/tasks/${id}/xong`, {
        method: 'POST', headers: { ...coKeyAlice, ...json }, body: JSON.stringify({ markdown: md }),
      })
      expect(xong.status).toBe(200)
      const daCanhBao = warn.mock.calls.some((c) => String(c[0]).includes('does not extend the partial'))
      expect(daCanhBao).toBe(canhBao)
    } finally {
      warn.mockRestore()
    }
  })

  it('after /xong the partial manifest is gone from GET and tien-do → 409', async () => {
    const id = await taoTask()
    await tienDo(id, { manifest: manifest(['f1']) })
    const md = '## Lồng tiếng\n\n```dubtrack\n' + JSON.stringify(manifest(['f1'])) + '\n```\n'
    const xong = await app.request(`/api/agent/tasks/${id}/xong`, {
      method: 'POST', headers: { ...coKeyAlice, ...json }, body: JSON.stringify({ markdown: md }),
    })
    expect(xong.status).toBe(200)
    const task = await layTask(id)
    expect(task.trangThai).toBe('xong')
    expect(task.ketQuaTam).toBeUndefined()
    expect((await tienDo(id, { manifest: manifest(['f1']) })).status).toBe(409)
  })
})
