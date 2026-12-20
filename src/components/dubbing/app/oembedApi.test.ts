import { beforeEach, describe, expect, it, vi } from 'vitest'
import { layOembed } from './oembedApi'

const { khoa } = vi.hoisted(() => ({ khoa: { hienTai: 'nk:leo:abc' as string | null } }))
vi.mock('../../../sync/syncStore', () => ({
  readSyncSettings: () => ({ apiKey: khoa.hienTai, apiKeyId: 'i', deviceId: 'd', deviceLabel: null }),
}))

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

describe('layOembed', () => {
  beforeEach(() => {
    khoa.hienTai = 'nk:leo:abc'
  })

  it('200 -> { tieuDe, kenh }; sends the bearer key and a timeout signal', async () => {
    const fetchFn = vi.fn().mockResolvedValue(json({ tieuDe: 'Tiêu đề', kenh: 'Kênh' }))
    await expect(layOembed('dQw4w9WgXcQ', fetchFn)).resolves.toEqual({ tieuDe: 'Tiêu đề', kenh: 'Kênh' })
    const [url, init] = fetchFn.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('/api/dubbing/oembed?v=dQw4w9WgXcQ')
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer nk:leo:abc')
    expect(init.signal).toBeInstanceOf(AbortSignal)
  })

  it('502 -> null', async () => {
    const fetchFn = vi.fn().mockResolvedValue(json({ loi: 'x' }, 502))
    await expect(layOembed('dQw4w9WgXcQ', fetchFn)).resolves.toBeNull()
  })

  it('network rejection -> null, never throws', async () => {
    const fetchFn = vi.fn().mockRejectedValue(new TypeError('offline'))
    await expect(layOembed('dQw4w9WgXcQ', fetchFn)).resolves.toBeNull()
  })

  it('no API key -> null without calling fetch', async () => {
    khoa.hienTai = null
    const fetchFn = vi.fn()
    await expect(layOembed('dQw4w9WgXcQ', fetchFn)).resolves.toBeNull()
    expect(fetchFn).not.toHaveBeenCalled()
  })

  it('body without a string tieuDe -> null', async () => {
    const fetchFn = vi.fn().mockResolvedValue(json({ tieuDe: 1 }))
    await expect(layOembed('dQw4w9WgXcQ', fetchFn)).resolves.toBeNull()
  })

  it('non-JSON body -> null', async () => {
    const fetchFn = vi.fn().mockResolvedValue(new Response('oops', { status: 200 }))
    await expect(layOembed('dQw4w9WgXcQ', fetchFn)).resolves.toBeNull()
  })

  it('missing kenh falls back to an empty string', async () => {
    const fetchFn = vi.fn().mockResolvedValue(json({ tieuDe: 'T' }))
    await expect(layOembed('dQw4w9WgXcQ', fetchFn)).resolves.toEqual({ tieuDe: 'T', kenh: '' })
  })
})
