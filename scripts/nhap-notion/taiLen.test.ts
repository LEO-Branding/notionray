import path from 'node:path'
import { describe, it, expect, vi } from 'vitest'
import { taiMediaVaThay, type DepsTaiLen } from './taiLen'

function deps(phu: Partial<DepsTaiLen> = {}): DepsTaiLen {
  return {
    fetchFn: vi.fn(async () => new Response(JSON.stringify({ url: '/api/files/abc' }), { status: 200 })),
    baseUrl: 'https://notion.example',
    key: 'nk:test:0000',
    khoAnh: {},
    docFile: () => ({ duLieu: new Uint8Array([1, 2, 3]), kichThuoc: 3 }),
    ...phu,
  }
}

describe('taiMediaVaThay', () => {
  it('thay đường dẫn cục bộ bằng URL server trả về', async () => {
    const kq = await taiMediaVaThay('![a](image%201.png)', [{ token: 'image%201.png', dich: 'image 1.png' }], '/goc', deps())
    expect(kq.markdown).toBe('![a](/api/files/abc)')
    expect(kq.boQua).toEqual([])
  })

  it('không tải lại ảnh đã có trong kho — mỗi file chỉ lên server một lần', async () => {
    const d = deps({ khoAnh: { [path.resolve('/goc', 'image 1.png')]: '/api/files/cu' } })
    const kq = await taiMediaVaThay('![a](image%201.png)', [{ token: 'image%201.png', dich: 'image 1.png' }], '/goc', d)
    expect(kq.markdown).toBe('![a](/api/files/cu)')
    expect(d.fetchFn).not.toHaveBeenCalled()
  })

  it('video thành dòng ghi chú, không gọi mạng', async () => {
    const d = deps()
    const kq = await taiMediaVaThay('![v](clip.mp4)', [{ token: 'clip.mp4', dich: 'clip.mp4' }], '/goc', d)
    expect(kq.markdown).toContain('Bỏ qua khi nhập: clip.mp4 — video')
    expect(kq.markdown).not.toContain('![v]')
    expect(d.fetchFn).not.toHaveBeenCalled()
  })

  it('file vượt 10 MB thành dòng ghi chú', async () => {
    const d = deps({ docFile: () => ({ duLieu: new Uint8Array(1), kichThuoc: 11 * 1024 * 1024 }) })
    const kq = await taiMediaVaThay('![a](to.png)', [{ token: 'to.png', dich: 'to.png' }], '/goc', d)
    expect(kq.markdown).toContain('vượt 10 MB')
    expect(kq.boQua).toEqual([{ duongDan: path.resolve('/goc', 'to.png'), lyDo: 'qua-tran' }])
  })

  it('file không tồn tại thành dòng ghi chú và được ghi vào bỏ qua', async () => {
    const d = deps({ docFile: () => null })
    const kq = await taiMediaVaThay('![a](mat.png)', [{ token: 'mat.png', dich: 'mat.png' }], '/goc', d)
    expect(kq.boQua[0].lyDo).toBe('khong-thay')
  })

  it('gửi đúng header Bearer và tên file đã mã hoá', async () => {
    const d = deps()
    await taiMediaVaThay('![a](ảnh%20một.png)', [{ token: 'ảnh%20một.png', dich: 'ảnh một.png' }], '/goc', d)
    const [url, init] = (d.fetchFn as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls[0]
    expect(url).toBe('https://notion.example/api/files?name=' + encodeURIComponent('ảnh một.png'))
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer nk:test:0000')
  })

  it('HTTP 401 ném lỗi dừng cả lượt — khoá hỏng thì mọi ảnh sau đều hỏng cùng lý do, không đáng lặng lẽ bỏ qua từng ảnh', async () => {
    const d = deps({
      fetchFn: vi.fn(async () => new Response(JSON.stringify({ error: 'unauthorized' }), { status: 401 })),
    })
    await expect(
      taiMediaVaThay('![a](anh.png)', [{ token: 'anh.png', dich: 'anh.png' }], '/goc', d),
    ).rejects.toThrow('401')
  })

  it('HTTP 413 từ server vẫn là quá trần', async () => {
    const d = deps({
      fetchFn: vi.fn(async () => new Response(JSON.stringify({ error: 'too-large' }), { status: 413 })),
    })
    const kq = await taiMediaVaThay('![a](anh.png)', [{ token: 'anh.png', dich: 'anh.png' }], '/goc', d)
    expect(kq.boQua).toEqual([{ duongDan: path.resolve('/goc', 'anh.png'), lyDo: 'qua-tran' }])
    expect(kq.markdown).toContain('vượt 10 MB')
  })

  it('lỗi HTTP khác (500) ghi đúng mã lỗi, không giả làm quá trần', async () => {
    const d = deps({
      fetchFn: vi.fn(async () => new Response(JSON.stringify({ error: 'server-error' }), { status: 500 })),
    })
    const kq = await taiMediaVaThay('![a](anh.png)', [{ token: 'anh.png', dich: 'anh.png' }], '/goc', d)
    expect(kq.boQua).toEqual([{ duongDan: path.resolve('/goc', 'anh.png'), lyDo: 'loi-tai-len' }])
    expect(kq.markdown).toContain('HTTP 500')
    expect(kq.markdown).not.toContain('vượt 10 MB')
  })
})
