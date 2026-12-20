import type { VaiTro } from '../db.js'

/** Danh tính do một plugin đăng nhập xác minh ra; lõi chỉ biết hình dạng này, không biết nguồn. */
export interface DanhTinhNgoai {
  id: string
  email: string
  role: VaiTro
  jti: string
  hetHan: Date
}

/**
 * `khong_lien_lac_duoc` — KHÔNG phải lỗi của token: nguồn xác minh (vd. JWKS)
 * không tới được. Route trả 503 "thử lại sau" chứ không 401 "đăng nhập lại".
 */
export type MaLoiXacMinh = 'token_hong' | 'thieu_claim' | 'id_hong' | 'khong_lien_lac_duoc'

export class LoiXacMinh extends Error {
  readonly ma: MaLoiXacMinh
  constructor(ma: MaLoiXacMinh, message: string, options?: { cause: unknown }) {
    super(message, options)
    // Giữ tên cũ: log và thông điệp vận hành đang tìm theo "LoiSso".
    this.name = 'LoiSso'
    this.ma = ma
  }
}

export type XacMinhDangNhap = (token: string) => Promise<DanhTinhNgoai>

export interface ServerPlugin<C = unknown> {
  id: string
  /** Ném khi thiếu/sai biến bắt buộc, để server không khởi động nửa vời. */
  docCauHinh(env: Record<string, string | undefined>): C
  taoXacMinhDangNhap?(cauHinh: C): XacMinhDangNhap
}

export interface PluginDaNap {
  plugin: ServerPlugin
  cauHinh: unknown
}
