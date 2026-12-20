import { useEffect, useMemo, useState } from 'react'
import { chuanHoaVideoId, type PageMeta } from '../../collab/workspace'
import { coNhan } from '../../collab/nhan'
import { napFileAudio } from '../fileAudioApi'
import { banDubMoiNhat, idTrangCoAudio, trangThaiVideo, type TrangThaiVideo } from './trangThaiVideo'

export interface VideoDub {
  page: PageMeta
  videoId: string | null
  giong: string | null
  chip: TrangThaiVideo | null
}

interface DuLieuAudio {
  coAudio: Set<string>
  ban: Map<string, { videoId: string; giong: string | null }>
}

/**
 * Dữ liệu thẻ cho "Video của tôi" và "Video khác": trang `learn` hoặc có bản lồng tiếng, mới nhất
 * trước. MỘT lượt `GET /api/files` mỗi lần mount (không hỏi task từng trang).
 * Chip là null khi chưa biết (đang tải hoặc tải hỏng), trừ trang đang chạy.
 * `chayDenKhiCoAudio`: màn mở lại nhiều lần trong phiên ("Video của tôi") không
 * có lượt nào tiêu `dangChay`, nên để server thắng khi đã thấy audio của trang.
 */
export function useVideoDub(
  pages: readonly PageMeta[],
  dangChay: ReadonlySet<string>,
  { chayDenKhiCoAudio = false }: { chayDenKhiCoAudio?: boolean } = {},
): { videos: VideoDub[]; taiHong: boolean } {
  const [du, setDu] = useState<DuLieuAudio | null>(null)
  const [taiHong, setTaiHong] = useState(false)
  useEffect(() => {
    let huy = false
    napFileAudio()
      .then(({ files }) => {
        if (!huy) setDu({ coAudio: idTrangCoAudio(files), ban: banDubMoiNhat(files) })
      })
      .catch((error: unknown) => {
        console.error('[dubbing] Could not load the audio list.', error)
        if (!huy) setTaiHong(true)
      })
    return () => {
      huy = true
    }
  }, [])

  const videos = useMemo(
    () =>
      // Trang tạo từ mẫu Learn ở app chính không mang nhãn `learn` (chỉ "Thêm
      // video" gắn), nên trang server có bản lồng tiếng cũng được tính.
      pages
        .filter((p) => p.deletedAt === undefined && (coNhan(p, 'learn') || du?.coAudio.has(p.id) === true))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map((page): VideoDub => {
          const coAudio = du?.coAudio.has(page.id) === true
          const chay = dangChay.has(page.id) && !(chayDenKhiCoAudio && coAudio)
          const ban = du?.ban.get(page.id)
          return {
            page,
            // Ref đến từ server, không qua chuẩn hoá của PageMeta.
            videoId: page.videoId ?? chuanHoaVideoId(ban?.videoId) ?? null,
            giong: ban?.giong ?? null,
            chip: chay || du !== null ? trangThaiVideo(coAudio, chay) : null,
          }
        }),
    [pages, dangChay, du, chayDenKhiCoAudio],
  )
  return { videos, taiHong }
}
