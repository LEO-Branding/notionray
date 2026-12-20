import type { ReactCustomBlockRenderProps } from '@blocknote/react'
import type { ProgressTableConfig } from '../../schema'
import { t } from '../../../i18n/dich'
import { rowLabel } from '../rowLabel'
import { useCopyFeedback } from '../useCopyFeedback'
import { homNayISO } from '../../../utils/today'
import {
  PRIORITIES,
  STATUSES,
  formatNgay,
  nhanTrangThai,
  nhanUuTien,
  parseProgress,
  serializeProgress,
  type ProgressModel,
  type ProgressTask,
  type TaskPriority,
  type TaskStatus,
} from './progressModel'
import { computeProgress } from './progressCalc'
import { buildStatusUpdate } from './progressStatusText'

function idMoi(tienTo: string, daCo: readonly string[]): string {
  let n = daCo.length + 1
  const tap = new Set(daCo)
  while (tap.has(`${tienTo}${n}`)) n += 1
  return `${tienTo}${n}`
}

function phanTramTuO(value: string): number {
  const n = Number(value)
  if (!Number.isFinite(n)) return 0
  return Math.round(Math.min(100, Math.max(0, n)))
}

const VIEC_MOI = (id: string): ProgressTask => ({
  id,
  name: '',
  owner: '',
  status: 'todo',
  priority: 'normal',
  due: '',
  percent: 0,
})

