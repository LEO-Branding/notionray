// src/blocknote/blocks/youtube/ytIframeApi.ts
//
// Nạp YouTube IFrame API một lần cho cả trang. Repo không có `@types/youtube`
// và cũng không cần: chỉ khai báo ĐÚNG phần bề mặt `Player.tsx` dùng, nên một
// method gọi sai tên vẫn đỏ ở typecheck thay vì chết lặng lúc chạy.
export interface YtPlayerVars {
  rel?: 0 | 1
  controls?: 0 | 1
  disablekb?: 0 | 1
  playsinline?: 0 | 1
}

/** `data` là một hằng `YT.PlayerState` (PLAYING 1, PAUSED 2, BUFFERING 3, ENDED 0, UNSTARTED -1, CUED 5). */
export interface YtStateChangeEvent {
  data: number
}

/**
 * GIÂY (số thực) — đơn vị THẬT của `YT.Player`, ngược với quy ước `*Ms` dùng ở
 * mọi nơi khác trong repo (`dongBo.ts`, `youtubeModel.ts`…). Alias chứ không
 * brand: `type Giay = number` KHÔNG được typecheck phân biệt với `number`
 * thường, nên không chặn được `*1000`/`/1000` sai chiều — chỉ tài liệu hoá ý
 * định tại chỗ gọi `getCurrentTime`/`seekTo`. Một brand thật
 * (`number & {__unit}`) là đổi kiểu lớn hơn mức cần cho một file chỉ có hai
 * chữ ký.
 */
export type Giay = number

export interface YtPlayerOptions {
  videoId: string
  host?: string
  playerVars?: YtPlayerVars
  events?: {
    onReady?: () => void
    onStateChange?: (e: YtStateChangeEvent) => void
    /** `data` is the YT error code (2, 5, 100, 101, 150). */
    onError?: (e: { data: number }) => void
    /** `data` is the new rate; fires for our own `setPlaybackRate` as well as the viewer's menu. */
    onPlaybackRateChange?: (e: { data: number }) => void
  }
}

export interface YtPlayer {
  /** Vị trí hiện tại, tính bằng GIÂY (số thực). */
  getCurrentTime(): Giay
  /** Hằng `YT.PlayerState` hiện tại. */
  getPlayerState(): number
  seekTo(giay: Giay, allowSeekAhead: boolean): void
  /** 0–100. */
  setVolume(volume: number): void
  playVideo(): void
  pauseVideo(): void
  setPlaybackRate(r: number): void
  /** A cache the iframe refreshes by message: right after `setPlaybackRate` it still holds the old rate. */
  getPlaybackRate(): number
  /** SECONDS; 0 until the video metadata has loaded. */
  getDuration(): Giay
  destroy(): void
}

export interface YtApi {
  Player: new (el: HTMLElement, options: YtPlayerOptions) => YtPlayer
  /** Optional ở đây chỉ để bản giả trong test khỏi phải chép đủ bảng hằng; API thật luôn có. */
  PlayerState?: { UNSTARTED: number; ENDED: number; PLAYING: number; PAUSED: number; BUFFERING: number; CUED: number }
}

declare global {
  interface Window {
    YT?: YtApi
    onYouTubeIframeAPIReady?: () => void
  }
}

const URL_API = 'https://www.youtube.com/iframe_api'
/**
 * `iframe_api` tải xong rồi tự kéo `www-widgetapi.js`; adblock/CSP hay chặn
 * đúng tầng hai đó. Khi ấy KHÔNG có sự kiện `error` nào — `onYouTubeIframeAPIReady`
 * chỉ đơn giản là không bao giờ bắn, nên phải có đồng hồ để không treo vô hạn.
 */
export const THOI_HAN_NAP_MS = 15_000

let dangNap: Promise<YtApi> | null = null

/**
 * Promise dùng chung cho mọi block video trên trang: script chỉ được chèn một
 * lần, và `window.onYouTubeIframeAPIReady` là callback TOÀN CỤC nên chỉ có một
 * chỗ được quyền đặt nó.
 *
 * Memo bị XOÁ khi reject — không phải chi tiết thừa: một promise đã reject nằm
 * lại trong memo làm mọi lần thử lại sau đó hỏng vĩnh viễn, đúng bug từng gặp
 * với highlighter của code block trong repo này.
 */
export function napYtApi(): Promise<YtApi> {
  if (dangNap !== null) return dangNap

  let dongHo: ReturnType<typeof setTimeout> | null = null
  const nap = new Promise<YtApi>((resolve, reject) => {
    if (window.YT?.Player !== undefined) {
      resolve(window.YT)
      return
    }
    dongHo = setTimeout(() => {
      reject(new Error(`YouTube IFrame API not ready after ${THOI_HAN_NAP_MS / 1000} s.`))
    }, THOI_HAN_NAP_MS)

    // Nối chứ không ghi đè: mã khác (widget nhúng, thư viện thứ ba) có thể đã
    // đặt callback toàn cục này trước.
    const truoc = window.onYouTubeIframeAPIReady
    window.onYouTubeIframeAPIReady = () => {
      truoc?.()
      if (window.YT?.Player !== undefined) resolve(window.YT)
      else reject(new Error('YouTube IFrame API loaded but YT.Player is missing.'))
    }

    const script = document.createElement('script')
    script.src = URL_API
    script.async = true
    script.addEventListener('error', () => {
      reject(new Error('Could not load the YouTube IFrame API script.'))
    })
    document.head.appendChild(script)
  })

  const memo: Promise<YtApi> = nap
    .finally(() => {
      if (dongHo !== null) clearTimeout(dongHo)
    })
    .catch((loi: unknown) => {
      if (dangNap === memo) dangNap = null
      throw loi
    })
  dangNap = memo
  return memo
}
