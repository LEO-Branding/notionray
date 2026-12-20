import type en from '../en/loiServer'
import type { DichVung } from '../kieu'

export default {
  'qua-tran': 'Form này đã nhận đủ số phản hồi cho phép — chủ form cần xoá bớt trước khi nhận thêm.',
  invalid_body: 'Dữ liệu gửi lên không hợp lệ.',
  not_found: 'Không tìm thấy trang hoặc task.',
  da_nhan: 'Task đã có worker nhận trước đó.',
  sai_trang_thai: 'Task không còn ở trạng thái chờ.',
  store_failed: 'Worker lưu kết quả thất bại — thử lại.',
  payload_too_large: 'Dữ liệu worker gửi về quá lớn.',
  file_khong_ton_tai: 'File worker tham chiếu không còn tồn tại.',
  trang_da_xoa: 'Trang đã bị xoá trước khi worker ghi xong.',
  giong_local_khong_con: 'Giọng local không còn — chọn giọng khác rồi thử lại.',
  het_luot_ngay: 'Bạn đã dùng hết lượt lồng tiếng hôm nay, thử lại sau 24 giờ.',
  dubbing_tat: 'Lồng tiếng đang tắt trên máy chủ này.',
  giong_chi_admin: 'Giọng OpenAI chỉ dành cho quản trị viên.',
  tran_ai_ngay: 'Đã chạm trần AI hôm nay — trần làm mới lúc 07:00 sáng (giờ VN).',
  ai_chua_cau_hinh: 'AI chưa được cấu hình trên server.',
  llm_qua_tai: 'Nhà cung cấp AI đang quá tải — thử lại sau ít phút.',
  llm_loi: 'Gọi AI thất bại — thử lại.',
  'quota-exceeded': {
    link: {
      one: 'Đã chạm trần {n} link công khai — hãy gỡ bớt link cũ.',
      other: 'Đã chạm trần {n} link công khai — hãy gỡ bớt link cũ.',
    },
    tai_khoan: 'Hết dung lượng lưu trữ ({mb} MB mỗi tài khoản) — hãy xoá bớt tệp cũ.',
    he_thong: 'Kho tệp của hệ thống đã đầy ({mb} MB) — hãy dọn audio cũ.',
  },
  'too-large': 'Tệp vượt quá 10 MB.',
  'slug-conflict': 'Không tạo được link công khai — hãy thử đổi tên trang.',
  forbidden: 'Tính năng này chỉ dành cho quản trị viên.',
  'qua-tran-key': {
    one: 'Mỗi tài khoản tối đa {n} key. Hãy thu hồi key cũ trước.',
    other: 'Mỗi tài khoản tối đa {n} key. Hãy thu hồi key cũ trước.',
  },
  'nhan-tu-dong':
    'Nhãn trùng khuôn nhãn tự động ("Máy YYYY-MM-DD" hoặc "MCP <máy> YYYY-MM-DD") — hãy chọn nhãn khác.',
  'sso-khong-lien-lac-duoc': 'Không liên lạc được với máy chủ đăng nhập — hãy thử lại sau ít phút.',
  'sso-tu-choi': 'Đăng nhập không hợp lệ hoặc đã hết hạn, hãy đăng nhập lại.',
  'sso-da-dung': 'Phiên đăng nhập này đã được dùng lại, hãy đăng nhập lại.',
} satisfies DichVung<typeof en>
