import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchCoKey } from './fetchCoKey'
import { SYNC_KEY } from './syncStore'

describe('fetchCoKey', () => {
  afterEach(() => {
    localStorage.clear()
    vi.restoreAllMocks()
  })
  it('có key → gắn Authorization Bearer, giữ nguyên header khác', async () => {
    localStorage.setItem(
      SYNC_KEY,
      JSON.stringify({ apiKey: 'nk:U:abc', apiKeyId: 'i', deviceId: 'd', deviceLabel: null }),
    )
    const f = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}'))
    await fetchCoKey('/api/keys', { method: 'POST', headers: { 'content-type': 'application/json' } })
    const init = f.mock.calls[0]?.[1]
    const h = new Headers(init?.headers)
    expect(h.get('authorization')).toBe('Bearer nk:U:abc')
    expect(h.get('content-type')).toBe('application/json')
  })
  it('không có key → không gắn header', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}'))
    await fetchCoKey('/api/keys')
    expect(new Headers(f.mock.calls[0]?.[1]?.headers).get('authorization')).toBeNull()
  })
})
