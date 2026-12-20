import { describe, expect, it } from 'vitest'
import { EMPTY_PROGRESS, formatNgay, parseProgress, serializeProgress } from './progressModel'

describe('parseProgress', () => {
  it('chuỗi rỗng trả về mặc định', () => {
    expect(parseProgress('')).toEqual(EMPTY_PROGRESS)
  })

  it('JSON hỏng trả về mặc định, không ném', () => {
    expect(() => parseProgress('[[[')).not.toThrow()
    expect(parseProgress('[[[')).toEqual(EMPTY_PROGRESS)
  })

  it('đọc đủ trường của một task', () => {
    const data = JSON.stringify({
      milestones: [
        {
          id: 'm1',
          name: 'GĐ1',
          collapsed: false,
          tasks: [
            {
              id: 't1',
              name: 'Auth',
              owner: 'Leo',
              status: 'doing',
              priority: 'high',
              due: '2026-08-20',
              percent: 60,
            },
          ],
        },
      ],
    })
    expect(parseProgress(data).milestones[0].tasks[0]).toEqual({
      id: 't1',
      name: 'Auth',
      owner: 'Leo',
      status: 'doing',
      priority: 'high',
      due: '2026-08-20',
      percent: 60,
    })
  })

  it('status lạ quy về "todo", priority lạ quy về "normal"', () => {
    const data = JSON.stringify({
      milestones: [
        { id: 'm1', name: '', tasks: [{ id: 't1', status: 'bay-mau', priority: 'khẩn' }] },
      ],
    })
    const task = parseProgress(data).milestones[0].tasks[0]
    expect(task.status).toBe('todo')
    expect(task.priority).toBe('normal')
  })

  it('percent bị kẹp trong 0..100 và làm tròn', () => {
    const lam = (percent: unknown) =>
      parseProgress(
        JSON.stringify({ milestones: [{ id: 'm1', name: '', tasks: [{ id: 't1', percent }] }] }),
      ).milestones[0].tasks[0].percent

    expect(lam(150)).toBe(100)
    expect(lam(-20)).toBe(0)
    expect(lam(33.7)).toBe(34)
    expect(lam('nhiều')).toBe(0)
  })

  it('due sai định dạng bị bỏ về chuỗi rỗng', () => {
    const lam = (due: unknown) =>
      parseProgress(
        JSON.stringify({ milestones: [{ id: 'm1', name: '', tasks: [{ id: 't1', due }] }] }),
      ).milestones[0].tasks[0].due

    expect(lam('20/08/2026')).toBe('')
    expect(lam('2026-8-20')).toBe('')
    expect(lam('2026-08-20')).toBe('2026-08-20')
  })

  it('task status "done" luôn có percent 100 dù dữ liệu ghi khác', () => {
    const data = JSON.stringify({
      milestones: [{ id: 'm1', name: '', tasks: [{ id: 't1', status: 'done', percent: 30 }] }],
    })
    expect(parseProgress(data).milestones[0].tasks[0].percent).toBe(100)
  })
})

describe('serializeProgress', () => {
  it('serialize rồi parse trả lại đúng model', () => {
    const model = {
      milestones: [
        {
          id: 'm1',
          name: 'GĐ1',
          collapsed: false,
          tasks: [
            {
              id: 't1',
              name: 'A',
              owner: '',
              status: 'doing' as const,
              priority: 'normal' as const,
              due: '',
              percent: 40,
            },
          ],
        },
      ],
    }
    expect(parseProgress(serializeProgress(model))).toEqual(model)
  })
})

describe('formatNgay', () => {
  it('đổi YYYY-MM-DD sang dd/MM/yyyy', () => {
    expect(formatNgay('2026-08-13')).toBe('13/08/2026')
  })

  it('chuỗi rỗng trả về chuỗi rỗng', () => {
    expect(formatNgay('')).toBe('')
  })
})
