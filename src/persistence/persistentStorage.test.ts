import { afterEach, describe, expect, it, vi } from 'vitest'
import { requestPersistentStorage } from './persistentStorage'

/** Gắn một `navigator.storage` giả; trả hàm dọn về nguyên trạng. */
function datStorage(storage: unknown): () => void {
  const goc = Object.getOwnPropertyDescriptor(navigator, 'storage')
  Object.defineProperty(navigator, 'storage', { value: storage, configurable: true })
  return () => {
    if (goc) Object.defineProperty(navigator, 'storage', goc)
    else delete (navigator as { storage?: unknown }).storage
  }
}

let don: (() => void) | null = null
afterEach(() => {
  don?.()
  don = null
})

describe('requestPersistentStorage', () => {
  it('xin quyền lưu trữ bền vững khi chưa có', async () => {
    const persist = vi.fn().mockResolvedValue(true)
    don = datStorage({ persisted: vi.fn().mockResolvedValue(false), persist })

    await expect(requestPersistentStorage()).resolves.toBe(true)
    expect(persist).toHaveBeenCalledTimes(1)
  })

  // Firefox HỎI người dùng khi `persist()` được gọi. Hỏi lại mỗi lần mở app
  // trong khi quyền đã có là phiền nhiễu thuần tuý — và người dùng bấm "chặn"
  // một lần là hỏng luôn thứ ta đang cố bảo vệ.
  it('đã bền vững rồi thì KHÔNG hỏi lại', async () => {
    const persist = vi.fn().mockResolvedValue(true)
    don = datStorage({ persisted: vi.fn().mockResolvedValue(true), persist })

    await expect(requestPersistentStorage()).resolves.toBe(true)
    expect(persist).not.toHaveBeenCalled()
  })

  it('trình duyệt không có Storage API: trả false, không ném', async () => {
    don = datStorage(undefined)

    await expect(requestPersistentStorage()).resolves.toBe(false)
  })

  // Safari/WebView từ chối bằng cách NÉM chứ không trả false. Đây là một lời
  // gọi tuỳ chọn lúc khởi động — để nó ném ra ngoài là làm hỏng cả lần khởi
  // động vì một thứ chỉ có tính tăng cường.
  it('lời gọi ném: nuốt lỗi, trả false', async () => {
    don = datStorage({
      persisted: vi.fn().mockRejectedValue(new Error('không hỗ trợ')),
      persist: vi.fn(),
    })

    await expect(requestPersistentStorage()).resolves.toBe(false)
  })
})
