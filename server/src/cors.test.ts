import { describe, expect, it } from 'vitest'
import { choPhepOriginWs, docCorsOrigins } from './cors.js'

describe('docCorsOrigins', () => {
  it.each([undefined, '', ' '])('%j → rỗng', (tho) => {
    expect(docCorsOrigins(tho)).toEqual([])
  })
  it('tách dấu phẩy và trim', () => {
    expect(docCorsOrigins('https://app.example.com, capacitor://localhost')).toEqual([
      'https://app.example.com',
      'capacitor://localhost',
    ])
  })
  it('hạ chữ thường và bỏ một dấu / cuối', () => {
    expect(docCorsOrigins('HTTPS://App.Example.com/')).toEqual(['https://app.example.com'])
  })
  it('bỏ mục rỗng và khử trùng giữ thứ tự', () => {
    expect(docCorsOrigins('http://localhost:5173,,http://localhost:5173,')).toEqual(['http://localhost:5173'])
  })
  it('giữ IPv6 trong ngoặc vuông', () => {
    expect(docCorsOrigins('http://[::1]:8080')).toEqual(['http://[::1]:8080'])
  })
  it('giữ cả hai vỏ Capacitor (Android https, iOS capacitor)', () => {
    expect(docCorsOrigins('https://localhost,capacitor://localhost')).toEqual([
      'https://localhost',
      'capacitor://localhost',
    ])
  })
  it.each(['https://app.example.com/x', '*', 'null', 'app.example.com', 'https://app.example.com?a=1'])(
    'ném khi %j không phải origin',
    (muc) => {
      expect(() => docCorsOrigins(muc)).toThrow(/CORS_ORIGINS/)
    },
  )
})

describe('choPhepOriginWs', () => {
  const cauHinh = { baseUrl: 'https://notes.example.com', corsOrigins: ['capacitor://localhost'] }
  it.each([
    ['client Node/MCP, không Origin', undefined, 'notes.example.com', true],
    ['Origin rỗng', '', 'notes.example.com', true],
    ['dev Vite', 'http://localhost:5173', 'localhost:5173', true],
    ['e2e CI', 'http://127.0.0.1:4173', '127.0.0.1:4173', true],
    ['production sau Caddy', 'https://notes.example.com', 'notes.example.com', true],
    ['compose mở bằng tên LAN', 'http://nas.local:8080', 'nas.local:8080', true],
    ['proxy đổi Host, nhờ BASE_URL', 'https://notes.example.com', '127.0.0.1:8788', true],
    ['vỏ iOS, nhờ danh sách', 'capacitor://localhost', 'notes.example.com', true],
    ['trang lạ', 'https://evil.example.net', 'notes.example.com', false],
    ['Origin null', 'null', 'notes.example.com', false],
  ])('%s', (_ten, origin, host, mong) => {
    expect(choPhepOriginWs(origin, host, cauHinh)).toBe(mong)
  })
  it('khớp Host chỉ áp cho http/https', () => {
    expect(choPhepOriginWs('capacitor://localhost', 'localhost', { ...cauHinh, corsOrigins: [] })).toBe(false)
  })
})
