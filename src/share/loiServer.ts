import { t, tSo } from '../i18n/dich'
import type { KhoaDich } from '../i18n/kieu'

// Tập mã đã biết, có kiểu: `t()` trả lại chính tên khoá khi khoá thiếu, nên không tra chuỗi tự do.
const MA_CAU_CO_DINH = {
  'too-large': 'loiServer.too-large',
  'slug-conflict': 'loiServer.slug-conflict',
  forbidden: 'loiServer.forbidden',
  'nhan-tu-dong': 'loiServer.nhan-tu-dong',
  'sso-khong-lien-lac-duoc': 'loiServer.sso-khong-lien-lac-duoc',
} as const satisfies Record<string, KhoaDich>

const LOAI_TEP = {
  tai_khoan: 'loiServer.quota-exceeded.tai_khoan',
  he_thong: 'loiServer.quota-exceeded.he_thong',
} as const satisfies Record<string, KhoaDich>

const laSo = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

function cauTheoMa(than: Record<string, unknown>): string | null {
  const ma = than.error
  if (typeof ma !== 'string') return null
  if (Object.hasOwn(MA_CAU_CO_DINH, ma)) return t(MA_CAU_CO_DINH[ma as keyof typeof MA_CAU_CO_DINH])
  if (ma === 'sso-tu-choi') return t(than.lyDo === 'da-dung' ? 'loiServer.sso-da-dung' : 'loiServer.sso-tu-choi')
  if (ma === 'qua-tran-key') return laSo(than.tran) ? tSo('loiServer.qua-tran-key', than.tran) : null
  if (ma === 'quota-exceeded') {
    const loai = than.loai
    if (loai === 'link') return laSo(than.tran) ? tSo('loiServer.quota-exceeded.link', than.tran) : null
    if (typeof loai === 'string' && Object.hasOwn(LOAI_TEP, loai) && laSo(than.mb)) {
      return t(LOAI_TEP[loai as keyof typeof LOAI_TEP], { mb: than.mb })
    }
  }
  return null
}

/**
 * Câu lỗi từ thân JSON của server. Mã đã biết VÀ đủ trường hợp lệ thì dựng từ catalog
 * (đúng ngôn ngữ người dùng); mã lạ hoặc thiếu trường (server cũ) thì rơi về `message`
 * của server, rồi tới `duPhong`.
 */
export function thongDiepLoiServer(than: unknown, duPhong: () => string): string {
  if (typeof than !== 'object' || than === null) return duPhong()
  const body = than as Record<string, unknown>
  const cau = cauTheoMa(body)
  if (cau !== null) return cau
  return typeof body.message === 'string' && body.message !== '' ? body.message : duPhong()
}
