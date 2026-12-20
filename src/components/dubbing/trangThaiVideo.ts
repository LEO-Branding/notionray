import { t } from '../../i18n/dich'

/** Id ổn định (là giá trị `data-trang-thai` mà CSS tô màu); chữ hiển thị đi qua `nhanTrangThaiVideo`. */
export type TrangThaiVideo = 'dang_chay' | 'co_long_tieng' | 'chua_long_tieng'

export function nhanTrangThaiVideo(trangThai: TrangThaiVideo): string {
  switch (trangThai) {
    case 'dang_chay':
      return t('khung.dub.trangThai.dang_chay')
    case 'co_long_tieng':
      return t('khung.dub.trangThai.co_long_tieng')
    case 'chua_long_tieng':
      return t('khung.dub.trangThai.chua_long_tieng')
  }
}

/** Chip của một dòng "Video của tôi"; `dangChay` thắng vì bản lồng mới sẽ thay bản cũ. */
export function trangThaiVideo(coDubtrack: boolean, dangChay: boolean): TrangThaiVideo {
  if (dangChay) return 'dang_chay'
  return coDubtrack ? 'co_long_tieng' : 'chua_long_tieng'
}

/** Trang còn được ít nhất một bản lồng tiếng trỏ tới. Ref chết (`song: false`)
 *  không tính; audio tải tay (`videoId: null`, không qua dub-worker) cũng không. */
export function idTrangCoAudio(
  files: readonly { refs: readonly { pageId: string; song: boolean; videoId: string | null }[] }[],
): Set<string> {
  const ids = new Set<string>()
  for (const f of files) {
    for (const r of f.refs) {
      if (r.song && r.videoId !== null) ids.add(r.pageId)
    }
  }
  return ids
}

/** Với mỗi trang, ref còn sống của file mới nhất (theo `createdAt`) — nguồn
 *  `videoId` dự phòng cho trang tạo trước khi `PageMeta.videoId` tồn tại, và giọng
 *  đã dùng. Không có ref hợp lệ thì trang không có mặt trong Map. */
export function banDubMoiNhat(
  files: readonly {
    createdAt: string
    refs: readonly { pageId: string; song: boolean; videoId: string | null; giong: string | null }[]
  }[],
): Map<string, { videoId: string; giong: string | null }> {
  const moiNhat = new Map<string, { createdAt: string; videoId: string; giong: string | null }>()
  for (const f of files) {
    for (const r of f.refs) {
      if (!r.song || r.videoId === null) continue
      const cu = moiNhat.get(r.pageId)
      if (cu === undefined || f.createdAt.localeCompare(cu.createdAt) > 0) {
        moiNhat.set(r.pageId, { createdAt: f.createdAt, videoId: r.videoId, giong: r.giong })
      }
    }
  }
  return new Map([...moiNhat].map(([id, { videoId, giong }]) => [id, { videoId, giong }]))
}
