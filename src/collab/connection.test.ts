import { describe, it, expect, beforeEach, vi } from 'vitest'

// Mock provider để không mở WebSocket thật trong jsdom
vi.mock('@hocuspocus/provider', () => {
  class FakeSocket {
    opts: unknown
    handlers = new Map<string, Set<(...a: unknown[]) => void>>()
    constructor(opts: unknown) {
      this.opts = opts
    }
    on(ev: string, cb: (...a: unknown[]) => void) {
      if (!this.handlers.has(ev)) this.handlers.set(ev, new Set())
      this.handlers.get(ev)!.add(cb)
    }
    emit(ev: string, payload: unknown) {
      for (const cb of this.handlers.get(ev) ?? []) cb(payload)
    }
    daNgat = false
    disconnect() {
      this.daNgat = true
    }
    destroy() {}
  }
  return { HocuspocusProviderWebsocket: FakeSocket, HocuspocusProvider: class {} }
})

import {
  collabWsUrl,
  getCollabSocket,
  getConnectionStatus,
  subscribeConnectionStatus,
  resetConnectionForTest,
  markUnauthorized,
  markQuaTran,
  onQuaTran,
} from './connection'
import { updateSyncSettings } from '../sync/syncStore'

beforeEach(() => {
  localStorage.clear()
  resetConnectionForTest()
})

describe('connection', () => {
  it('collabWsUrl đổi http→ws theo origin hiện tại', () => {
    expect(collabWsUrl()).toBe('ws://localhost:3000/sync'.replace('localhost:3000', location.host))
  })
  it('collabWsUrl theo VITE_SERVER_URL khi app không chạy trên origin của server', () => {
    vi.stubEnv('VITE_SERVER_URL', 'https://api.example.com')
    try {
      expect(collabWsUrl()).toBe('wss://api.example.com/sync')
    } finally {
      vi.unstubAllEnvs()
    }
  })
  it('chưa có apiKey → socket null, status no-key', () => {
    expect(getCollabSocket()).toBeNull()
    expect(getConnectionStatus()).toBe('no-key')
  })
  it('có apiKey → tạo socket singleton, status theo event của socket', () => {
    updateSyncSettings({ apiKey: 'nk:leo:abc' })
    const s1 = getCollabSocket()
    expect(s1).not.toBeNull()
    expect(getCollabSocket()).toBe(s1)
    const seen: string[] = []
    const unsub = subscribeConnectionStatus((st) => seen.push(st))
    ;(s1 as unknown as { emit(ev: string, p: unknown): void }).emit('status', { status: 'connected' })
    expect(getConnectionStatus()).toBe('connected')
    expect(seen).toContain('connected')
    unsub()
  })

  it('server từ chối khoá → status unauthorized VÀ socket bị ngắt (hết vòng thử lại)', () => {
    // Khoá sai mà cứ thử lại theo backoff thì tốn pin máy khách và đổ log rác
    // lên VPS mãi mãi — không lần thử nào có thể thành công.
    updateSyncSettings({ apiKey: 'nk:leo:abc' })
    const s = getCollabSocket() as unknown as { daNgat: boolean }
    markUnauthorized()
    expect(getConnectionStatus()).toBe('unauthorized')
    expect(s.daNgat).toBe(true)
  })

  it('đã unauthorized thì sự kiện socket muộn KHÔNG gỡ được trạng thái', () => {
    // Ca có giá trị nhất. Không có guard dính thì socket phát 'connected' (hoặc
    // 'disconnected' ngay sau khi ta chủ động ngắt) và UI lại nói dối — chỉ là
    // nói dối chậm hơn vài trăm ms.
    updateSyncSettings({ apiKey: 'nk:leo:abc' })
    const s = getCollabSocket() as unknown as { emit(ev: string, p: unknown): void }
    markUnauthorized()
    s.emit('status', { status: 'connected' })
    expect(getConnectionStatus()).toBe('unauthorized')
  })

  it('markQuaTran gọi callback đã đăng ký, KHÔNG đụng status socket', () => {
    // Khác markUnauthorized: đây là "một doc cụ thể bị từ chối vì đủ trần",
    // không phải "khoá hỏng" — status không được đổi, và socket không bị
    // disconnect (các doc khác vẫn phải đồng bộ được).
    updateSyncSettings({ apiKey: 'nk:leo:abc' })
    const s = getCollabSocket() as unknown as { daNgat: boolean }
    const nhan: string[] = []
    const huy = onQuaTran((docName) => nhan.push(docName))
    markQuaTran('page:moi')
    expect(nhan).toEqual(['page:moi'])
    expect(getConnectionStatus()).not.toBe('unauthorized')
    expect(s.daNgat).toBe(false)
    huy()
  })

  it('huỷ đăng ký onQuaTran → không còn nhận callback', () => {
    const nhan: string[] = []
    const huy = onQuaTran((docName) => nhan.push(docName))
    huy()
    markQuaTran('page:khac')
    expect(nhan).toEqual([])
  })
})
