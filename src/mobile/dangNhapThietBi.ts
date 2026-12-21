// Vòng đăng nhập thiết bị cho vỏ mobile: cùng hợp đồng với mcp/src/login.ts
// (POST /api/device/start rồi poll tới khi người dùng bấm Cho phép). Không import
// @capacitor; cầu native được truyền vào qua `cau`.
import type { CauNative } from './cau'

export const LINK_VE_APP = 'notionray://login'

export type LyDoLoiThietBi = 'khong-bat-dau' | 'mat-mang' | 'phan-hoi-sai' | 'ma-khong-con' | 'da-giao' | 'het-han' | 'huy'
export type KetQuaThietBi =
  /** `id`: id của key trên server để "Tắt sync" thu hồi được; null khi server cũ không trả. */
  | { kieu: 'xong'; key: string; label: string; id: string | null }
  | { kieu: 'loi'; lyDo: LyDoLoiThietBi; thongDiepServer?: string }

export interface PhuThuocThietBi {
  goc: string
  nen: 'android' | 'ios'
  fetch: typeof fetch
  cau: Pick<CauNative, 'moTrinhDuyet' | 'dongTrinhDuyet' | 'ngheQuayLai'>
  cho(ms: number): Promise<void>
  now(): number
  baoMa(userCode: string, url: string): void
  huy: AbortSignal
  chuKyMs?: number
}

// Phản chiếu USER_CODE_RE / DEVICE_CODE_RE của server (thietBi.ts): userCode đi thẳng
// vào URL mở trình duyệt nên phải kiểm cả dạng trước khi dùng.
const USER_CODE_RE = /^[A-HJ-KM-NP-Z2-9]{4}-[A-HJ-KM-NP-Z2-9]{4}$/
const DEVICE_CODE_RE = /^[0-9a-f]{64}$/
// id key đi vào đường dẫn DELETE /api/keys/<id>: chỉ nhận dạng an toàn cho path.
const KEY_ID_RE = /^[A-Za-z0-9_-]{1,64}$/
// Server cộng thêm ~60 giây hạn khi duyệt; poll quá hạn cục bộ đúng bấy nhiêu để
// không lỡ key vừa được duyệt sát giờ. Trần 15 phút chặn server giả hứa hạn vô tận.
const GIA_HAN_DUYET_MS = 60_000
const TRAN_HAN_MS = 15 * 60_000

const laObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null

async function docJson(r: Response): Promise<unknown> {
  try { return await r.json() } catch { return undefined }
}

// Thông điệp server đi vào UI: bỏ ký tự điều khiển C0/C1.
// eslint-disable-next-line no-control-regex
const lamSach = (s: string) => s.replace(/[\x00-\x1f\x7f-\x9f]/g, '')

