import type { ComponentType } from 'react'

// Redirect là một kiểu đăng nhập. Lõi ẩn kiểu này khi app không chạy trên origin của server, vì lượt
// quay về không tới được app; khi đó ô dán key (DangNhapBangKey) là đường đăng nhập.
// Giữ đủ tham số mà các nơi gọi dùng: urlDangNhap(hostname, promptLogin) ở ManChiaSeRieng.tsx,
// ghiNonceSso(returnTo) ở ManDangNhapDub/ThanhDub.
export interface DangNhapChuyenHuong {
  kieu: 'chuyen-huong'
  /** Tên dịch vụ đăng nhập hiện cho người dùng (vd. "id.example.com"), điền vào chữ "Đăng nhập {ten}". */
  ten: string
  url(tuyChon?: { hostname?: string; promptLogin?: boolean }): string
  truocKhiDi?(returnTo?: string): void
}

// Union một thành viên: kiểu đăng nhập khác thêm thành viên mới để tsc buộc mọi chỗ dùng xử lý nó.
export type CachDangNhap = DangNhapChuyenHuong

export interface ClientPlugin {
  id: string
  dangNhap?: CachDangNhap
  hieuUngApp?: ComponentType
}

// Bản cho entry /p/: không kéo React hay phần còn lại của plugin vào bundle công khai.
export interface ClientPluginCongKhai {
  id: string
  dangNhap?: CachDangNhap
}
