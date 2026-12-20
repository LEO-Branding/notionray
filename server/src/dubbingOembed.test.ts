import { Hono } from 'hono'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { dungApp, donDungApp } from './agentTasks.fixture.js'
import { registerDubbingOembedRoutes, taoOembed } from './dubbingOembed.js'
import type { Env } from './env.js'

const VID = 'dQw4w9WgXcQ'
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status })

function fetchGia(tra: () => Response | Promise<Response> = () => json({ title: 'A', author_name: 'K' })) {
  return vi.fn<typeof fetch>(async () => tra())
}

describe('taoOembed', () => {
  it('tra tieu de va kenh', async () => {
    const f = fetchGia()
    expect(await taoOembed({ fetchFn: f })(VID)).toEqual({ tieuDe: 'A', kenh: 'K' })
    expect(f.mock.calls[0][0]).toBe(
      'https://www.youtube.com/oembed?format=json&url=https%3A%2F%2Fwww.youtube.com%2Fwatch%3Fv%3DdQw4w9WgXcQ',
    )
  })

  it('cat tieu de 300', async () => {
    const f = fetchGia(() => json({ title: 'x'.repeat(400), author_name: 'k'.repeat(250) }))
    const r = await taoOembed({ fetchFn: f })(VID)
    expect(r?.tieuDe).toHaveLength(300)
    expect(r?.kenh).toHaveLength(200)
  })

  it('thieu author_name', async () => {
    const f = fetchGia(() => json({ title: 'A' }))
    expect(await taoOembed({ fetchFn: f })(VID)).toEqual({ tieuDe: 'A', kenh: '' })
  })

  it.each([
    ['404', () => json({}, 404)],
    ['500', () => json({}, 500)],
    ['fetch reject', () => { throw new Error('mang') }],
    ['not json', () => new Response('not json')],
    ['title khong phai chuoi', () => json({ title: 5 })],
  ] as const)('loi => null: %s', async (_ten, tra) => {
    const aviso = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      expect(await taoOembed({ fetchFn: fetchGia(tra) })(VID)).toBeNull()
      expect(aviso).toHaveBeenCalledTimes(1)
      expect(aviso.mock.calls[0][1]).toMatchObject({ videoId: VID })
    } finally {
      aviso.mockRestore()
    }
  })

  it('log: trang thai upstream di kem; cache hit khong log', async () => {
    const aviso = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      await taoOembed({ fetchFn: fetchGia(() => json({}, 404)) })(VID)
      expect(aviso).toHaveBeenCalledWith('[dubbing-oembed] upstream status', { videoId: VID, status: 404 })
      aviso.mockClear()
      const lay = taoOembed({ fetchFn: fetchGia() })
      await lay(VID)
      await lay(VID)
      expect(aviso).not.toHaveBeenCalled()
    } finally {
      aviso.mockRestore()
    }
  })

  it('timeout', async () => {
    const aviso = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const f = vi.fn<typeof fetch>((_u, init) => new Promise((_res, rej) => {
      init?.signal?.addEventListener('abort', () => rej(new Error('abort')))
    }))
    expect(await taoOembed({ fetchFn: f, timeoutMs: 20 })(VID)).toBeNull()
    expect(aviso).toHaveBeenCalledTimes(1)
    aviso.mockRestore()
  })

  it('cache: hai lan goi chi mot fetch, loi khong duoc cache', async () => {
    const f = fetchGia()
    const lay = taoOembed({ fetchFn: f })
    await lay(VID)
    await lay(VID)
    expect(f).toHaveBeenCalledTimes(1)

    const aviso = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const loi = fetchGia(() => json({}, 500))
    const layLoi = taoOembed({ fetchFn: loi })
    await layLoi(VID)
    await layLoi(VID)
    expect(loi).toHaveBeenCalledTimes(2)
    aviso.mockRestore()
  })

  it('het han 24h', async () => {
    const f = fetchGia()
    let t = 1000
    const lay = taoOembed({ fetchFn: f, now: () => t })
    await lay(VID)
    t += 86_400_001
    await lay(VID)
    expect(f).toHaveBeenCalledTimes(2)
  })

  it('LRU: day thi bo muc cu nhat chua dung', async () => {
    const f = fetchGia()
    const lay = taoOembed({ fetchFn: f, toiDa: 2 })
    const dem = (id: string) => f.mock.calls.filter((c) => String(c[0]).includes(id)).length
    const [A, B, C] = ['AAAAAAAAAAA', 'BBBBBBBBBBB', 'CCCCCCCCCCC']
    await lay(A)
    await lay(B)
    await lay(A)
    await lay(C)
    expect(dem(A)).toBe(1)
    await lay(A)
    expect(dem(A)).toBe(1)
    await lay(B)
    expect(dem(B)).toBe(2)
  })

  it('RangeError khi timeoutMs khong hop le', () => {
    expect(() => taoOembed({ timeoutMs: 0 })).toThrow(RangeError)
    expect(() => taoOembed({ timeoutMs: Number.NaN })).toThrow(RangeError)
  })
})

describe('registerDubbingOembedRoutes', () => {
  function dung(gate403 = false, layOembed = vi.fn(async () => ({ tieuDe: 'T', kenh: 'K' }) as { tieuDe: string; kenh: string } | null)) {
    const app = new Hono<Env>()
    registerDubbingOembedRoutes(app, {
      bearer: async (c, next) => { c.set('username', 'U'); await next() },
      gate: async (c, next) => (gate403 ? c.json({ error: 'forbidden' }, 403) : next()),
      layOembed,
    })
    return { app, layOembed }
  }

  it('200 voi tieuDe va kenh', async () => {
    const { app } = dung()
    const res = await app.request(`/api/dubbing/oembed?v=${VID}`)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ tieuDe: 'T', kenh: 'K' })
  })

  it.each(['/api/dubbing/oembed?v=bad', '/api/dubbing/oembed'])('400 invalid_video: %s', async (url) => {
    const { app, layOembed } = dung()
    const res = await app.request(url)
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'invalid_video' })
    expect(layOembed).not.toHaveBeenCalled()
  })

  it('layOembed null => 502 oembed_loi', async () => {
    const { app } = dung(false, vi.fn(async () => null))
    const res = await app.request(`/api/dubbing/oembed?v=${VID}`)
    expect(res.status).toBe(502)
    expect(await res.json()).toEqual({ error: 'oembed_loi' })
  })

  it('gate 403 => layOembed khong duoc goi', async () => {
    const { app, layOembed } = dung(true)
    expect((await app.request(`/api/dubbing/oembed?v=${VID}`)).status).toBe(403)
    expect(layOembed).not.toHaveBeenCalled()
  })
})

describe('buildApp /api/dubbing/oembed', () => {
  afterEach(donDungApp)
  const url = `/api/dubbing/oembed?v=${VID}`

  it('khong bearer => 401', async () => {
    const { app } = await dungApp()
    expect((await app.request(url)).status).toBe(401)
  })

  it('user thuong + co bat + oembedFetch tiem vao => 200', async () => {
    const f = fetchGia()
    const { app, coKeyCarol } = await dungApp({}, null, { dubbingMoChoUser: true, oembedFetch: f })
    const res = await app.request(url, { headers: coKeyCarol })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ tieuDe: 'A', kenh: 'K' })
  })

  it('user thuong + co tat => 403, khong goi upstream', async () => {
    const f = fetchGia()
    const { app, coKeyCarol } = await dungApp({}, null, { oembedFetch: f })
    expect((await app.request(url, { headers: coKeyCarol })).status).toBe(403)
    expect(f).not.toHaveBeenCalled()
  })
})
