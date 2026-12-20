// Chuỗi chảy vào markdown/HTML xuất ra. Đây là hợp đồng dữ liệu với agent và blog, nên giữ
// tiếng Việt từng byte và KHÔNG đi qua t(): xuất không được đổi theo ngôn ngữ giao diện.
export const TRANG_KHONG_TEN_XUAT = 'Trang không tên'

/** Heading đứng ngay trước khối lồng tiếng; khớp `server/src/agentTasks.ts` nên không đổi theo ngôn ngữ. */
export const HEADING_LONG_TIENG_XUAT = 'Lồng tiếng'

/** Tiêu đề bảng phụ đề do worker ghi; headless và `timDuLieu` so khớp từng byte nên không qua `t()`. */
export const TIEU_DE_BANG_PHU_DE_XUAT = ['Thời gian', 'Gốc', 'Tiếng Việt'] as const

/** Chỗ giữ chỗ của khối không xuất được ra markdown. */
export const choGiuChoXuat = (ten: string): string => `[${ten} — xem bản đầy đủ trên web]`

export const TEN_KHOI_XUAT = {
  tongHop: 'Khối tổng hợp',
  baoGia: 'Bảng báo giá',
  tienDo: 'Bảng theo dõi tiến độ',
} as const

/** Bộ chữ của đáp án một câu hỏi. Mặc định (bên dưới) là bản xuất; giao diện truyền bộ `t()`. */
export interface ChuCauTraLoi {
  co: string
  cauHoiChuaDatTen: string
  chuaTraLoi: string
}

/** Bộ chữ của khối Tổng hợp; `cauTraLoi` đi kèm vì nhãn câu không tên lấy từ `hienThiCauHoi`. */
export interface ChuTongHopForm {
  cauTraLoi: ChuCauTraLoi
  tieuDeMacDinh: string
  chuaCoCauHoi: string
  daTraLoi: (daTraLoi: number, tong: number) => string
  /** Phần nối thêm khi còn câu trống, đã gồm dấu phân cách. */
  conTrong: (soCau: number) => string
  canhBao: (danhSach: string) => string
}

export const CHU_CAU_TRA_LOI_XUAT: ChuCauTraLoi = {
  co: 'Có',
  cauHoiChuaDatTen: 'Câu hỏi chưa đặt tên',
  chuaTraLoi: 'Chưa trả lời',
}

export const CHU_TONG_HOP_XUAT: ChuTongHopForm = {
  cauTraLoi: CHU_CAU_TRA_LOI_XUAT,
  tieuDeMacDinh: 'Tổng hợp',
  chuaCoCauHoi: 'Chưa có câu hỏi nào',
  daTraLoi: (daTraLoi, tong) => `Đã trả lời ${daTraLoi}/${tong} câu`,
  conTrong: (soCau) => ` · ${soCau} câu còn trống`,
  canhBao: (danhSach) => `⚠ Chưa trả lời: ${danhSach}`,
}

/** Tên nhóm prompt mà script nhập prompt dùng làm tiêu đề trang con: dữ liệu, không phải chữ giao diện. */
export const TEN_NHOM_XUAT: Record<string, string> = {
  khac: 'Khác',
  'generate': 'Tạo ảnh tự do',
  'grounded-generate': 'Tạo ảnh có tra cứu',
  'swap-style': 'Đổi phong cách',
  'baby-photo': 'Ảnh bé',
  'patriotic-photo': 'Ảnh yêu nước',
  'beauty-photo': 'Ảnh làm đẹp',
  'entrepreneur-photo': 'Ảnh doanh nhân',
  'mid-autumn-photo': 'Ảnh Trung thu',
  'greeting-card': 'Thiệp chúc mừng',
  'restore': 'Phục hồi ảnh',
  'architecture-ideator': 'Ý tưởng kiến trúc',
  'dress-model': 'Mặc thử trang phục',
  'batch-logo': 'Logo',
  'batch-banner': 'Banner',
  'batch-poster': 'Poster',
  'batch-thumbnail': 'Thumbnail',
}
