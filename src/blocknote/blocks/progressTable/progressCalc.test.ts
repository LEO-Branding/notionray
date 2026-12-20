import { describe, expect, it } from 'vitest'
import { computeProgress } from './progressCalc'
import { EMPTY_PROGRESS, type ProgressModel, type ProgressTask } from './progressModel'

const HOM_NAY = '2026-08-13'

function task(patch: Partial<ProgressTask>): ProgressTask {
  return {
    id: 't',
    name: '',
    owner: '',
    status: 'todo',
    priority: 'normal',
    due: '',
    percent: 0,
    ...patch,
  }
}

function moHinh(...milestones: ProgressModel['milestones']): ProgressModel {
  return { milestones }
}

describe('computeProgress', () => {
  it('% milestone là trung bình % của các task con', () => {
    const model = moHinh({
      id: 'm1',
      name: '',
      collapsed: false,
      tasks: [task({ id: 't1', percent: 100 }), task({ id: 't2', percent: 50 })],
    })
    expect(computeProgress(model, HOM_NAY).milestones[0].percent).toBe(75)
  })

  it('% tổng là trung bình % của các milestone', () => {
    const model = moHinh(
      { id: 'm1', name: '', collapsed: false, tasks: [task({ id: 't1', percent: 100 })] },
      { id: 'm2', name: '', collapsed: false, tasks: [task({ id: 't2', percent: 40 })] },
    )
    expect(computeProgress(model, HOM_NAY).overall).toBe(70)
  })

  // BẪY IM LẶNG: nếu milestone rỗng tính là 0% thì thêm một giai đoạn trống sẽ
  // kéo tụt tiến độ toàn dự án mà không ai để ý.
  it('milestone KHÔNG có task nào bị loại khỏi phép trung bình tổng', () => {
    const model = moHinh(
      { id: 'm1', name: '', collapsed: false, tasks: [task({ id: 't1', percent: 80 })] },
      { id: 'm2', name: 'Trống', collapsed: false, tasks: [] },
    )
    const totals = computeProgress(model, HOM_NAY)
    expect(totals.milestones[1].percent).toBeNull()
    expect(totals.overall).toBe(80)
  })

  it('không milestone nào có task thì % tổng là null, KHÔNG phải 0', () => {
    const model = moHinh({ id: 'm1', name: '', collapsed: false, tasks: [] })
    expect(computeProgress(model, HOM_NAY).overall).toBeNull()
  })

  it('model rỗng cho % tổng null và không milestone nào', () => {
    const totals = computeProgress(EMPTY_PROGRESS, HOM_NAY)
    expect(totals.overall).toBeNull()
    expect(totals.milestones).toEqual([])
  })

  it('đếm số task đã xong trên tổng số task của milestone', () => {
    const model = moHinh({
      id: 'm1',
      name: '',
      collapsed: false,
      tasks: [
        task({ id: 't1', status: 'done', percent: 100 }),
        task({ id: 't2', status: 'doing', percent: 50 }),
        task({ id: 't3' }),
      ],
    })
    expect(computeProgress(model, HOM_NAY).milestones[0]).toMatchObject({
      doneCount: 1,
      taskCount: 3,
    })
  })

  it('% được làm tròn về số nguyên', () => {
    const model = moHinh({
      id: 'm1',
      name: '',
      collapsed: false,
      tasks: [task({ id: 't1', percent: 33 }), task({ id: 't2', percent: 34 })],
    })
    const percent = computeProgress(model, HOM_NAY).milestones[0].percent
    expect(percent).not.toBeNull()
    expect(Number.isInteger(percent as number)).toBe(true)
  })

  it('task quá hạn: có due trước hôm nay và chưa xong', () => {
    const model = moHinh({
      id: 'm1',
      name: '',
      collapsed: false,
      tasks: [task({ id: 't1', name: 'Auth', due: '2026-08-10', status: 'doing', percent: 60 })],
    })
    expect(computeProgress(model, HOM_NAY).overdue).toEqual([
      { id: 't1', name: 'Auth', due: '2026-08-10' },
    ])
  })

  it('task đã xong dù quá hạn cũng KHÔNG bị tính quá hạn', () => {
    const model = moHinh({
      id: 'm1',
      name: '',
      collapsed: false,
      tasks: [task({ id: 't1', due: '2026-08-10', status: 'done', percent: 100 })],
    })
    expect(computeProgress(model, HOM_NAY).overdue).toEqual([])
  })

  it('task đến hạn ĐÚNG hôm nay chưa tính là quá hạn', () => {
    const model = moHinh({
      id: 'm1',
      name: '',
      collapsed: false,
      tasks: [task({ id: 't1', due: HOM_NAY, status: 'doing' })],
    })
    expect(computeProgress(model, HOM_NAY).overdue).toEqual([])
  })

  it('task không đặt hạn không bao giờ quá hạn', () => {
    const model = moHinh({
      id: 'm1',
      name: '',
      collapsed: false,
      tasks: [task({ id: 't1', due: '', status: 'blocked' })],
    })
    expect(computeProgress(model, HOM_NAY).overdue).toEqual([])
  })
})
