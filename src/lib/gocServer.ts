// Gốc server cho REST và WebSocket. Cùng origin thì http là '' để đường
// tương đối giữ nguyên request của bản web và mọi test so URL. File này không
// được import gì: collab, sync và các trang công khai đều dùng nó, import
// ngược sẽ tạo vòng.

export const KHOA_GOC_SERVER = 'notion-test:goc-server'

export interface GocServer {
  http: string
  ws: string
}

const daCanhBao = new Set<string>()

export function chuanHoaGocServer(tho: string | null | undefined): string | null {
  const s = (tho ?? '').trim()
  if (!s) return null
  let url: URL
  try {
    url = new URL(s)
  } catch {
    return null
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
  if (url.username || url.password || url.search || url.hash) return null
  return url.origin + url.pathname.replace(/\/+$/, '')
}

function docLocalStorage(): string | null {
  try {
    return localStorage.getItem(KHOA_GOC_SERVER)
  } catch {
    return null
  }
}

export function gocServer(): GocServer {
  const nguon: Array<[string, string | null | undefined]> = [
    [KHOA_GOC_SERVER, docLocalStorage()],
    ['VITE_SERVER_URL', import.meta.env.VITE_SERVER_URL],
  ]
  for (const [ten, tho] of nguon) {
    if (!tho || !tho.trim()) continue
    const http = chuanHoaGocServer(tho)
    if (http !== null) return { http, ws: http.replace(/^http/, 'ws') }
    const dau = ten + '\n' + tho
    if (!daCanhBao.has(dau)) {
      daCanhBao.add(dau)
      console.warn(`[gocServer] Ignoring invalid server URL from ${ten}`)
    }
  }
  return { http: '', ws: (location.protocol === 'https:' ? 'wss' : 'ws') + '://' + location.host }
}

export function urlServer(duong: string): string {
  return gocServer().http + duong
}

export function urlSync(): string {
  return gocServer().ws + '/sync'
}

// Link người dùng mang ra ngoài app: đường tương đối vô nghĩa ở đó.
export function urlCongKhai(duong: string): string {
  return (gocServer().http || location.origin) + duong
}

export function serverKhacOrigin(): boolean {
  const { http } = gocServer()
  return http !== '' && new URL(http).origin !== location.origin
}

// URL file trong Y.Doc luôn tương đối (/api/files/<id>); giải ra gốc server
// lúc tải. Chỉ đường của server mình: URL ngoài và đường khác giữ nguyên.
export function urlTep(url: string): string {
  return url.startsWith('/api/files/') ? urlServer(url) : url
}

// Link công khai /p/... đưa vào <a href>: khác origin thì phải đủ gốc server.
export function hrefCongKhai(duong: string): string {
  return serverKhacOrigin() ? urlCongKhai(duong) : duong
}

// Cùng origin thì `<img src>` dùng thẳng đường tương đối nên không khai
// resolveFileUrl; khác origin thì đường tương đối trỏ sai chỗ.
export function tuyChonResolveFileUrl(): ((url: string) => Promise<string>) | undefined {
  return serverKhacOrigin() ? async (u) => urlTep(u) : undefined
}

export function quenCanhBaoChoTest(): void {
  daCanhBao.clear()
}
