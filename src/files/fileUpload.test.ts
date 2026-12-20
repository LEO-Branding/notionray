import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MAX_UPLOAD_BYTES, uploadFile } from './fileUpload'
import { SYNC_KEY } from '../sync/syncStore'

function setApiKey(key: string | null) {
  localStorage.setItem(
    SYNC_KEY,
    JSON.stringify({ apiKey: key, deviceId: 'thiết-bị-test', deviceLabel: null }),
  )
}

const fetchMock = vi.fn()

beforeEach(() => {
  localStorage.clear()
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => vi.unstubAllGlobals())

describe('uploadFile (client)', () => {
  it('chưa có apiKey → ném thông điệp tiếng Việt chỉ tới mục Đồng bộ, KHÔNG gọi fetch', async () => {
    setApiKey(null)
    await expect(uploadFile(new File(['x'], 'a.png', { type: 'image/png' }))).rejects.toThrow(
      /Đồng bộ/,
    )
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('file vượt trần 10MB → ném TRƯỚC khi tốn băng thông (không gọi fetch)', async () => {
    setApiKey('nk:leo:' + 'a'.repeat(64))
    const big = new File([new Uint8Array(MAX_UPLOAD_BYTES + 1)], 'to.bin')
    await expect(uploadFile(big)).rejects.toThrow(/10\s?MB/)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('thành công → POST raw body kèm Bearer + Content-Type của file, trả về url server cấp', async () => {
    setApiKey('nk:leo:' + 'a'.repeat(64))
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ url: '/api/files/abc123' }), { status: 200 }),
    )
    const file = new File(['nội dung'], 'Ảnh chụp.png', { type: 'image/png' })
    await expect(uploadFile(file)).resolves.toBe('/api/files/abc123')
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe(`/api/files?name=${encodeURIComponent('Ảnh chụp.png')}`)
    expect(init.method).toBe('POST')
    expect(init.body).toBe(file)
    expect(init.headers).toMatchObject({
      Authorization: `Bearer nk:leo:${'a'.repeat(64)}`,
      'Content-Type': 'image/png',
    })
  })

  it('401 → thông điệp khoá không còn hợp lệ', async () => {
    setApiKey('nk:leo:' + 'a'.repeat(64))
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ error: 'unauthorized' }), { status: 401 }))
    await expect(uploadFile(new File(['x'], 'a.png'))).rejects.toThrow(/[Kk]hoá/)
  })

  it('413 → dùng thông điệp server (quota) khi có, thay vì lỗi chung', async () => {
    setApiKey('nk:leo:' + 'a'.repeat(64))
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ error: 'quota-exceeded', message: 'Hết dung lượng lưu trữ.' }), {
        status: 413,
      }),
    )
    await expect(uploadFile(new File(['x'], 'a.png'))).rejects.toThrow('Hết dung lượng lưu trữ.')
  })

  it('lỗi khác không có message → lỗi chung kèm mã HTTP', async () => {
    setApiKey('nk:leo:' + 'a'.repeat(64))
    fetchMock.mockResolvedValue(new Response('oops', { status: 500 }))
    await expect(uploadFile(new File(['x'], 'a.png'))).rejects.toThrow(/500/)
  })
})
