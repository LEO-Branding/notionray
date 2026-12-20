import { useEffect } from 'react'
import { onQuaTran } from '../collab/connection'
import { layTranTrang } from '../collab/tranInfo'
import { t, tSo } from '../i18n/dich'

export function useBaoQuaTran(baoLoi: (message: string) => void) {
  // SSO — server từ chối MỞ một trang MỚI (không phải cả socket/khoá)
  // khi tài khoản đã chạm trần số trang miễn phí. Đăng ký một lần cho cả đời
  // App; `baoLoi` chỉ đọc `dispatch` (ổn định từ context) nên effect deps rỗng
  // không kẹt thông điệp cũ. Không cần `docName` trong thông điệp: người dùng
  // đang đứng ngay tại trang vừa bị từ chối.
  //
  // Nêu rõ CÁCH ĐẾM để người dùng không thắc mắc
  // "tôi mới xoá sao vẫn chưa đăng được": server đếm trang còn trong workspace
  // KỂ CẢ Thùng rác (`demTrangSong`, tran.ts) — xoá HẲN trong Thùng rác mới
  // giải phóng (đếm dòng `documents` thì "xoá bớt trang" không có tác dụng gì:
  // dòng đó chỉ mất sau 30 ngày orphanGc). Số trang thật lấy qua
  // `layTranTrang()` (GET /api/me) — gọi lại mỗi lần bị từ chối thay vì cache
  // MỘT lần cho cả đời App: route này chạy
  // `sumFileBytes` + `demTrangSong` (parse workspace doc) + `demLinkCongKhai`
  // — không "nhẹ" theo nghĩa một SELECT đơn, nhưng chấp
  // nhận được vì `docManager.ts` đã `detach()` provider bị từ chối nên MỖI trang chỉ kích hoạt đúng MỘT lượt gọi mỗi lần mở, không
  // lặp lại theo mỗi ký tự gõ. Luôn đúng nếu trần đổi giữa chừng, và không
  // cần thêm state sống suốt đời App cho một toast hiếm khi xảy ra.
  //
  // Sau `detach()`, trang bị từ chối chuyển
  // hẳn sang offline TỚI KHI đóng/mở lại (không tự đồng bộ ngầm), nên câu
  // toast PHẢI nói đủ hai ý: (1) nội dung hiện chỉ nằm trên máy, chưa lên máy
  // chủ — không phải "vẫn ổn, chỉ là chậm"; (2) cách khôi phục là xoá bớt
  // trang RỒI MỞ LẠI đúng trang này (đóng/mở lại mới kích hoạt auth lại ở
  // `docManager.ts`, không phải "thử lại" chung chung). Lỗi fetch (mất mạng,
  // khoá hết hạn, quá 3s — xem `AbortSignal.timeout` ở `tranInfo.ts`) rơi về
  // câu không có số; `.catch` là lưới an toàn thứ hai — dù `layTranTrang` đã
  // tự nuốt lỗi, một lần sửa sau này lỡ để lọt throw cũng không được nuốt mất
  // toast chính.
  useEffect(() => {
    return onQuaTran(() => {
      const baoDaChamTran = (trang: number | null) => {
        baoLoi(
          trang === null ? t('khung.trang.quaTran.khongSo') : tSo('khung.trang.quaTran.coSo', trang),
        )
      }
      void layTranTrang()
        .then(baoDaChamTran)
        .catch(() => baoDaChamTran(null))
    })
  }, [])
}
