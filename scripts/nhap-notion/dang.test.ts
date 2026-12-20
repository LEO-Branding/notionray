import { describe, it, expect, vi } from 'vitest'
import { taoTrang, thayNoiDung, ledgerRong, type DepsDang } from './dang'

const ok = (than: unknown, status = 200) => new Response(JSON.stringify(than), { status })

function deps(fetchFn: typeof fetch): DepsDang {
  return { fetchFn, baseUrl: 'https://notion.example', key: 'nk:test:0000', nghi: async () => {} }
}

describe('taoTrang', () => {
  it('gửi title, markdown, parentId và nhãn rồi trả id', async () => {
    const f = vi.fn(async () => ok({ id: 'trang-1' }, 201)) as unknown as typeof fetch
    const id = await taoTrang(
      { title: 'T', markdown: 'nội dung', parentId: 'cha-1', nhan: ['nhap-notion', 'notion-new'] },
      deps(f),
    )
    expect(id).toBe('trang-1')
    const init = (f as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls[0][1]
    expect(JSON.parse(init.body as string)).toEqual({
      title: 'T', markdown: 'nội dung', parentId: 'cha-1', nhan: ['nhap-notion', 'notion-new'],
    })
  })

  it('503 store_failed thì thử lại và thành công ở lần thứ ba', async () => {
    const f = vi.fn()
      .mockResolvedValueOnce(ok({ error: 'store_failed' }, 503))
      .mockResolvedValueOnce(ok({ error: 'store_failed' }, 503))
      .mockResolvedValueOnce(ok({ id: 'trang-2' }, 201)) as unknown as typeof fetch
    await expect(taoTrang({ title: 'T', markdown: 'x' }, deps(f))).resolves.toBe('trang-2')
    expect((f as unknown as { mock: { calls: unknown[] } }).mock.calls).toHaveLength(3)
  })

  it('400 KHÔNG thử lại — body sai thì gọi lại vẫn sai', async () => {
    const f = vi.fn(async () => ok({ error: 'invalid_body' }, 400)) as unknown as typeof fetch
    await expect(taoTrang({ title: 'T', markdown: 'x' }, deps(f))).rejects.toThrow('invalid_body')
    expect((f as unknown as { mock: { calls: unknown[] } }).mock.calls).toHaveLength(1)
  })

  it('bỏ cuộc sau 3 lần 503 liên tiếp', async () => {
    const f = vi.fn(async () => ok({ error: 'store_failed' }, 503)) as unknown as typeof fetch
    await expect(taoTrang({ title: 'T', markdown: 'x' }, deps(f))).rejects.toThrow('store_failed')
    expect((f as unknown as { mock: { calls: unknown[] } }).mock.calls).toHaveLength(3)
  })

  it('markdown vượt 1 MiB byte bị chặn TẠI CHỖ, không gửi đi', async () => {
    const f = vi.fn(async () => ok({ id: 'x' }, 201)) as unknown as typeof fetch
    // 'đ' tốn 2 byte UTF-8 — trần là BYTE, không phải ký tự.
    await expect(taoTrang({ title: 'T', markdown: 'đ'.repeat(600_000) }, deps(f))).rejects.toThrow('quá 1 MiB')
    expect((f as unknown as { mock: { calls: unknown[] } }).mock.calls).toHaveLength(0)
  })
})

describe('thayNoiDung', () => {
  it('gọi PUT content của đúng trang', async () => {
    const f = vi.fn(async () => ok({ ok: true })) as unknown as typeof fetch
    await thayNoiDung('trang-9', 'nội dung mới', deps(f))
    const [url, init] = (f as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls[0]
    expect(url).toBe('https://notion.example/api/agent/pages/trang-9/content')
    expect(init.method).toBe('PUT')
  })
})

describe('ledgerRong', () => {
  it('dựng ledger ba khoang rỗng', () => {
    expect(ledgerRong()).toEqual({ trang: {}, anh: {}, vaLienKet: [] })
  })
})
