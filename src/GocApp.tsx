import App from './App.tsx'
import ErrorBoundary from './components/ErrorBoundary.tsx'
import { chonNgonNgu } from './i18n'

// Ném BÊN TRONG ErrorBoundary: catalog ngôn ngữ hỏng thì hiện màn phục hồi thay vì
// render App với chuỗi là khoá thô.
function NemLoi({ loi }: { loi: unknown }): never {
  throw loi
}

/** Gốc cây render của app. `loi` là lỗi nạp catalog trả về từ `khoiDongNgonNgu` (null = nạp xong). */
export default function GocApp({ loi }: { loi: unknown }) {
  return <ErrorBoundary lang={loi != null ? chonNgonNgu() : undefined}>{loi != null ? <NemLoi loi={loi} /> : <App />}</ErrorBoundary>
}
