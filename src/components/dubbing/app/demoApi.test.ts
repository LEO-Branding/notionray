import { beforeEach, describe, expect, it, vi } from 'vitest'
import { LoiAi } from '../../../ai/goiAiStream'
import { updateSyncSettings } from '../../../sync/syncStore'
import { boGhimDemo, ghimDemo, layChiTietDemo, layDanhSachDemo, layGhimCuaToi } from './demoApi'

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status })
const fetchTra = (res: Response) => vi.fn(async () => res) as unknown as typeof fetch
const dauHeader = (f: typeof fetch, i = 0) =>
  new Headers((vi.mocked(f).mock.calls[i][1] as RequestInit | undefined)?.headers)

describe('layDanhSachDemo', () => {
  it('maps a 200 list and sends no Authorization header', async () => {
    const f = fetchTra(
      json(200, {
        items: [{ id: 'a', videoId: 'v1', tieuDe: 'T', cacGiong: ['g1'] }],
        giongLocal: [{ id: 'local:x', ten: 'X' }],
      }),
    )
    expect(await layDanhSachDemo(f)).toEqual({
      items: [{ id: 'a', videoId: 'v1', tieuDe: 'T', cacGiong: ['g1'] }],
      giongLocal: [{ id: 'local:x', ten: 'X' }],
    })
    expect(vi.mocked(f).mock.calls[0][0]).toBe('/api/dubbing/demo')
    expect(dauHeader(f).has('authorization')).toBe(false)
  })

  it('drops malformed items', async () => {
    const f = fetchTra(
      json(200, {
        items: [
          { id: 'a', tieuDe: 'no video', cacGiong: [] },
          { id: 'b', videoId: 'v', tieuDe: 'ok', cacGiong: ['g', 3] },
          null,
        ],
        giongLocal: [{ id: 1 }],
      }),
    )
    expect(await layDanhSachDemo(f)).toEqual({
      items: [{ id: 'b', videoId: 'v', tieuDe: 'ok', cacGiong: ['g'] }],
      giongLocal: [],
    })
  })

  it('returns empty on 500, on 404 and on a rejected fetch', async () => {
    const rong = { items: [], giongLocal: [] }
    expect(await layDanhSachDemo(fetchTra(json(500, {})))).toEqual(rong)
    expect(await layDanhSachDemo(fetchTra(json(404, {})))).toEqual(rong)
    expect(await layDanhSachDemo(vi.fn(async () => { throw new Error('net') }) as unknown as typeof fetch)).toEqual(rong)
  })

  it('warns on a failing status or a rejected fetch, but not on 404', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    await layDanhSachDemo(fetchTra(json(404, {})))
    expect(warn).not.toHaveBeenCalled()
    await layDanhSachDemo(fetchTra(json(500, {})))
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('500'))
    await layDanhSachDemo(vi.fn(async () => { throw new Error('net') }) as unknown as typeof fetch)
    expect(warn).toHaveBeenCalledTimes(2)
    warn.mockRestore()
  })
})

describe('layChiTietDemo', () => {
  it('maps a 200 detail', async () => {
    const f = fetchTra(
      json(200, {
        videoId: 'v1',
        tieuDe: 'T',
        doan: [{ batDauMs: 0, ketThucMs: 500, viet: 'xin chào', goc: 'hello' }, { bad: 1 }],
        dubtracks: ['s1', 2],
        giongLocal: [{ id: 'local:x', ten: 'X' }],
      }),
    )
    const r = await layChiTietDemo('abc_-1', f)
    expect(r).toEqual({
      ok: true,
      du: {
        videoId: 'v1',
        tieuDe: 'T',
        doan: [{ batDauMs: 0, ketThucMs: 500, viet: 'xin chào', goc: 'hello' }],
        dubtracks: ['s1'],
        giongLocal: [{ id: 'local:x', ten: 'X' }],
      },
    })
    expect(vi.mocked(f).mock.calls[0][0]).toBe('/api/dubbing/demo/abc_-1')
    expect(dauHeader(f).has('authorization')).toBe(false)
  })

  it('keeps doan null when the server sends null', async () => {
    const r = await layChiTietDemo('a', fetchTra(json(200, { videoId: 'v', tieuDe: '', doan: null, dubtracks: [], giongLocal: [] })))
    expect(r).toMatchObject({ ok: true, du: { doan: null } })
  })

  it('404 is khong_con; 500, bad body and a rejected fetch are loi', async () => {
    expect(await layChiTietDemo('a', fetchTra(json(404, { error: 'khong_tim_thay' })))).toEqual({ ok: false, ma: 'khong_con' })
    expect(await layChiTietDemo('a', fetchTra(json(500, {})))).toEqual({ ok: false, ma: 'loi' })
    expect(await layChiTietDemo('a', fetchTra(json(200, { tieuDe: 'no video id' })))).toEqual({ ok: false, ma: 'loi' })
    expect(await layChiTietDemo('a', vi.fn(async () => { throw new Error('net') }) as unknown as typeof fetch)).toEqual({ ok: false, ma: 'loi' })
  })
})

describe('admin pins', () => {
  beforeEach(() => {
    updateSyncSettings({ apiKey: 'k1' })
  })

  it('layGhimCuaToi maps pageId to demo id with the bearer', async () => {
    const f = fetchTra(json(200, { items: [{ id: 'd1', pageId: 'p1' }, { id: 5 }] }))
    const m = await layGhimCuaToi(f)
    expect([...m]).toEqual([['p1', 'd1']])
    expect(vi.mocked(f).mock.calls[0][0]).toBe('/api/dubbing/ghim')
    expect(dauHeader(f).get('authorization')).toBe('Bearer k1')
  })

  it('layGhimCuaToi returns an empty map on failure and warns', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect((await layGhimCuaToi(fetchTra(json(403, {})))).size).toBe(0)
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('403'))
    warn.mockRestore()
  })

  it('ghimDemo posts pageId and videoId and returns the id', async () => {
    const f = fetchTra(json(200, { id: 'd9' }))
    expect(await ghimDemo('p1', 'v1', f)).toBe('d9')
    const init = vi.mocked(f).mock.calls[0][1] as RequestInit
    expect(init.method).toBe('POST')
    expect(JSON.parse(init.body as string)).toEqual({ pageId: 'p1', videoId: 'v1' })
    expect(dauHeader(f).get('authorization')).toBe('Bearer k1')
  })

  it('ghimDemo throws LoiAi carrying the body ma', async () => {
    const loi = await ghimDemo('p', 'v', fetchTra(json(404, { error: 'khong_co_long_tieng' }))).catch((e) => e)
    expect(loi).toBeInstanceOf(LoiAi)
    expect(loi.ma).toBe('khong_co_long_tieng')
  })

  it('boGhimDemo deletes and throws LoiAi on failure', async () => {
    const f = fetchTra(json(200, { ok: true }))
    await boGhimDemo('d1', f)
    expect(vi.mocked(f).mock.calls[0][0]).toBe('/api/dubbing/ghim/d1')
    expect((vi.mocked(f).mock.calls[0][1] as RequestInit).method).toBe('DELETE')
    await expect(boGhimDemo('d1', fetchTra(json(500, {})))).rejects.toBeInstanceOf(LoiAi)
  })

  it('boGhimDemo treats 404 as already unpinned', async () => {
    await expect(boGhimDemo('d1', fetchTra(json(404, { error: 'khong_tim_thay' })))).resolves.toBeUndefined()
  })
})
