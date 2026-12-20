import { t } from '../../../i18n/dich'
import { nhanTrangThai, type ProgressModel } from './progressModel'
import type { ProgressTotals } from './progressCalc'
import { ngayTheoLocale } from './ngayTheoLocale'

/**
 * Sinh đoạn văn cập nhật tiến độ để dán vào email/chat gửi khách.
 *
 * Milestone đã 100% gói lại MỘT dòng: khách chỉ cần biết phần đó xong, liệt kê
 * lại từng việc chỉ làm loãng phần đang chạy — thứ họ thật sự đọc.
 */
export function buildStatusUpdate(
  model: ProgressModel,
  totals: ProgressTotals,
  today: string,
): string {
  const tong = totals.overall === null ? '—' : `${totals.overall}%`
  const dong: string[] = [t('editor.tienDo.capNhat.dau', { ngay: ngayTheoLocale(today, 'dayDu'), tong })]

  for (const milestone of model.milestones) {
    const so = totals.milestones.find((item) => item.id === milestone.id)
    if (so === undefined || so.percent === null) {
      dong.push(t('editor.tienDo.capNhat.chuaCoViec', { ten: milestone.name }))
      continue
    }

    dong.push(
      t('editor.tienDo.capNhat.giaiDoan', {
        ten: milestone.name,
        phanTram: so.percent,
        xong: so.doneCount,
        tong: so.taskCount,
      }),
    )
    if (so.percent === 100) continue

    for (const task of milestone.tasks) {
      const phan = [task.name]
      if (task.owner !== '') phan.push(task.owner)
      phan.push(nhanTrangThai(task.status), `${task.percent}%`)
      if (task.due !== '') phan.push(t('editor.tienDo.capNhat.han', { ngay: ngayTheoLocale(task.due, 'ngan') }))
      dong.push(`  – ${phan.join(' · ')}`)
    }
  }

  if (totals.overdue.length > 0) {
    const ds = totals.overdue
      .map((task) => t('editor.tienDo.capNhat.quaHanMuc', { ten: task.name, ngay: ngayTheoLocale(task.due, 'ngan') }))
      .join(', ')
    dong.push(t('editor.tienDo.capNhat.quaHan', { ds }))
  }

  return dong.join('\n')
}
