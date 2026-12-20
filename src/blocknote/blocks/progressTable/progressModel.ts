/**
 * Model của block `progressTable`: milestone lồng task.
 *
 * Ngày luôn là chuỗi `'YYYY-MM-DD'`. CỐ Ý không dùng `Date`: so sánh chuỗi ISO
 * cho đúng kết quả mà không kéo múi giờ vào — một task hạn 20/08 không được đổi
 * trạng thái quá hạn tuỳ theo máy người xem đang ở múi giờ nào.
 */
import { t } from '../../../i18n/dich'
import { ngayTheoLocale } from './ngayTheoLocale'

export type TaskStatus = 'todo' | 'doing' | 'review' | 'blocked' | 'done'
export type TaskPriority = 'low' | 'normal' | 'high' | 'urgent'

// Id và thứ tự là dữ liệu lưu trong Y.Doc; nhãn tra bằng hàm lúc render vì file này được import
// tĩnh trước khi catalog nạp xong.
export const STATUSES: readonly TaskStatus[] = ['todo', 'doing', 'review', 'blocked', 'done']
export const PRIORITIES: readonly TaskPriority[] = ['low', 'normal', 'high', 'urgent']

export function nhanTrangThai(status: TaskStatus): string {
  return t(`editor.tienDo.trangThai.${status}`)
}

export function nhanUuTien(priority: TaskPriority): string {
  return t(`editor.tienDo.uuTien.${priority}`)
}

export interface ProgressTask {
  id: string
  name: string
  owner: string
  status: TaskStatus
  priority: TaskPriority
  /** `'YYYY-MM-DD'`, rỗng nghĩa là không đặt hạn. */
  due: string
  /** 0..100. */
  percent: number
}

export interface ProgressMilestone {
  id: string
  name: string
  tasks: ProgressTask[]
  collapsed: boolean
}

export interface ProgressModel {
  milestones: ProgressMilestone[]
}

export const EMPTY_PROGRESS: ProgressModel = { milestones: [] }

const NGAY_ISO = /^\d{4}-\d{2}-\d{2}$/

function asString(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function asPercent(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0
  return Math.round(Math.min(100, Math.max(0, value)))
}

function asTask(value: unknown): ProgressTask | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  if (typeof record.id !== 'string') return null

  const status = STATUSES.includes(record.status as TaskStatus)
    ? (record.status as TaskStatus)
    : 'todo'
  const due = typeof record.due === 'string' && NGAY_ISO.test(record.due) ? record.due : ''

  return {
    id: record.id,
    name: asString(record.name),
    owner: asString(record.owner),
    status,
    priority: PRIORITIES.includes(record.priority as TaskPriority)
      ? (record.priority as TaskPriority)
      : 'normal',
    due,
    // "Xong" mà percent < 100 là trạng thái tự mâu thuẫn — chuẩn hoá ngay tại
    // ranh giới dữ liệu để không nơi nào phía sau phải tự đoán nên tin cái nào.
    percent: status === 'done' ? 100 : asPercent(record.percent),
  }
}

export function parseProgress(data: unknown): ProgressModel {
  if (typeof data !== 'string' || data === '') return EMPTY_PROGRESS

  let raw: unknown
  try {
    raw = JSON.parse(data)
  } catch {
    return EMPTY_PROGRESS
  }
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return EMPTY_PROGRESS

  const record = raw as Record<string, unknown>
  if (!Array.isArray(record.milestones)) return EMPTY_PROGRESS

  const milestones: ProgressMilestone[] = []
  for (const item of record.milestones) {
    if (item === null || typeof item !== 'object' || Array.isArray(item)) continue
    const m = item as Record<string, unknown>
    if (typeof m.id !== 'string') continue
    milestones.push({
      id: m.id,
      name: asString(m.name),
      tasks: Array.isArray(m.tasks)
        ? m.tasks.map(asTask).filter((task): task is ProgressTask => task !== null)
        : [],
      collapsed: m.collapsed === true,
    })
  }

  return { milestones }
}

export function serializeProgress(model: ProgressModel): string {
  return JSON.stringify(model)
}

/** `'2026-08-13'` → `'13/08/2026'` (vi) hoặc `'08/13/2026'` (en). */
export function formatNgay(iso: string): string {
  return ngayTheoLocale(iso, 'dayDu')
}
