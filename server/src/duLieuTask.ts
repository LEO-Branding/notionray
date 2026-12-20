// server/src/duLieuTask.ts
//
// Per-type validation of `POST /api/agent/tasks` bodies.
// Pure: no Hono, no db — the route only maps `null` to 400.

import { laIdGiongLocal } from './giongLocal.js'

export const LOAI_TASK = ['viet_bai', 'phu_de', 'long_tieng'] as const
export type LoaiTask = (typeof LOAI_TASK)[number]

export const GIONG_OPENAI = ['alloy', 'ash', 'ballad', 'coral', 'echo', 'fable', 'onyx', 'nova', 'sage', 'shimmer'] as const

/** CapCut vi-VN voiceTypes the dub-worker resolves to its free TTS provider. Same list as
 *  `src/blocknote/blocks/youtube/giongCapcut.ts` (two tsconfigs, so two copies);
 *  `duLieuTask.test.ts` pins them together. Exact, case-sensitive — the worker matches as sent. */
export const GIONG_CAPCUT = [
  'BV421_vivn_streaming',
  'vi_female_huong',
  'BV074_streaming_dsp',
  'BV074_streaming',
  'BV075_streaming_vibrato_dsp',
  'BV562_streaming',
  'multi_female_yangguangnv_uranus_bigtts',
  'multi_female_richgirl_uranus_bigtts',
  'multi_female_quanweinv_uranus_bigtts',
  'multi_female_stokie_uranus_bigtts',
  'multi_female_sisi_uranus_bigtts',
  'multi_female_daqi_uranus_bigtts',
  'multi_female_xyf04auto_uranus_bigtts',
  'multi_female_kiwi_uranus_bigtts',
  'BV075_streaming_demon_dsp',
  'BV075_streaming_robot_dsp',
  'multi_male_felipe_uranus_bigtts',
  'multi_female_peiqi_uranus_bigtts',
  'multi_female_xinwenjieshuo_uranus_bigtts',
  'multi_female_tianmeijieshuo_uranus_bigtts',
  'BV075_streaming',
  'BV560_streaming',
] as const

const GIONG_HOP_LE: ReadonlySet<string> = new Set([...GIONG_OPENAI, ...GIONG_CAPCUT])
const GIONG_CAPCUT_SET: ReadonlySet<string> = new Set(GIONG_CAPCUT)

/** Voices a non-admin may queue: CapCut and local clones; OpenAI bills per character. */
export function laGiongMienPhi(giong: string): boolean {
  return GIONG_CAPCUT_SET.has(giong) || laIdGiongLocal(giong)
}

/** `dang_chay` TTL (minutes) per `loai`; others use the 30-min default in index.ts.
 *  Keyed by `LoaiTask` so a typo or a renamed `loai` fails to compile instead of
 *  silently falling back to the default TTL. */
export const TTL_DANG_CHAY_THEO_LOAI: Readonly<Partial<Record<LoaiTask, number>>> = { long_tieng: 90 }

export const TRAN_DU_LIEU_BYTES = 4096
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/

// Duplicated on purpose in src/blocknote/blocks/youtube/youtubeUrl.ts (server cannot
// import src/). Both copies are checked against the SAME table:
// tools/fixtures/youtube-url-cases.json — add new cases there, not inline.
export function docVideoId(url: string): string | null {
  let u: URL
  try { u = new URL(url) } catch { return null }
  const host = u.hostname.replace(/^www\.|^m\./, '')
  if (host !== 'youtube.com' && host !== 'youtu.be' && host !== 'youtube-nocookie.com') return null
  let id: string | null = null
  if (host === 'youtu.be') id = u.pathname.slice(1).split('/')[0] ?? null
  else if (u.pathname === '/watch') id = u.searchParams.get('v')
  else {
    const m = /^\/(?:shorts|live|embed)\/([^/]+)/.exec(u.pathname)
    id = m?.[1] ?? null
  }
  return id !== null && VIDEO_ID.test(id) ? id : null
}

/**
 * Kết quả gắn với `loai`: code server nhánh theo `loai` rồi đọc `duLieu` thì
 * trình biên dịch biết đúng hình dạng. Union chỉ ràng buộc giá trị trả về của
 * hàm này — nó được nới về `DuLieuTask` (`Record<string, unknown>`, hình dạng
 * lỏng của cột jsonb) khi ghi DB ở `agentTasks.ts`, và KHÔNG chặn client gọi
 * sai cặp: `chayTask` ở tsconfig app có kiểu riêng, lệch thì vẫn là 400 lúc chạy.
 */
export type KetQuaKiemTask =
  | { loai: 'viet_bai'; prompt: string; duLieu: null }
  | { loai: 'phu_de'; prompt: string; duLieu: { url: string; videoId: string; longTiengSau?: { giong: string } } }
  | { loai: 'long_tieng'; prompt: string; duLieu: { videoId: string; giong: string } }

export function kiemTask(
  body: { loai: unknown; prompt: unknown; duLieu: unknown },
  tranPrompt: number,
): KetQuaKiemTask | null {
  const { prompt, duLieu } = body
  if (!(LOAI_TASK as readonly unknown[]).includes(body.loai)) return null
  const loai = body.loai as LoaiTask
  if (loai === 'viet_bai') {
    if (typeof prompt !== 'string' || prompt.length === 0 || prompt.length > tranPrompt) return null
    return { loai, prompt, duLieu: null }
  }
  if (typeof duLieu !== 'object' || duLieu === null) return null
  if (Buffer.byteLength(JSON.stringify(duLieu)) > TRAN_DU_LIEU_BYTES) return null
  const d = duLieu as Record<string, unknown>
  switch (loai) {
    case 'phu_de': {
      if (typeof d.url !== 'string' || typeof d.videoId !== 'string') return null
      const id = docVideoId(d.url)
      if (id === null || id !== d.videoId) return null
      // Lưu URL CHUẨN HOÁ thay vì chuỗi người dùng dán (query string/timestamp
      // tuỳ ý, tới 4 KB): dub-worker hiện chỉ đọc `duLieu.videoId` và tự dựng
      // lại URL (`dub-worker/src/phuDe/ytdlp.ts`), nhưng worker nào sau này
      // đưa `url` vào yt-dlp cũng chỉ nhận được một giá trị đã biết hình dạng.
      const url = `https://www.youtube.com/watch?v=${id}`
      if (d.longTiengSau === undefined) return { loai, prompt: '', duLieu: { url, videoId: d.videoId } }
      const sau = d.longTiengSau
      if (typeof sau !== 'object' || sau === null) return null
      const giong = (sau as Record<string, unknown>).giong
      // Same shape test as `long_tieng.giong`; existence of a `local:` voice is the route's job.
      if (typeof giong !== 'string' || (!GIONG_HOP_LE.has(giong) && !laIdGiongLocal(giong))) return null
      return { loai, prompt: '', duLieu: { url, videoId: d.videoId, longTiengSau: { giong } } }
    }
    case 'long_tieng': {
      if (typeof d.videoId !== 'string' || !VIDEO_ID.test(d.videoId)) return null
      // Giọng `local:` chỉ kiểm hình dạng; có tồn tại hay không là việc của route.
      if (typeof d.giong !== 'string' || (!GIONG_HOP_LE.has(d.giong) && !laIdGiongLocal(d.giong))) return null
      return { loai, prompt: '', duLieu: { videoId: d.videoId, giong: d.giong } }
    }
    default: {
      // A new `LOAI_TASK` entry without a branch here would 400 every task of
      // that type forever; make it a compile error instead.
      const thieu: never = loai
      return thieu
    }
  }
}
