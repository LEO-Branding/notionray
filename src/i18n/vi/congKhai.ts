import type en from '../en/congKhai'
import type { DichVung } from '../kieu'

export default {
  khongTimThay: {
    tieuDe: 'Không tìm thấy trang',
    moTa: 'Trang này không tồn tại hoặc đã được thu hồi.',
  },
  trangKhongTen: 'Trang không tên',
  khungTai: {
    dangTai: 'Đang tải…',
    khongTai: 'Không tải được {nhan}. Bản mới của ứng dụng có thể vừa được phát hành.',
    taiLaiTrang: 'Tải lại trang',
  },
  chuaDongBo: {
    tieuDe: 'Trang chưa sẵn sàng',
    chuTrang: 'Chủ trang chưa đồng bộ nội dung trang này lên máy chủ.',
    thuLai: 'Hãy thử lại sau, hoặc báo cho người đã chia sẻ link.',
  },
  loi: {
    tieuDe: 'Không mở được trang',
    moTa: 'Tạm thời không tải được trang. Hãy thử tải lại sau ít phút.',
  },
  nhanKhoi: {
    manDangNhap: 'màn đăng nhập',
    noiDungTrang: 'nội dung trang',
    bieuMau: 'biểu mẫu',
    mucLuc: 'mục lục',
  },
  duongDan: 'Đường dẫn trang',
  rongCot: {
    thuHep: 'Thu hẹp cột nội dung',
    moRong: 'Mở rộng cột nội dung',
  },
  saoChep: {
    tieuDe: 'Sao chép vào workspace của tôi',
    nut: 'Sao chép',
  },
  trangCon: 'Trang con',
  mucLuc: {
    ten: 'Mục lục',
    mo: 'Mở mục lục',
    dong: 'Đóng mục lục',
  },
  rieng: {
    canDangNhap: {
      tieuDe: 'Trang này được chia sẻ riêng',
      moTa: 'Đăng nhập {ten} bằng email được mời để xem.',
      moTaKhongTen: 'Đăng nhập bằng email được mời để xem.',
      nut: 'Đăng nhập',
    },
    khoaHong: {
      tieuDe: 'Phiên đăng nhập trên máy này không còn hợp lệ',
      moTa: 'Khoá đồng bộ đã bị thu hồi hoặc hết hạn. Đăng nhập lại để tiếp tục xem trang.',
      nut: 'Đăng nhập lại',
    },
    khongDuocMoi: {
      tieuDe: 'Bạn không có trong danh sách được mời',
      taiKhoan: 'Tài khoản',
      khongCoTrongDanhSach: 'không có trong danh sách được mời của trang này.',
      khongEmail: 'Tài khoản đang đăng nhập không có trong danh sách được mời của trang này.',
      huongDan: 'Bấm nút dưới đây để đăng xuất tài khoản hiện tại và đăng nhập bằng email được mời.',
      nut: 'Đăng nhập tài khoản khác',
    },
  },
  form: {
    tenCuaBan: 'Tên của bạn',
    thieuDanhTinhClient: 'Vui lòng nhập tên và email hợp lệ trước khi gửi.',
    canDanhTinh: 'Form này yêu cầu tên và email hợp lệ.',
    thieuBatBuocNhieu: '{n} câu hỏi bắt buộc chưa được trả lời — hãy điền các câu được đánh dấu.',
    thieuBatBuoc: 'Câu hỏi bắt buộc chưa được trả lời — hãy điền câu được đánh dấu.',
    cauHoiLa: 'Một câu hỏi không còn trong form — câu trả lời đó đã được gỡ, hãy gửi lại.',
    traLoiKhongHopLe: 'Một câu trả lời không hợp lệ — hãy kiểm tra lại câu được đánh dấu.',
    quaLon: 'Phản hồi quá lớn — hãy rút ngắn câu trả lời rồi gửi lại.',
    quaTai: 'Hệ thống đang quá tải — hãy thử lại sau ít phút.',
    canDangNhapDaLuu:
      'Phiên đăng nhập không còn hợp lệ — hãy đăng nhập lại (tải lại trang) rồi gửi. Câu trả lời vẫn được giữ trên máy này.',
    canDangNhapChuaLuu:
      'Phiên đăng nhập không còn hợp lệ — hãy đăng nhập lại ở tab khác rồi gửi; trình duyệt không cho lưu nháp, đừng đóng trang.',
    khongDuocMoi: 'Tài khoản của bạn không có trong danh sách được mời của form này.',
    loiMangDaLuu: 'Không gửi được phản hồi. Câu trả lời của bạn vẫn được giữ trên máy này — hãy thử lại.',
    loiMangChuaLuu: 'Không gửi được phản hồi. Trình duyệt không cho lưu nháp — đừng đóng trang, hãy thử lại.',
    daNop: 'Bạn đã nộp form này.',
    camOn: 'Cảm ơn bạn đã gửi phản hồi!',
    guiKhac: 'Gửi phản hồi khác',
    dong: 'Form đã đóng nhận phản hồi.',
    mat: 'Form này không còn nhận phản hồi (link đã thu hồi hoặc không còn là form).',
    nopVoiTuCach: 'Nộp với tư cách',
    tienDo: '{da}/{tong} câu bắt buộc',
    dangGui: 'Đang gửi…',
    gui: 'Gửi phản hồi',
  },
} satisfies DichVung<typeof en>