export async function dangNhapThietBi(p: PhuThuocThietBi): Promise<KetQuaThietBi> {
  const loi = (lyDo: LyDoLoiThietBi, thongDiepServer?: string): KetQuaThietBi =>
    thongDiepServer === undefined ? { kieu: 'loi', lyDo } : { kieu: 'loi', lyDo, thongDiepServer }
  const chuKy = p.chuKyMs ?? 2000
  if (p.huy.aborted) return loi('huy')

  let deviceCode: string
  let userCode: string
  let hetHanSauMs: number
  try {
    const r = await p.fetch(p.goc + '/api/device/start', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ hostname: p.nen === 'ios' ? 'NotionRay-iOS' : 'NotionRay-Android' }),
      signal: p.huy,
    })
    if (!r.ok) return loi('khong-bat-dau')
    const b = await docJson(r)
    if (!laObject(b) || typeof b.deviceCode !== 'string' || !DEVICE_CODE_RE.test(b.deviceCode)
      || typeof b.userCode !== 'string' || !USER_CODE_RE.test(b.userCode)
      || typeof b.hetHanSauMs !== 'number' || !Number.isFinite(b.hetHanSauMs) || b.hetHanSauMs <= 0) {
      return loi('khong-bat-dau')
    }
    ;({ deviceCode, userCode, hetHanSauMs } = b as { deviceCode: string; userCode: string; hetHanSauMs: number })
  } catch {
    return loi(p.huy.aborted ? 'huy' : 'mat-mang')
  }
  if (p.huy.aborted) return loi('huy')

  // Đánh thức vòng chờ khi người dùng quay lại app (deep link của mình, hoặc resume).
  let danhThuc: (() => void) | null = null
  let canPollNgay = false
  // Đã đánh thức mà request poll chưa gửi: sự kiện quay lại tới thêm (resume kèm deep link) gộp vào lần poll sắp gửi.
  let dangGop = false
  // Request poll đang bay: server có thể đã trả lời trước lúc duyệt, nên deep link tới lúc này đòi thêm một lần poll.
  let dangFetch = false
  const boNghe = p.cau.ngheQuayLai((deepLink) => {
    if (deepLink !== null && !deepLink.startsWith('notionray:')) return
    if (dangGop) return
    if (dangFetch) {
      if (deepLink !== null) canPollNgay = true
      return
    }
    if (danhThuc) { const f = danhThuc; danhThuc = null; dangGop = true; f() } else canPollNgay = true
  })
  const choHoacDanhThuc = () => new Promise<void>((xong) => {
    if (canPollNgay) { canPollNgay = false; xong(); return }
    const ketThuc = () => {
      // Timer của một lượt chờ đã được đánh thức vẫn bắn về sau: chỉ gỡ tay đánh thức nếu nó còn là của lượt này.
      if (danhThuc === ketThuc) danhThuc = null
      p.huy.removeEventListener('abort', ketThuc)
      xong()
    }
    danhThuc = ketThuc
    p.huy.addEventListener('abort', ketThuc)
    void p.cho(chuKy).then(ketThuc, ketThuc)
  })

  try {
    const url = `${p.goc}/?thietBi=${userCode}&tuApp=1`
    p.baoMa(userCode, url)
    try { await p.cau.moTrinhDuyet(url) } catch { /* người dùng vẫn nhập mã tay được từ baoMa */ }

    const hetHan = p.now() + Math.min(hetHanSauMs, TRAN_HAN_MS) + GIA_HAN_DUYET_MS
    while (p.now() < hetHan) {
      await choHoacDanhThuc()
      dangGop = false
      if (p.huy.aborted) return loi('huy')
      let r: Response
      dangFetch = true
      try {
        r = await p.fetch(p.goc + '/api/device/poll', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ deviceCode }),
          signal: p.huy,
        })
      } catch {
        // Mạng điện thoại chập chờn khi chuyển qua lại trình duyệt: lỗi mạng giữa chừng là tạm thời, như 429.
        if (p.huy.aborted) return loi('huy')
        continue
      } finally {
        dangFetch = false
      }
      if (p.huy.aborted) return loi('huy')
      if (r.status === 404) return loi('ma-khong-con')
      if (r.status === 410) {
        const b = await docJson(r)
        return loi('da-giao', laObject(b) && typeof b.message === 'string' ? lamSach(b.message) : undefined)
      }
      // 429, 408 và 5xx là tạm thời (trần chung, server đang deploy, proxy chập): chờ tiếp.
      if (r.status === 429 || r.status === 408 || r.status >= 500) continue
      if (!r.ok) return loi('phan-hoi-sai')
      const b = await docJson(r)
      if (!laObject(b)) return loi('phan-hoi-sai')
      if (b.trangThai === 'cho') continue
      if (b.trangThai === 'san_sang' && typeof b.key === 'string' && typeof b.label === 'string') {
        const id = typeof b.id === 'string' && KEY_ID_RE.test(b.id) ? b.id : null
        return { kieu: 'xong', key: b.key, label: lamSach(b.label), id }
      }
      return loi('phan-hoi-sai')
    }
    return loi('het-han')
  } finally {
    boNghe()
    // Mọi kết quả cuối (cả lỗi và huỷ) đều đóng trang duyệt còn mở trong app.
    try { await p.cau.dongTrinhDuyet() } catch { /* trình duyệt đã đóng */ }
  }
}
