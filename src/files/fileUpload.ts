import { urlServer } from '../lib/gocServer'
import { readSyncSettings } from '../sync/syncStore'
import { t } from '../i18n/dich'
import { thongDiepLoiServer } from '../share/loiServer'

/** Trần MỖI file — phải khớp MAX_FILE_BYTES phía server (server/src/files.ts):
 *  kiểm ở client trước để không tốn băng thông upload rồi mới nhận 413. */
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024

/**
 * Upload một file lên server, trả về URL same-origin `/api/files/<id>` để gán
 * thẳng vào `props.url` của image/video/audio/file block. Hàm này được Editor.tsx
 * bọc rồi truyền làm option `uploadFile` của BlockNote. LƯU Ý: BlockNote KHÔNG
 * hiển thị `error.message` (FilePanel bare-catch chỉ hiện chuỗi tĩnh, đường
 * paste/drop thì nuốt hẳn reject — đã đọc source 0.52.1), nên message ở đây
 * tới người dùng qua toast của App (Editor.tsx bắt rồi gọi `onUploadError`).
 * Mọi thông điệp qua t() thành câu người dùng đọc được, không phải mã lỗi.
 *
 * Raw body, KHÔNG multipart — cố ý: trần bodyLimit toàn cục /api/* phía server
 * là 10MB, gói multipart thì boundary/header đẩy file đúng 10MB vượt trần.
 * Module này KHÔNG import @blocknote/* nên import tĩnh ở đâu cũng không ảnh
 * hưởng bundle entry.
 */
export async function uploadFile(file: File): Promise<string> {
  const { apiKey } = readSyncSettings()
  if (apiKey === null) {
    throw new Error(t('khung.chiaSe.api.chuaKetNoiTep'))
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error(t('khung.chiaSe.api.tepQuaLon'))
  }
  const res = await fetch(urlServer(`/api/files?name=${encodeURIComponent(file.name)}`), {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': file.type || 'application/octet-stream',
    },
    body: file,
  })
  if (!res.ok) {
    if (res.status === 401) {
      throw new Error(t('khung.chiaSe.api.keyHetHan'))
    }
    // Mã lỗi server (vd quota 413) dựng câu theo ngôn ngữ UI; body không phải JSON
    // (proxy/Caddy chết giữa đường) thì rơi về lỗi chung kèm mã.
    const than: unknown = await res.json().catch(() => null)
    throw new Error(thongDiepLoiServer(than, () => t('khung.chiaSe.api.httpTep', { ma: res.status })))
  }
  return ((await res.json()) as { url: string }).url
}
