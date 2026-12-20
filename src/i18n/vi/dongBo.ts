import type en from '../en/dongBo'
import type { DichVung } from '../kieu'

export default {
  hetPhien: 'Key của máy này không còn hiệu lực — hãy đăng nhập lại để bật sync.',
  tieuDe: 'Sync',
  daBat: 'Sync: đã bật',
  saoChepKey: 'Sao chép key của máy này',
  quanLyAudio: 'Quản lý audio lồng tiếng',
  quanLyKey: 'Quản lý key',
  tatSync: 'Tắt sync trên máy này',
  dangNhapLeo: 'Đăng nhập {ten} để bật sync',
  daSaoChep: 'Đã sao chép key vào clipboard.',
  khongSaoChep: 'Không sao chép được key — trình duyệt từ chối quyền clipboard.',
  tatKeyConTrenServer: 'Đã tắt sync trên máy này, nhưng key vẫn còn trên server — vào "Quản lý key" để thu hồi.',
  thuHoiThatBai: 'Thu hồi key thất bại — chưa tắt sync, hãy thử lại.',
  trangThai: {
    'no-key': 'Chỉ lưu trên máy này',
    connecting: 'Đang kết nối…',
    connected: 'Đã đồng bộ realtime',
    disconnected: 'Mất kết nối — vẫn lưu trên máy',
    unauthorized: 'Khoá bị từ chối — chỉ lưu trên máy này',
  },
  key: {
    saiDinhDang: 'Key không đúng định dạng',
    khongHopLe: 'Key không hợp lệ hoặc đã bị thu hồi',
    khongKiemTra: 'Không kiểm tra được key — thử lại sau',
    khongKetNoi: 'Không kết nối được máy chủ — thử lại sau',
    placeholder: 'Dán API key (nk:…)',
    nhan: 'API key',
    dung: 'Dùng key này',
  },
  duyet: {
    loiMoDau: {
      saiDinhDang: 'Đường dẫn duyệt máy không hợp lệ — chạy lại lệnh notionray-mcp login --url <URL server của bạn> để lấy link mới.',
      hetHan: 'Mã thiết bị đã hết hạn (quá 10 phút) — chạy lại lệnh notionray-mcp login --url <URL server của bạn> rồi thử lại.',
      khongGhiDuoc:
        'Trình duyệt đang ở chế độ riêng tư nên không giữ được mã qua bước đăng nhập — đăng nhập xong, chạy lại lệnh notionray-mcp login --url <URL server của bạn> trên máy của bạn.',
    },
    tieuDe: 'Cho phép máy chạy NotionRay MCP?',
    maTrungKhop: 'Mã trên terminal phải trùng với mã này:',
    chiBamKhi: 'Chỉ bấm Cho phép nếu bạn vừa chạy lệnh',
    sauLenh: 'trên máy của mình.',
    mayNhanKey: 'Máy đó sẽ nhận một key riêng (thu hồi được ở Đồng bộ → Quản lý key).',
    goLai:
      'Gõ lại 4 ký tự cuối của mã để xác nhận — mã phải trùng với mã trên terminal của chính bạn, việc gõ lại là hàng rào chống bấm nhầm nếu link này do người khác gửi tới.',
    nhanGoLai: 'Gõ lại 4 ký tự cuối của mã để xác nhận',
    choPhep: 'Cho phép',
    huy: 'Huỷ',
    dangNhapTruoc: 'Đăng nhập trước, mã sẽ được giữ lại cho tới khi bạn quay về.',
    dangNhapLeo: 'Đăng nhập {ten}',
    daCapKey: 'Đã cấp key cho máy ({nhan}) — quay lại terminal, lệnh login sẽ tự hoàn tất.',
    loi403: 'Chỉ tài khoản quản trị viên mới duyệt được máy chạy MCP.',
    loi404: 'Mã không đúng hoặc đã hết hạn (10 phút) — chạy lại lệnh login rồi thử lại.',
    loi409: 'Mã này đã được duyệt rồi — nếu terminal chưa nhận key, chạy lại lệnh login.',
    loiKhac: 'Không duyệt được (HTTP {status}).',
    loiMang: 'Không gọi được server — kiểm tra mạng rồi thử lại.',
  },
} satisfies DichVung<typeof en>
