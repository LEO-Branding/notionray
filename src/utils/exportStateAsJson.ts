import type { AppState } from '../persistence/storage'
import { downloadBlob } from './downloadBlob'

/** Xuất state hiện tại (từ STORE, không đọc localStorage — lấy được bản mới nhất
 *  kể cả khi save đang fail vì quota). Shape file = đúng AppState persisted. */
export function exportStateAsJson(state: AppState): void {
  const payload: AppState = {
    version: state.version,
    pages: state.pages,
    activePageId: state.activePageId,
    // `categories` là optional trong AppState (bản export cũ không có) nên
    // `undefined` ở đây tự biến mất khi JSON.stringify — không cần nhánh riêng,
    // và file xuất ra của workspace chưa phân loại vẫn y như trước.
    categories: state.categories,
  }
  const date = new Date().toISOString().slice(0, 10)
  downloadBlob(`notion-test-export-${date}.json`, JSON.stringify(payload, null, 2))
}
