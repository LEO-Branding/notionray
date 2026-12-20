import { afterEach, describe, expect, it, vi } from 'vitest'
import { KEY_CHO_THU_HOI_KEY, docKeyChoThuHoi, ghiKeyChoThuHoi, thuHoiKeyChoThuHoi } from './keyChoThuHoi'

describe('keyChoThuHoi — sổ key cũ chưa thu hồi được trên server', () => {
  afterEach(() => { localStorage.clear(); vi.restoreAllMocks() })

  it('ghi rồi đọc lại; sổ hỏng trong localStorage → coi như rỗng', () => {
    ghiKeyChoThuHoi({ id: 'a', key: 'nk:U:1' })
    ghiKeyChoThuHoi({ id: 'b', key: 'nk:U:2' })
    expect(docKeyChoThuHoi()).toEqual([{ id: 'a', key: 'nk:U:1' }, { id: 'b', key: 'nk:U:2' }])
    localStorage.setItem(KEY_CHO_THU_HOI_KEY, '{bậy')
    expect(docKeyChoThuHoi()).toEqual([])
  })

  it('thuHoiKeyChoThuHoi: DELETE /api/keys/:id với Bearer CHÍNH key cũ đó; 200 hoặc 401/404 (key đã chết) → gỡ khỏi sổ; 500/mất mạng → giữ lại thử sau', async () => {
    ghiKeyChoThuHoi({ id: 'ok', key: 'nk:U:ok' })
    ghiKeyChoThuHoi({ id: 'chet', key: 'nk:U:chet' })
    ghiKeyChoThuHoi({ id: 'loi', key: 'nk:U:loi' })
    ghiKeyChoThuHoi({ id: 'mang', key: 'nk:U:mang' })
    const goi: { url: string; auth: string | null }[] = []
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      goi.push({ url, auth: new Headers(init?.headers).get('Authorization') })
      if (url.endsWith('/ok')) return new Response('{}', { status: 200 })
      if (url.endsWith('/chet')) return new Response('', { status: 401 })
      if (url.endsWith('/loi')) return new Response('', { status: 500 })
      throw new TypeError('fetch failed')
    })
    const loiError = vi.spyOn(console, 'error').mockImplementation(() => {})
    await thuHoiKeyChoThuHoi()
    expect(goi).toEqual([
      { url: '/api/keys/ok', auth: 'Bearer nk:U:ok' },
      { url: '/api/keys/chet', auth: 'Bearer nk:U:chet' },
      { url: '/api/keys/loi', auth: 'Bearer nk:U:loi' },
      { url: '/api/keys/mang', auth: 'Bearer nk:U:mang' },
    ])
    expect(docKeyChoThuHoi()).toEqual([{ id: 'loi', key: 'nk:U:loi' }, { id: 'mang', key: 'nk:U:mang' }])
    // Không im lặng: mỗi key còn kẹt phải có một dòng lỗi.
    expect(loiError).toHaveBeenCalledTimes(2)
  })

  it('ghi trùng id → thay thế, không tích luỹ bản ghi trùng', () => {
    ghiKeyChoThuHoi({ id: 'a', key: 'nk:U:1' })
    ghiKeyChoThuHoi({ id: 'a', key: 'nk:U:1-lai' })
    expect(docKeyChoThuHoi()).toEqual([{ id: 'a', key: 'nk:U:1-lai' }])
  })

  it('sổ rỗng → không gọi mạng', async () => {
    const f = vi.spyOn(globalThis, 'fetch')
    await thuHoiKeyChoThuHoi()
    expect(f).not.toHaveBeenCalled()
  })
})
