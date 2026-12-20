// src/ai/taskTrang.ts
//
// Kiểu + logic thuần cho chip "Agent đang viết…". Không import
// `sync/` — `ChipTaskAi.tsx` và `taskApi.ts` cùng dùng, chỉ một chỗ định nghĩa.
import { t } from '../i18n/dich'
import { LOI_TASK_LUU } from '../i18n/nhanCoDinh'

export interface TaskTrang {
  id: string
  loai: 'viet_bai' | 'phu_de' | 'long_tieng' | null
  trangThai: 'cho' | 'dang_chay' | 'xong' | 'loi'
  loi: string | null
  createdAt: string
}

export type TomTatTask =
  | { loai: 'dang_chay' }
  | { loai: 'loi'; id: string; thongBao: string }
  | null

const TRANG_THAI = new Set(['cho', 'dang_chay', 'xong', 'loi'])
const LOAI_TASK = new Set(['viet_bai', 'phu_de', 'long_tieng'])

/** Chữ người dùng đọc cho một `task.loi` đã lưu; `null` là "không rõ", chữ lạ (worker tự viết) đi thẳng.
 *  Hàng cũ do job quét lật trước khi đổi worker còn lưu câu `quetTreoCu` (server vẫn khớp nó
 *  cho `/xong`) nên chữ lưu không đổi được; chỉ chữ hiển thị đổi. */
export function chuHienThiLoiTask(loi: string | null): string {
  if (loi === null) return t('khung.ai.khongRo')
  if (loi === LOI_TASK_LUU.quetTreo || loi === LOI_TASK_LUU.quetTreoCu) return t('khung.ai.task.workerKhongPhanHoi')
  if (loi === LOI_TASK_LUU.chuaNhan) return t('khung.ai.task.chuaCoWorker')
  return loi
}

/** Ranh giới mạng: bỏ phần tử lệch hình dạng thay vì tin ép kiểu (bài học
 *  `theoDoiTaskAi` — response lệch từng làm vòng poll quay vĩnh viễn). */
export function docTaskTrang(v: unknown): TaskTrang | null {
  if (typeof v !== 'object' || v === null) return null
  const { id, loai, trangThai, loi, createdAt } = v as Record<string, unknown>
  if (typeof id !== 'string' || id === '') return null
  if (typeof trangThai !== 'string' || !TRANG_THAI.has(trangThai)) return null
  if (typeof createdAt !== 'string') return null
  return {
    id, loai: typeof loai === 'string' && LOAI_TASK.has(loai) ? (loai as TaskTrang['loai']) : null,
    trangThai: trangThai as TaskTrang['trangThai'],
    loi: typeof loi === 'string' && loi !== '' ? chuHienThiLoiTask(loi) : null, createdAt,
  }
}

/** `tasks` mới nhất TRƯỚC (server ORDER BY created_at DESC). Task sống thắng
 *  mọi thứ; lỗi chỉ hiện khi là task MỚI NHẤT (lỗi cũ hơn một lượt xong không
 *  còn đáng báo) và chưa bị ẩn. */
export function tomTatTask(tasks: readonly TaskTrang[], anIds: ReadonlySet<string>): TomTatTask {
  if (tasks.some((t) => t.trangThai === 'cho' || t.trangThai === 'dang_chay')) return { loai: 'dang_chay' }
  const moiNhat = tasks[0]
  if (moiNhat !== undefined && moiNhat.trangThai === 'loi' && !anIds.has(moiNhat.id))
    return { loai: 'loi', id: moiNhat.id, thongBao: chuHienThiLoiTask(moiNhat.loi) }
  return null
}
