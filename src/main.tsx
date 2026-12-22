import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// Font self-host qua fontsource: woff2 chia theo unicode-range nên trình
// duyệt chỉ tải subset cần (latin + vietnamese), không CDN, không FOUT dài.
// index.css mặc định của mỗi package chỉ có face 'normal' — vì src/index.css
// khai font-synthesis: none nên trình duyệt KHÔNG được giả nghiêng/đậm, và
// vì cùng nằm trong family đó nó cũng không rơi về system-ui. Thiếu các
// import italic/bold dưới đây thì <em>/<i> và code đậm mất nghiêng/đậm lặng lẽ.
import '@fontsource-variable/inter'
import '@fontsource-variable/inter/wght-italic.css'
import '@fontsource/jetbrains-mono'
import '@fontsource/jetbrains-mono/400-italic.css'
import '@fontsource/jetbrains-mono/700.css'
import './index.css'
import GocApp from './GocApp.tsx'
import { CAC_VUNG_APP } from './i18n/vungApp.ts'
import { khoiDongNgonNgu } from './i18n/khoiDong.ts'
import { requestPersistentStorage } from './persistence/persistentStorage.ts'
import { xoaDuLieuCucBoNeuDanhDau } from './persistence/xoaDuLieuCucBo.ts'
import { setGiaiUrlTep, setUrlServer } from './lib/giaiUrlTep.ts'
import { urlServer, urlTep } from './lib/gocServer.ts'

// Block trong schema.ts giải URL file qua lib/giaiUrlTep (không được import gocServer vì
// bundle agent ở server cũng kéo chúng). Cài trước render để lượt vẽ đầu đã đúng gốc server.
setGiaiUrlTep(urlTep)
setUrlServer(urlServer)

// KHÔNG await: đây là tăng cường cho IndexedDB, không phải điều kiện để app
// chạy. Chờ nó là hoãn khung hình đầu tiên vì một thứ có thể mất vài trăm ms
// (Firefox còn dựng hộp thoại hỏi người dùng). Hàm tự nuốt mọi lỗi.
void requestPersistentStorage()

// CÓ await, và đứng TRƯỚC render: đổi tài khoản ở lượt trước đã đánh dấu xoá
// dữ liệu cục bộ của chủ cũ; phải xoá khi CHƯA doc nào mở (deleteDatabase bị
// chặn bởi kết nối đang mở). Không có dấu thì hàm trả về ngay, không tốn gì.
// Hàm tự nuốt mọi lỗi, nhưng vẫn `allSettled` cho chắc: ErrorBoundary nằm BÊN
// TRONG cây render nên không bắt được gì xảy ra trước `createRoot` — một
// reject ở đây là trang trắng không lỗi. Catalog ngôn ngữ nạp song song cùng việc
// xoá; khoiDongNgonNgu không reject, lỗi nạp quay lại qua `loi` để GocApp quyết định.

void Promise.allSettled([khoiDongNgonNgu(CAC_VUNG_APP), xoaDuLieuCucBoNeuDanhDau()]).then(
  ([ngonNgu]) => {
    const loi = ngonNgu.status === 'fulfilled' ? ngonNgu.value.loi : ngonNgu.reason
    createRoot(document.getElementById('root')!).render(
      <StrictMode>
        <GocApp loi={loi} />
      </StrictMode>,
    )
  },
)
