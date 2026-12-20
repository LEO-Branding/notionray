import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { khoiDongNgonNgu } from '../i18n/khoiDong'
import { CAC_VUNG_CONG_KHAI } from '../i18n/vungCongKhai'
import KhongTimThayTrang from './KhongTimThayTrang'
import PublicPage from './PublicPage'
import { docSlugFromPath } from './publicSlug'
// Trang public là bundle riêng — phải import font riêng, không hưởng từ app.
// index.css mặc định của mỗi package chỉ có face 'normal' — vì src/index.css
// khai font-synthesis: none nên trình duyệt KHÔNG được giả nghiêng/đậm, và
// vì cùng nằm trong family đó nó cũng không rơi về system-ui. Thiếu các
// import italic/bold dưới đây thì <em>/<i> và code đậm mất nghiêng/đậm lặng lẽ.
import '@fontsource-variable/inter'
import '@fontsource-variable/inter/wght-italic.css'
import '@fontsource/jetbrains-mono'
import '@fontsource/jetbrains-mono/400-italic.css'
import '@fontsource/jetbrains-mono/700.css'
import '../index.css'

const duongDan = docSlugFromPath(location.pathname)
// Import cụ thể, không qua barrel ../i18n: barrel kéo cả glob catalog của app vào bundle /p/.
// Catalog hỏng thì vẫn render (chuỗi hiện khoá) — trang công khai không được trắng vì chữ.
void khoiDongNgonNgu(CAC_VUNG_CONG_KHAI).then(({ loi }) => {
  if (loi != null) console.error('[i18n] catalog load failed; rendering with raw keys', loi)
  const root = createRoot(document.getElementById('root') as HTMLElement)
  root.render(
    <StrictMode>
      {duongDan === null ? (
        <KhongTimThayTrang />
      ) : (
        <PublicPage slug={duongDan.slug} pageId={duongDan.pageId} />
      )}
    </StrictMode>,
  )
})
