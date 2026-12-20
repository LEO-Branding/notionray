// Pha 3 — đưa ảnh cục bộ lên server rồi viết lại đường dẫn trong markdown.
import path from 'node:path'
import type { ThamChieu } from './chuyenDoi'

/** Phải khớp MAX_FILE_BYTES phía server (server/src/files.ts) — kiểm ở đây để
 *  không tốn băng thông tải rồi mới nhận 413. */
export const TRAN_FILE = 10 * 1024 * 1024

const DUOI_VIDEO = new Set(['.mp4', '.mov', '.webm', '.avi', '.mkv'])

export interface BoQua {
  duongDan: string
  lyDo: 'video' | 'qua-tran' | 'khong-thay' | 'loi-tai-len'
}

export interface DepsTaiLen {
  fetchFn: typeof fetch
  baseUrl: string
  key: string
  /** Kho dùng chung cả đợt: đường dẫn tuyệt đối → URL trên server. */
  khoAnh: Record<string, string>
  docFile: (duongDan: string) => { duLieu: Uint8Array; kichThuoc: number } | null
}

function ghiChuBoQua(ten: string, lyDo: BoQua['lyDo'], chiTiet?: string): string {
  const chu = lyDo === 'video' ? 'video'
    : lyDo === 'qua-tran' ? 'vượt 10 MB'
    : lyDo === 'khong-thay' ? 'không tìm thấy tệp'
    : (chiTiet ?? 'tải lên lỗi')
  return `*(Bỏ qua khi nhập: ${ten} — ${chu})*`
}

const MIME: Record<string, string> = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml',
}

export async function taiMediaVaThay(
  markdown: string,
  media: ThamChieu[],
  thuMucChua: string,
  deps: DepsTaiLen,
): Promise<{ markdown: string; boQua: BoQua[] }> {
  let ketQua = markdown
  const boQua: BoQua[] = []

  for (const tc of media) {
    const duongDan = path.resolve(thuMucChua, tc.dich)
    const ten = path.basename(tc.dich)
    const duoi = path.extname(tc.dich).toLowerCase()

    const daCo = deps.khoAnh[duongDan]
    if (daCo !== undefined) {
      ketQua = ketQua.split(tc.token).join(daCo)
      continue
    }
    if (DUOI_VIDEO.has(duoi)) {
      ketQua = thayCaKhoiAnh(ketQua, tc.token, ghiChuBoQua(ten, 'video'))
      boQua.push({ duongDan, lyDo: 'video' })
      continue
    }
    const file = deps.docFile(duongDan)
    if (file === null) {
      ketQua = thayCaKhoiAnh(ketQua, tc.token, ghiChuBoQua(ten, 'khong-thay'))
      boQua.push({ duongDan, lyDo: 'khong-thay' })
      continue
    }
    if (file.kichThuoc > TRAN_FILE) {
      ketQua = thayCaKhoiAnh(ketQua, tc.token, ghiChuBoQua(ten, 'qua-tran'))
      boQua.push({ duongDan, lyDo: 'qua-tran' })
      continue
    }
    const res = await deps.fetchFn(`${deps.baseUrl}/api/files?name=${encodeURIComponent(ten)}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${deps.key}`,
        'Content-Type': MIME[duoi] ?? 'application/octet-stream',
      },
      // Copy sang ArrayBuffer thuần: cùng bẫy TS2769 đã ghi ở
      // server/src/files.ts (route GET /api/files/:id) — type BodyInit của
      // lib DOM bản này không nhận thẳng Uint8Array dù runtime chạy đúng.
      body: new Uint8Array(file.duLieu).buffer as ArrayBuffer,
    })
    if (!res.ok) {
      // 401 nghĩa là khoá API sai/hết hạn — lỗi TOÀN CỤC, mọi ảnh còn lại
      // trong đợt chạy đều sẽ hỏng cùng lý do. Ném lỗi dừng hẳn thay vì lặng
      // lẽ gán 'qua-tran' cho từng ảnh: nếu không, một đợt ~250 ảnh sẽ ghi
      // 250 dòng "vượt 10 MB" giả, che mất sự cố khoá hỏng và còn tốn 250
      // lượt gọi mạng vô ích (tất cả đều thất bại giống hệt nhau).
      if (res.status === 401) {
        throw new Error(`Tải ảnh lên thất bại: HTTP 401 — khoá API không hợp lệ hoặc đã hết hạn, dừng nhập.`)
      }
      // 413 mới đúng là quá trần thật (server tự đo lại, có thể trần đo ở
      // client và server lệch nhau) — các mã lỗi HTTP khác (403, 404, 500,…)
      // không phải do file quá lớn nên không được gán nhãn 'qua-tran'.
      if (res.status === 413) {
        ketQua = thayCaKhoiAnh(ketQua, tc.token, ghiChuBoQua(ten, 'qua-tran'))
        boQua.push({ duongDan, lyDo: 'qua-tran' })
        continue
      }
      const chiTiet = `tải lên lỗi HTTP ${res.status}`
      ketQua = thayCaKhoiAnh(ketQua, tc.token, ghiChuBoQua(ten, 'loi-tai-len', chiTiet))
      boQua.push({ duongDan, lyDo: 'loi-tai-len' })
      continue
    }
    const url = ((await res.json()) as { url: string }).url
    deps.khoAnh[duongDan] = url
    ketQua = ketQua.split(tc.token).join(url)
  }
  return { markdown: ketQua, boQua }
}

/** Bỏ cả cú pháp `![...](token)` chứ không chỉ thay token — một ảnh không nhập
 *  được mà giữ lại `![](ghi chú)` thì trang hiện ảnh vỡ. */
function thayCaKhoiAnh(markdown: string, token: string, thayBang: string): string {
  const thoat = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return markdown.replace(new RegExp(`!\\[[^\\]]*\\]\\(${thoat}\\)`, 'g'), thayBang)
}
