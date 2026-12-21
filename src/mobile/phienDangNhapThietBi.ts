// Phiên đăng nhập thiết bị đang chạy, giữ ở cấp module: DangNhapApp nằm trong popover
// Sync, mà popover unmount nội dung khi đóng — người dùng rời app sang trình duyệt để
// duyệt là popover thường đóng. Phiên sống tiếp ở đây; component chỉ đăng ký nghe trạng
// thái. Chỉ huyPhien() (nút Huỷ) dừng vòng chờ, unmount thì không.
import { returnToDubHopLe } from '../components/dubbing/app/manDub'
import { reloadApp } from '../sync/reloadApp'
import { updateSyncSettings } from '../sync/syncStore'
import type { CauNative } from './cau'
import { dangNhapThietBi, type KetQuaThietBi, type LyDoLoiThietBi } from './dangNhapThietBi'

/** 'huy' không thành trạng thái lỗi: huỷ đưa phiên về idle. 'khong-mo-duoc': không nạp được cầu native. */
export type LyDoLoiPhien = Exclude<LyDoLoiThietBi, 'huy'> | 'khong-mo-duoc'

export type TrangThaiPhien =
  | { kieu: 'idle' }
  | { kieu: 'dang-bat-dau' }
  | { kieu: 'dang-cho'; userCode: string; url: string }
  | { kieu: 'loi'; lyDo: LyDoLoiPhien; thongDiepServer?: string }

export interface ThamSoPhien {
  goc: string
  nen: 'android' | 'ios'
  returnTo?: string
  /** Tiêm cho test; mặc định nạp ./cau lúc bắt đầu để @capacitor/* không vào chunk này. */
  cau?: CauNative
}

const IDLE: TrangThaiPhien = { kieu: 'idle' }
let hienTai: TrangThaiPhien = IDLE
let dangChay: AbortController | null = null
const nguoiNghe = new Set<() => void>()

function dat(tt: TrangThaiPhien): void {
  hienTai = tt
  for (const fn of [...nguoiNghe]) fn()
}

export function trangThaiPhien(): TrangThaiPhien {
  return hienTai
}

/** Dùng với useSyncExternalStore; trả hàm huỷ đăng ký. */
export function ngheTrangThaiPhien(fn: () => void): () => void {
  nguoiNghe.add(fn)
  return () => {
    nguoiNghe.delete(fn)
  }
}

/** Bắt đầu một phiên mới; phiên cũ (nếu còn) bị huỷ. */
export function batDauPhien(tham: ThamSoPhien): void {
  dangChay?.abort()
  const ac = new AbortController()
  dangChay = ac
  dat({ kieu: 'dang-bat-dau' })
  void chay(tham, ac)
}

/** Nút Huỷ: dừng vòng chờ và đóng trang duyệt trong app. */
export function huyPhien(): void {
  dangChay?.abort()
  dangChay = null
  dat(IDLE)
}

/** Chỉ cho test: huỷ phiên còn chạy và quên trạng thái. */
export function datLaiPhienChoTest(): void {
  huyPhien()
  nguoiNghe.clear()
}

async function chay(tham: ThamSoPhien, ac: AbortController): Promise<void> {
  const conLaPhienNay = () => dangChay === ac
  let kq: KetQuaThietBi | { kieu: 'loi'; lyDo: 'khong-mo-duoc'; thongDiepServer?: undefined }
  try {
    const cau = tham.cau ?? (await import('./cau')).taoCauNative()
    kq = await dangNhapThietBi({
      goc: tham.goc,
      nen: tham.nen,
      fetch: (...a) => fetch(...a),
      cau,
      cho: (ms) => new Promise((xong) => setTimeout(xong, ms)),
      now: () => Date.now(),
      baoMa: (userCode, url) => {
        if (conLaPhienNay()) dat({ kieu: 'dang-cho', userCode, url })
      },
      huy: ac.signal,
    })
  } catch (error) {
    console.error('[sync] Could not start device sign-in in the app.', error)
    kq = { kieu: 'loi', lyDo: 'khong-mo-duoc' }
  }
  // Đã bị Huỷ hoặc bị một phiên mới thay: kết quả này không còn ai chờ.
  if (!conLaPhienNay()) return
  dangChay = null
  if (kq.kieu === 'xong') {
    updateSyncSettings({ apiKey: kq.key, apiKeyId: kq.id })
    dat(IDLE)
    reloadApp(tham.returnTo !== undefined && returnToDubHopLe(tham.returnTo) ? tham.returnTo : undefined)
    return
  }
  if (kq.lyDo === 'huy') {
    dat(IDLE)
    return
  }
  dat(kq.thongDiepServer === undefined ? { kieu: 'loi', lyDo: kq.lyDo } : { kieu: 'loi', lyDo: kq.lyDo, thongDiepServer: kq.thongDiepServer })
}