export function ProgressTable(props: ReactCustomBlockRenderProps<ProgressTableConfig>) {
  const { block, editor } = props
  const model = parseProgress(block.props.data)
  const editable = editor.isEditable
  const today = homNayISO()
  const totals = computeProgress(model, today)
  const [trangThaiChep, copy] = useCopyFeedback()

  const ghi = (milestones: ProgressModel['milestones']) => {
    editor.updateBlock(block, { props: { data: serializeProgress({ milestones }) } })
  }

  const suaViec = (milestoneId: string, taskId: string, patch: Partial<ProgressTask>) => {
    ghi(
      model.milestones.map((milestone) =>
        milestone.id !== milestoneId
          ? milestone
          : {
              ...milestone,
              tasks: milestone.tasks.map((task) =>
                task.id === taskId ? { ...task, ...patch } : task,
              ),
            },
      ),
    )
  }

  const doiTrangThai = (milestoneId: string, taskId: string, status: TaskStatus) => {
    // BẤT ĐỐI XỨNG CÓ CHỦ ĐÍCH: đặt "Xong" thì đẩy % lên 100 (không ai muốn gõ
    // thêm một lần nữa), nhưng kéo % lên 100 KHÔNG tự đổi trạng thái — code xong
    // mà vẫn đang chờ duyệt là chuyện có thật.
    suaViec(milestoneId, taskId, status === 'done' ? { status, percent: 100 } : { status })
  }

  const chep = () => copy(buildStatusUpdate(model, totals, today))

  const quaHan = new Set(totals.overdue.map((task) => task.id))

  return (
    <div className="progress-table" data-testid="progress-table">
      <header className="progress-head">
        <span className="progress-overall" data-testid="progress-overall">
          {t('editor.tienDo.tongTienDo', {
            giaTri: totals.overall === null ? '—' : `${totals.overall}%`,
          })}
        </span>
        <button
          type="button"
          className="progress-copy"
          data-testid="progress-copy"
          onClick={chep}
        >
          {trangThaiChep === 'copied'
            ? t('editor.tienDo.daChep')
            : trangThaiChep === 'error'
              ? t('editor.tienDo.chepLoi')
              : t('editor.tienDo.saoChep')}
        </button>
      </header>

      {model.milestones.length === 0 ? (
        <p className="progress-empty" data-testid="progress-empty">
          {t('editor.tienDo.chuaCoGiaiDoan')}
          {editable ? t('editor.tienDo.huongDan') : ''}
        </p>
      ) : null}

      {model.milestones.map((milestone, viTriGiaiDoan) => {
        const so = totals.milestones.find((item) => item.id === milestone.id)
        return (
          <section key={milestone.id} className="progress-milestone">
            <header className="progress-milestone-head">
              {editable ? (
                <input
                  className="progress-milestone-name"
                  aria-label={t('editor.tienDo.tenGiaiDoan')}
                  defaultValue={milestone.name}
                  placeholder={t('editor.tienDo.tenGiaiDoan')}
                  onBlur={(event) => {
                    const name = event.currentTarget.value
                    if (name === milestone.name) return
                    ghi(
                      model.milestones.map((item) =>
                        item.id === milestone.id ? { ...item, name } : item,
                      ),
                    )
                  }}
                />
              ) : (
                <span className="progress-milestone-name-text">{milestone.name}</span>
              )}
              <span
                className="progress-milestone-percent"
                data-testid={`progress-milestone-${milestone.id}`}
              >
                {so === undefined || so.percent === null
                  ? t('editor.tienDo.chuaCoViec')
                  : t('editor.tienDo.tienDoGiaiDoan', {
                      phanTram: so.percent,
                      xong: so.doneCount,
                      tong: so.taskCount,
                    })}
              </span>
              {editable ? (
                <button
                  type="button"
                  data-testid={`progress-remove-milestone-${milestone.id}`}
                  aria-label={t('editor.tienDo.xoaGiaiDoan', {
                    ten: rowLabel(milestone.name, viTriGiaiDoan + 1),
                  })}
                  onClick={() =>
                    ghi(model.milestones.filter((item) => item.id !== milestone.id))
                  }
                >
                  ×
                </button>
              ) : null}
            </header>

            <ul className="progress-tasks">
              {milestone.tasks.map((task, viTriViec) => (
                <li
                  key={task.id}
                  className="progress-task"
                  data-testid={`progress-task-${task.id}`}
                  data-overdue={quaHan.has(task.id) ? 'true' : 'false'}
                >
                  {editable ? (
                    <>
                      <input
                        aria-label={t('editor.tienDo.tenViec')}
                        defaultValue={task.name}
                        placeholder={t('editor.tienDo.tenViec')}
                        onBlur={(event) => {
                          const name = event.currentTarget.value
                          if (name !== task.name) suaViec(milestone.id, task.id, { name })
                        }}
                      />
                      <input
                        data-testid={`progress-owner-${task.id}`}
                        aria-label={t('editor.tienDo.nguoiPhuTrach')}
                        defaultValue={task.owner}
                        placeholder={t('editor.tienDo.aiLam')}
                        onBlur={(event) => {
                          const owner = event.currentTarget.value
                          if (owner !== task.owner) suaViec(milestone.id, task.id, { owner })
                        }}
                      />
                      <select
                        data-testid={`progress-status-${task.id}`}
                        aria-label={t('editor.tienDo.trangThaiNhan')}
                        value={task.status}
                        onChange={(event) =>
                          doiTrangThai(milestone.id, task.id, event.currentTarget.value as TaskStatus)
                        }
                      >
                        {STATUSES.map((status) => (
                          <option key={status} value={status}>
                            {nhanTrangThai(status)}
                          </option>
                        ))}
                      </select>
                      <select
                        aria-label={t('editor.tienDo.mucUuTien')}
                        value={task.priority}
                        onChange={(event) =>
                          suaViec(milestone.id, task.id, {
                            priority: event.currentTarget.value as TaskPriority,
                          })
                        }
                      >
                        {PRIORITIES.map((priority) => (
                          <option key={priority} value={priority}>
                            {nhanUuTien(priority)}
                          </option>
                        ))}
                      </select>
                      <input
                        type="date"
                        aria-label={t('editor.tienDo.hanHoanThanh')}
                        defaultValue={task.due}
                        onBlur={(event) => {
                          const due = event.currentTarget.value
                          if (due !== task.due) suaViec(milestone.id, task.id, { due })
                        }}
                      />
                      <input
                        // Ô uncontrolled: `doiTrangThai` đẩy percent lên 100 khi
                        // đặt "Xong", nhưng không có `key` thì DOM vẫn hiện số
                        // cũ — hàng việc đọc "Xong … 40" trong khi giai đoạn báo
                        // "100% (1/1 xong)". Tệ hơn: bấm vào ô đó rồi rời đi là
                        // `onBlur` ghi ngược 40 kèm status 'done'; màn hình tự
                        // lành vì `asTask` ép lại 100 lúc đọc, nhưng file
                        // export/backup mang đúng con số sai đó.
                        key={`${task.id}-${task.percent}`}
                        type="number"
                        min={0}
                        max={100}
                        data-testid={`progress-percent-${task.id}`}
                        aria-label={t('editor.tienDo.phanTramHoanThanh')}
                        defaultValue={task.percent}
                        onBlur={(event) => {
                          const percent = phanTramTuO(event.currentTarget.value)
                          if (percent !== task.percent) suaViec(milestone.id, task.id, { percent })
                        }}
                      />
                      <button
                        type="button"
                        data-testid={`progress-remove-task-${task.id}`}
                        aria-label={t('editor.tienDo.xoaViec', {
                          ten: rowLabel(task.name, viTriViec + 1),
                        })}
                        onClick={() =>
                          ghi(
                            model.milestones.map((m) =>
                              m.id !== milestone.id
                                ? m
                                : { ...m, tasks: m.tasks.filter((t) => t.id !== task.id) },
                            ),
                          )
                        }
                      >
                        ×
                      </button>
                    </>
                  ) : (
                    <>
                      <span className="progress-task-name">{task.name}</span>
                      {task.owner === '' ? null : (
                        <span className="progress-task-owner">{task.owner}</span>
                      )}
                      <span className="progress-task-status">{nhanTrangThai(task.status)}</span>
                      <span className="progress-task-priority">
                        {nhanUuTien(task.priority)}
                      </span>
                      {task.due === '' ? null : (
                        <span className="progress-task-due">{formatNgay(task.due)}</span>
                      )}
                      <span className="progress-task-percent">{task.percent}%</span>
                    </>
                  )}
                </li>
              ))}
              {editable ? (
                <li>
                  <button
                    type="button"
                    data-testid={`progress-add-task-${milestone.id}`}
                    onClick={() =>
                      ghi(
                        model.milestones.map((m) =>
                          m.id !== milestone.id
                            ? m
                            : {
                                ...m,
                                tasks: [
                                  ...m.tasks,
                                  VIEC_MOI(
                                    idMoi(
                                      't',
                                      model.milestones.flatMap((item) =>
                                        item.tasks.map((task) => task.id),
                                      ),
                                    ),
                                  ),
                                ],
                              },
                        ),
                      )
                    }
                  >
                    {t('editor.tienDo.themViec')}
                  </button>
                </li>
              ) : null}
            </ul>
          </section>
        )
      })}

      {editable ? (
        <button
          type="button"
          className="progress-add-milestone"
          data-testid="progress-add-milestone"
          onClick={() =>
            ghi([
              ...model.milestones,
              {
                id: idMoi('m', model.milestones.map((m) => m.id)),
                name: t('editor.tienDo.giaiDoanMoi'),
                tasks: [],
                collapsed: false,
              },
            ])
          }
        >
          {t('editor.tienDo.themGiaiDoan')}
        </button>
      ) : null}
    </div>
  )
}
