import { t } from '../i18n'

/**
 * Lỗi mang theo mã HTTP, để chỗ bắt phân biệt được 401 với mọi lỗi khác.
 *
 * Vì sao cần: `throw new Error('HTTP 401')` buộc chỗ bắt phải dò chuỗi để biết
 * chuyện gì xảy ra — mong manh và im lặng sai khi thông điệp đổi.
 */
export class LoiHttp extends Error {
  // Khai báo tường minh chứ không dùng parameter property: `erasableSyntaxOnly`
  // của dự án cấm cú pháp đó (TS1294) vì nó sinh code chứ không chỉ xoá kiểu.
  readonly status: number

  constructor(status: number) {
    super(`HTTP ${status}`)
    this.name = 'LoiHttp'
    this.status = status
  }
}

/**
 * Thông điệp dùng chung cho mọi lượt gọi bị 401.
 *
 * 401 khác hẳn các lỗi khác về mặt hành động: người dùng KHÔNG thể sửa bằng
 * cách thử lại. Sau SSO, mọi xác thực đi bằng chính `apiKey` (Bearer) chứ
 * không còn cookie phiên — 401 nghĩa là key đó đã bị THU HỒI (tắt sync ở máy
 * khác, hoặc bị xoá từ màn quản lý key), không phải một phiên đăng nhập hết
 * hạn theo thời gian.
 *
 * Là hàm chứ không phải hằng: catalog chỉ có sau khi nạp, còn hằng thì tính lúc
 * nạp module, trước đó.
 */
export function thongDiepHetPhien(): string {
  return t('dongBo.hetPhien')
}

/** Lỗi này có phải do phiên đăng nhập hết hạn không. */
export function laHetPhien(error: unknown): boolean {
  return error instanceof LoiHttp && error.status === 401
}
