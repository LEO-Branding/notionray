import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest'
import { updateSyncSettings } from '../sync/syncStore'
import { layTranTrang } from './tranInfo'

beforeEach(() => {
  localStorage.clear()
})
afterEach(() => {
  vi.unstubAllGlobals()
})

describe('layTranTrang', () => {
  it('chưa có khoá API → null, KHÔNG gọi fetch', async () => {
    const fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy)
    expect(await layTranTrang()).toBeNull()
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('có khoá, server trả tran.trang → đúng số đó, gửi kèm Bearer VÀ signal timeout', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:abc' })
    const fetchSpy = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ tran: { trang: 500, tepMb: 200, linkCongKhai: 100 } }),
    })
    vi.stubGlobal('fetch', fetchSpy)
    expect(await layTranTrang()).toBe(500)
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/me',
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: 'Bearer nk:leo:abc' }),
        signal: expect.any(AbortSignal),
      }),
    )
  })

  it('HTTP lỗi (vd 401 khoá hết hạn) → null, không ném', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:abc' })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, json: async () => ({}) }))
    expect(await layTranTrang()).toBeNull()
  })

  it('mất mạng (fetch reject) → null, không ném', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:abc' })
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network down')))
    expect(await layTranTrang()).toBeNull()
  })

  // Timeout PHẢI rơi về cùng nhánh null như mọi lỗi
  // khác — nơi gọi (App.tsx) vẫn phải bắn được toast (bản không số), không
  // được coi timeout khác biệt để rồi lỡ tay ném ra ngoài `layTranTrang`.
  // Mô phỏng đúng lỗi mà `AbortSignal.timeout()` sinh ra khi hết giờ (không
  // chờ 3s thật — jsdom/undici ném `DOMException(..., 'TimeoutError')` khi
  // signal đã abort, ở đây giả lập thẳng bằng reject cùng loại lỗi).
  it('quá 3s (AbortSignal.timeout hết giờ) → null, không ném', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:abc' })
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new DOMException('The operation timed out.', 'TimeoutError')),
    )
    expect(await layTranTrang()).toBeNull()
  })

  it('thân JSON méo (thiếu tran.trang, hoặc không phải số) → null', async () => {
    updateSyncSettings({ apiKey: 'nk:leo:abc' })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ tran: {} }) }))
    expect(await layTranTrang()).toBeNull()
  })
})
