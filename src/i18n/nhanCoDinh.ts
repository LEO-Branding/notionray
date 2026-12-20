import type { NgonNgu } from './kieu'

export const TEN_NGON_NGU: Record<NgonNgu, string> = { en: 'English', vi: 'Tiếng Việt' }

/** Heading khung do dispatcher bên ngoài tạo; `apDungDanY` so khớp nên không dịch. */
export const DAN_Y_KHUNG = 'dàn ý'

/** Chữ lỗi task server lưu trong DB và so khớp bằng `.includes()`; không dịch. */
export const LOI_TASK_LUU = {
  quetTreo: 'Worker không phản hồi',
  quetTreoCu: 'Flywheel không phản hồi',
  chuaNhan: 'Chưa có worker nhận việc',
} as const

/** Nhãn song ngữ cố định: người đang kẹt ở sai ngôn ngữ vẫn tìm được nút đổi. */
export const NHAN_CHON_NGON_NGU = 'Language / Ngôn ngữ'

/**
 * Chữ của màn cứu `ErrorBoundary`: bảng cố định theo ngôn ngữ, KHÔNG qua `t()`, vì màn này
 * hiện đúng lúc catalog không nạp được.
 */
export interface ChuManCuu {
  tieuDe: string
  matDuLieu: string
  offline: string
  taiLai: string
  cuuDuLieu: string
  dangGom: string
  daTai: (n: number) => string
  rong: string
  loi: string
}

export const CHU_MAN_CUU: Record<NgonNgu, ChuManCuu> = {
  vi: {
    tieuDe: 'Đã xảy ra lỗi không mong muốn',
    matDuLieu:
      'Dữ liệu của bạn không nằm ở màn hình này — nó ở trong IndexedDB của trình duyệt và đã được đồng bộ lên server. Hãy tải lại trang để thử lại.',
    offline:
      'Nếu máy đang offline hoặc bản sửa mới nhất chưa kịp lên server, hãy tải một bản sao về máy trước đã.',
    taiLai: 'Tải lại trang',
    cuuDuLieu: 'Cứu dữ liệu về máy',
    dangGom: 'Đang gom dữ liệu từ trình duyệt…',
    daTai: (n) => `Đã tải xuống ${n} bản ghi. Giữ file đó lại trước khi làm gì khác.`,
    rong: 'Không thấy dữ liệu nào lưu trong trình duyệt này — nội dung của bạn nằm trên server, tải lại trang là thấy.',
    loi: 'Không đọc được dữ liệu cục bộ. Đừng xoá dữ liệu trình duyệt; hãy thử tải lại trang trước.',
  },
  en: {
    tieuDe: 'Something went wrong',
    matDuLieu:
      'Your data is not on this screen — it lives in your browser\'s IndexedDB and has been synced to the server. Reload the page to try again.',
    offline:
      'If you are offline, or the latest edits have not reached the server yet, download a copy to your device first.',
    taiLai: 'Reload page',
    cuuDuLieu: 'Rescue data to this device',
    dangGom: 'Collecting data from the browser…',
    daTai: (n) => `Downloaded ${n} ${n === 1 ? 'record' : 'records'}. Keep that file before doing anything else.`,
    rong: 'No data is stored in this browser — your content is on the server, reload the page to see it.',
    loi: 'Could not read local data. Do not clear browser data; try reloading the page first.',
  },
}
