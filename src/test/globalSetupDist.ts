import { ensureFreshDistBuild } from './ensureFreshDistBuild'

// Wrapper cho `test.globalSetup` (vite.config.ts). Vitest chạy file này trong
// tiến trình chính, MỘT LẦN, TRƯỚC khi spawn bất kỳ worker test nào — xem WHY
// đầy đủ trong ensureFreshDistBuild.ts. Export default đúng theo hợp đồng
// globalSetup của vitest (hàm đồng bộ hoặc async; ném lỗi = toàn bộ run đỏ).
export default function setup(): void {
  ensureFreshDistBuild()
}
