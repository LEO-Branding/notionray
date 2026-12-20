import type { ProgressModel } from './progressModel'

export interface MilestoneProgress {
  id: string
  /** `null` khi milestone không có task nào — KHÁC HẲN 0%. */
  percent: number | null
  doneCount: number
  taskCount: number
}

export interface OverdueTask {
  id: string
  name: string
  due: string
}

export interface ProgressTotals {
  milestones: MilestoneProgress[]
  /** `null` khi chưa có milestone nào có task. */
  overall: number | null
  overdue: OverdueTask[]
}

/**
 * Tiến độ hai cấp: % milestone là trung bình % task, % tổng là trung bình %
 * milestone.
 *
 * Milestone rỗng có `percent === null` và KHÔNG tham gia phép trung bình tổng.
 * Nếu tính nó là 0% thì thêm một giai đoạn trống sẽ kéo tụt tiến độ toàn dự án —
 * một cái bẫy im lặng, vì không có gì trên màn hình giải thích con số vừa tụt.
 *
 * `today` là THAM SỐ, không gọi `new Date()` bên trong: nếu không, test quá hạn
 * sẽ tự đổi kết quả vào một ngày nào đó trong tương lai mà không ai đụng code.
 * So sánh ngày bằng phép so sánh chuỗi — hợp lệ vì cả hai đều là `'YYYY-MM-DD'`.
 */
export function computeProgress(model: ProgressModel, today: string): ProgressTotals {
  const milestones: MilestoneProgress[] = []
  const overdue: OverdueTask[] = []

  for (const milestone of model.milestones) {
    let tong = 0
    let doneCount = 0

    for (const task of milestone.tasks) {
      tong += task.percent
      if (task.status === 'done') doneCount += 1
      if (task.due !== '' && task.due < today && task.status !== 'done') {
        overdue.push({ id: task.id, name: task.name, due: task.due })
      }
    }

    milestones.push({
      id: milestone.id,
      percent: milestone.tasks.length === 0 ? null : Math.round(tong / milestone.tasks.length),
      doneCount,
      taskCount: milestone.tasks.length,
    })
  }

  const coTask = milestones.filter((item): item is MilestoneProgress & { percent: number } =>
    item.percent !== null,
  )
  const overall =
    coTask.length === 0
      ? null
      : Math.round(coTask.reduce((sum, item) => sum + item.percent, 0) / coTask.length)

  return { milestones, overall, overdue }
}
