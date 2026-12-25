import '@testing-library/jest-dom/vitest'
import { afterAll, afterEach, beforeEach, vi } from 'vitest'
import { cleanup } from '@testing-library/react'
import { napNgonNgu } from '../i18n/dich'
import { CAC_VUNG_APP } from '../i18n/vungApp'
import { caiResizeObserverGia, donResizeObserverGia } from './resizeObserverGia'
import { xaTimerConLai } from './xaTimer'

// Test hiện có khớp chữ tiếng Việt, còn jsdom mặc định en-US: chốt vi (đủ mọi vùng,
// vì napNgonNgu thay cả kho) để không phải sửa từng assertion.
await napNgonNgu('vi', CAC_VUNG_APP)

// Dubbing is opt-in per build; the suites that exercise it expect it on. Per test (not
// once) because a file that calls vi.unstubAllEnvs() would otherwise drop it; a test for
// the "off" case stubs '' itself.
beforeEach(() => {
  vi.stubEnv('VITE_NOTIONRAY_DUBBING', '1')
})

afterEach(() => {
  cleanup()
  donResizeObserverGia()
})

// Once per file, just before jsdom goes away: see xaTimer.ts.
afterAll(xaTimerConLai)

// @radix-ui/react-use-size gọi `new ResizeObserver` VÔ ĐIỀU KIỆN trong
// PopperContent (floating-ui thì tự tắt khi thiếu API — nó KHÔNG phải lý do).
// jsdom không có ResizeObserver. Bản giả có phát được callback:
// stub rỗng làm MỌI hành vi resize toàn repo không thể fail — test
// muốn đo resize thì gọi `phatResize` từ ./resizeObserverGia.
caiResizeObserverGia()
// IntersectionObserver thì KHÔNG cài ở đây, cố ý: `PublicToc.test.tsx` khẳng
// định jsdom vắng API đó để chạy nhánh phòng thủ. Test nào cần (block
// `youtube` nổi khi cuộn) tự cài bản giả từ ./intersectionObserverGia.

// jsdom không layout nên không implement scrollIntoView; gọi thẳng sẽ ném
// TypeError và làm đỏ mọi test render CategoryTabs. Stub rỗng — test nào cần
// quan sát lời gọi thì tự spy lên nó (xem CategoryTabs.test.tsx).
if (typeof Element.prototype.scrollIntoView !== 'function') {
  Element.prototype.scrollIntoView = function scrollIntoViewStub() {}
}
