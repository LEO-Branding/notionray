import { readSyncSettings } from './syncStore'

/**
 * fetch kèm API key của máy này. Sau SSO không còn cookie phiên: mọi route
 * `/api/keys*`, `/api/me` xác thực bằng chính key đang dùng cho sync.
 * Nhận URL đã qua `urlServer`, không tự thêm gốc server.
 */
export function fetchCoKey(input: string, init: RequestInit = {}): Promise<Response> {
  const { apiKey } = readSyncSettings()
  const headers = new Headers(init.headers)
  if (apiKey !== null) headers.set('Authorization', `Bearer ${apiKey}`)
  return fetch(input, { ...init, headers })
}
