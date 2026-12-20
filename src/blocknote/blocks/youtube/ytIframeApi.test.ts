import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { YtApi } from './ytIframeApi'

const URL_API = 'https://www.youtube.com/iframe_api'

function scriptDaChen(): HTMLScriptElement[] {
  return [...document.querySelectorAll<HTMLScriptElement>(`script[src="${URL_API}"]`)]
}

/** Fresh module each test: `napYtApi` memoises at module scope. */
async function napModule() {
  vi.resetModules()
  return await import('./ytIframeApi')
}

function ytGia(): YtApi {
  return { Player: class {} } as unknown as YtApi
}

describe('napYtApi', () => {
  beforeEach(() => {
    for (const s of scriptDaChen()) s.remove()
    delete window.YT
    delete window.onYouTubeIframeAPIReady
  })

  it('hai lời gọi dùng chung MỘT promise và MỘT <script>, cùng resolve khi API báo sẵn sàng', async () => {
    const { napYtApi } = await napModule()

    const p1 = napYtApi()
    const p2 = napYtApi()

    expect(p1).toBe(p2)
    expect(scriptDaChen()).toHaveLength(1)

    const YT = ytGia()
    window.YT = YT
    window.onYouTubeIframeAPIReady?.()

    await expect(p1).resolves.toBe(YT)
    await expect(p2).resolves.toBe(YT)
  })

  it('window.YT.Player đã có sẵn → resolve ngay, không chèn script nào', async () => {
    const YT = ytGia()
    window.YT = YT
    const { napYtApi } = await napModule()

    await expect(napYtApi()).resolves.toBe(YT)
    expect(scriptDaChen()).toHaveLength(0)
  })

  it('giữ lại onYouTubeIframeAPIReady mà mã khác đã đặt', async () => {
    const truoc = vi.fn()
    window.onYouTubeIframeAPIReady = truoc
    const { napYtApi } = await napModule()

    const p = napYtApi()
    window.YT = ytGia()
    window.onYouTubeIframeAPIReady?.()

    await expect(p).resolves.toBeDefined()
    expect(truoc).toHaveBeenCalledTimes(1)
  })

  it('script lỗi → reject VÀ xoá memo, lời gọi sau chèn script mới rồi resolve được', async () => {
    const { napYtApi } = await napModule()

    const p = napYtApi()
    const s = scriptDaChen()
    expect(s).toHaveLength(1)
    s[0].dispatchEvent(new Event('error'))

    await expect(p).rejects.toThrow(/YouTube/)

    // Memo ôm một promise ĐÃ REJECT là bug đã gặp thật trong repo này
    // (highlighter code block): mọi lần thử lại sau đó hỏng vĩnh viễn.
    const p2 = napYtApi()
    expect(p2).not.toBe(p)
    expect(scriptDaChen()).toHaveLength(2)

    window.YT = ytGia()
    window.onYouTubeIframeAPIReady?.()
    await expect(p2).resolves.toBeDefined()
  })

  // Script tầng một tải được nhưng `www-widgetapi.js` bị adblock/CSP chặn →
  // không có sự kiện `error` nào, `onYouTubeIframeAPIReady` không bao giờ bắn.
  it('API không báo sẵn sàng trong hạn → reject VÀ xoá memo để lượt sau thử lại được', async () => {
    vi.useFakeTimers()
    try {
      const { napYtApi, THOI_HAN_NAP_MS } = await napModule()
      const p = napYtApi()
      const ketQua = expect(p).rejects.toThrow(/not ready/)
      vi.advanceTimersByTime(THOI_HAN_NAP_MS)
      await ketQua

      const p2 = napYtApi()
      expect(p2).not.toBe(p)
      window.YT = ytGia()
      window.onYouTubeIframeAPIReady?.()
      await expect(p2).resolves.toBeDefined()
    } finally {
      vi.useRealTimers()
    }
  })

  it('API sẵn sàng trước hạn → không còn đồng hồ nào chờ', async () => {
    vi.useFakeTimers()
    try {
      const { napYtApi, THOI_HAN_NAP_MS } = await napModule()
      const p = napYtApi()
      window.YT = ytGia()
      window.onYouTubeIframeAPIReady?.()
      await expect(p).resolves.toBeDefined()
      expect(vi.getTimerCount()).toBe(0)
      vi.advanceTimersByTime(THOI_HAN_NAP_MS)
      await expect(napYtApi()).resolves.toBeDefined()
    } finally {
      vi.useRealTimers()
    }
  })
})
