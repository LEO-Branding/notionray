import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  KHOA_GOC_SERVER,
  chuanHoaGocServer,
  gocServer,
  quenCanhBaoChoTest,
  serverKhacOrigin,
  hrefCongKhai,
  tuyChonResolveFileUrl,
  urlCongKhai,
  urlServer,
  urlTep,
  urlSync,
} from './gocServer'

beforeEach(() => {
  vi.stubEnv('VITE_SERVER_URL', '')
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  localStorage.clear()
  quenCanhBaoChoTest()
})

describe('chuanHoaGocServer', () => {
  it('bỏ dấu / cuối, trim, hạ chữ thường phần origin', () => {
    expect(chuanHoaGocServer('https://api.example.com/')).toBe('https://api.example.com')
    expect(chuanHoaGocServer(' https://api.example.com/notion// ')).toBe('https://api.example.com/notion')
    expect(chuanHoaGocServer('HTTP://API.Example.com:8787')).toBe('http://api.example.com:8787')
  })
  it.each(['', '   ', null, undefined])('%j → null', (v) => {
    expect(chuanHoaGocServer(v)).toBeNull()
  })
  it.each([
    'api.example.com',
    'ftp://x.example.com',
    'javascript:alert(1)',
    'https://ten@x.example.com',
    'https://x.example.com/?a=1',
    'https://x.example.com/#h',
  ])('%s → null', (v) => {
    expect(chuanHoaGocServer(v)).toBeNull()
  })
})

describe('gocServer', () => {
  it('cùng origin khi không đặt gì', () => {
    expect(gocServer()).toEqual({ http: '', ws: 'ws://' + location.host })
    expect(urlServer('/api/me')).toBe('/api/me')
    expect(urlSync()).toBe('ws://' + location.host + '/sync')
    expect(urlCongKhai('/p/abc')).toBe(location.origin + '/p/abc')
    expect(serverKhacOrigin()).toBe(false)
  })

  it('đọc VITE_SERVER_URL', () => {
    vi.stubEnv('VITE_SERVER_URL', 'https://api.example.com/')
    expect(gocServer()).toEqual({ http: 'https://api.example.com', ws: 'wss://api.example.com' })
    expect(urlServer('/api/me')).toBe('https://api.example.com/api/me')
    expect(urlSync()).toBe('wss://api.example.com/sync')
    expect(urlCongKhai('/p/abc')).toBe('https://api.example.com/p/abc')
    expect(serverKhacOrigin()).toBe(true)
  })

  it('http:// đổi sang ws://', () => {
    vi.stubEnv('VITE_SERVER_URL', 'http://server.example.test:8787')
    expect(gocServer().ws).toBe('ws://server.example.test:8787')
  })

  it('trùng location.origin thì không tính là khác origin', () => {
    vi.stubEnv('VITE_SERVER_URL', location.origin)
    expect(serverKhacOrigin()).toBe(false)
  })

  it('localStorage thắng env', () => {
    vi.stubEnv('VITE_SERVER_URL', 'https://a.example.com')
    localStorage.setItem(KHOA_GOC_SERVER, 'https://b.example.com')
    expect(gocServer().http).toBe('https://b.example.com')
  })

  it('giá trị hỏng ở localStorage: dùng env và cảnh báo đúng một lần', () => {
    vi.stubEnv('VITE_SERVER_URL', 'https://a.example.com')
    localStorage.setItem(KHOA_GOC_SERVER, 'https://ten:matkhau@x.example.com')
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    gocServer()
    gocServer()
    expect(gocServer().http).toBe('https://a.example.com')
    expect(warn).toHaveBeenCalledTimes(1)
    expect(String(warn.mock.calls[0][0])).toContain(KHOA_GOC_SERVER)
    expect(String(warn.mock.calls[0][0])).not.toContain('matkhau')
  })

  it('getItem ném (Safari private) thì rơi về env', () => {
    vi.stubEnv('VITE_SERVER_URL', 'https://a.example.com')
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied')
    })
    expect(gocServer().http).toBe('https://a.example.com')
  })

  it('không cache giữa các lần gọi', () => {
    vi.stubEnv('VITE_SERVER_URL', 'https://a.example.com')
    expect(gocServer().http).toBe('https://a.example.com')
    vi.stubEnv('VITE_SERVER_URL', 'https://b.example.com')
    expect(gocServer().http).toBe('https://b.example.com')
  })
})

describe('urlTep, hrefCongKhai, tuyChonResolveFileUrl', () => {
  it('cùng origin: giữ nguyên đường tương đối, không khai resolveFileUrl', () => {
    expect(urlTep('/api/files/abc')).toBe('/api/files/abc')
    expect(hrefCongKhai('/p/x')).toBe('/p/x')
    expect(tuyChonResolveFileUrl()).toBeUndefined()
  })

  it('khác origin: chỉ /api/files/ được giải ra gốc server', async () => {
    vi.stubEnv('VITE_SERVER_URL', 'https://api.example.com')
    expect(urlTep('/api/files/abc')).toBe('https://api.example.com/api/files/abc')
    expect(urlTep('https://cdn.example.net/a.png')).toBe('https://cdn.example.net/a.png')
    expect(urlTep('/p/x')).toBe('/p/x')
    expect(hrefCongKhai('/p/x')).toBe('https://api.example.com/p/x')
    await expect(tuyChonResolveFileUrl()!('/api/files/abc')).resolves.toBe(
      'https://api.example.com/api/files/abc',
    )
  })
})
