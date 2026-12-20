import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearApiKey, updateSyncSettings } from '../sync/syncStore'
import { LoiLichSu, layMocCuaTrang, taiBanSnapshot } from './lichSuApi'

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

describe('lichSuApi', () => {
  beforeEach(() => { updateSyncSettings({ apiKey: 'nk:leo:test' }) })
  afterEach(() => {
    clearApiKey()
    // `vi.restoreAllMocks()` KHÔNG gỡ stubGlobal (xem Main.test.tsx) — phải gỡ tay.
    vi.unstubAllGlobals()
  })

  it('layMocCuaTrang gọi đúng URL kèm Bearer và trả mảng moc', async () => {
    const moc = [{ kind: 'hourly', name: '2026-09-10T14', takenAt: '2026-09-10T14:00:00.000Z', bytes: 12, hash: 'a' }]
    const fetchGia = vi.fn(async () => json({ moc }))
    vi.stubGlobal('fetch', fetchGia)
    expect(await layMocCuaTrang('p1')).toEqual(moc)
    const [url, init] = fetchGia.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('/api/snapshots/trang/p1')
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer nk:leo:test')
  })

  it('không có apiKey → ném LoiLichSu(status null) và KHÔNG gọi fetch', async () => {
    clearApiKey()
    const fetchGia = vi.fn()
    vi.stubGlobal('fetch', fetchGia)
    await expect(layMocCuaTrang('p1')).rejects.toMatchObject({
      status: null,
      message: 'Chưa bật đồng bộ — lịch sử phiên bản chỉ có khi trang được đồng bộ lên server.',
    })
    expect(fetchGia).not.toHaveBeenCalled()
  })

  it('401 → câu chuẩn về khoá API', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ error: 'unauthorized' }, 401)))
    await expect(layMocCuaTrang('p1')).rejects.toMatchObject({
      status: 401,
      message: 'Khoá API không còn hợp lệ — hãy tạo khoá mới ở mục Đồng bộ.',
    })
  })

  it('HTTP khác 2xx → "Không đọc được lịch sử (HTTP <status>)."', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ error: 'x' }, 500)))
    const loi = await layMocCuaTrang('p1').catch((e: unknown) => e)
    expect(loi).toBeInstanceOf(LoiLichSu)
    expect((loi as LoiLichSu).message).toBe('Không đọc được lịch sử (HTTP 500).')
  })

  it('taiBanSnapshot gọi đúng URL và giải mã base64 ra đúng byte', async () => {
    const fetchGia = vi.fn(async () => json({ kind: 'daily', name: '2026-09-09', dataBase64: btoa(String.fromCharCode(1, 2, 255)) }))
    vi.stubGlobal('fetch', fetchGia)
    const bytes = await taiBanSnapshot('p1', 'daily', '2026-09-09')
    expect(Array.from(bytes)).toEqual([1, 2, 255])
    expect((fetchGia.mock.calls[0] as unknown as [string])[0]).toBe('/api/snapshots/trang/p1/daily/2026-09-09')
  })

  it('moc có phần tử sai khuôn → ném "sai dạng", KHÔNG lọc câm thành danh sách ngắn/rỗng', async () => {
    const dung = { kind: 'hourly', name: 'x', takenAt: '2026-09-10T14:00:00.000Z', bytes: 1, hash: 'a' }
    vi.stubGlobal('fetch', vi.fn(async () => json({ moc: [dung, { ...dung, takenAt: 1725000000 }] })))
    await expect(layMocCuaTrang('p1')).rejects.toMatchObject({ message: 'Server trả dữ liệu lịch sử sai dạng.' })
  })

  it('body không phải JSON (dev không chạy server → Vite trả HTML 200) → câu tiếng Việt, không lộ "Unexpected token"', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<!doctype html>', { status: 200 })))
    await expect(layMocCuaTrang('p1')).rejects.toMatchObject({ message: 'Server trả dữ liệu lịch sử sai dạng.' })
  })

  it('taiBanSnapshot: dataBase64 không phải base64 → LoiLichSu câu tiếng Việt', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ kind: 'daily', name: 'x', dataBase64: '@@không-phải-base64@@' })))
    await expect(taiBanSnapshot('p1', 'daily', 'x')).rejects.toMatchObject({ message: 'Server trả bản chụp sai dạng.' })
  })

  it('taiBanSnapshot: body thiếu dataBase64 → LoiLichSu', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ kind: 'daily', name: 'x' })))
    await expect(taiBanSnapshot('p1', 'daily', 'x')).rejects.toBeInstanceOf(LoiLichSu)
  })
})
