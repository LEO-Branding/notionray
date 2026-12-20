import { afterEach, describe, expect, it } from 'vitest'
import { dungNgonNgu } from '../../../test/ngonNgu'
import { buildStatusUpdate } from './progressStatusText'
import { computeProgress } from './progressCalc'
import { EMPTY_PROGRESS, type ProgressModel } from './progressModel'

const HOM_NAY = '2026-08-13'

const DU_AN: ProgressModel = {
  milestones: [
    {
      id: 'm1',
      name: 'GĐ1 Khởi tạo',
      collapsed: false,
      tasks: [
        {
          id: 't1',
          name: 'Thiết kế DB',
          owner: 'Leo',
          status: 'done',
          priority: 'normal',
          due: '',
          percent: 100,
        },
      ],
    },
    {
      id: 'm2',
      name: 'GĐ2 Tính năng',
      collapsed: false,
      tasks: [
        {
          id: 't2',
          name: 'Module báo cáo',
          owner: 'Leo',
          status: 'doing',
          priority: 'high',
          due: '2026-08-20',
          percent: 60,
        },
        {
          id: 't3',
          name: 'Auth',
          owner: 'Mai',
          status: 'blocked',
          priority: 'urgent',
          due: '2026-08-10',
          percent: 0,
        },
      ],
    },
  ],
}

function sinh(model: ProgressModel): string {
  return buildStatusUpdate(model, computeProgress(model, HOM_NAY), HOM_NAY)
}

afterEach(() => dungNgonNgu('vi'))

describe('buildStatusUpdate', () => {
  describe.each([
    ['vi', '30/02'],
    ['en', '02/30'],
  ] as const)('ngày không tồn tại (%s)', (lang, mong) => {
    it('không bị Date đẩy sang tháng sau', async () => {
      await dungNgonNgu(lang)
      const model: ProgressModel = {
        milestones: [
          {
            id: 'm1',
            name: 'GĐ',
            collapsed: false,
            tasks: [
              {
                id: 't1',
                name: 'Việc',
                owner: '',
                status: 'doing',
                priority: 'normal',
                due: '2026-02-30',
                percent: 10,
              },
            ],
          },
        ],
      }
      const text = buildStatusUpdate(model, computeProgress(model, '2026-02-30'), '2026-02-30')
      expect(text).toContain(mong)
      expect(text).not.toContain('02/03')
    })
  })

  it('dòng đầu có ngày dd/MM/yyyy và % tổng', () => {
    expect(sinh(DU_AN).split('\n')[0]).toBe('Cập nhật tiến độ — 13/08/2026 · Tổng 65%')
  })

  it('milestone đã xong gói lại một dòng, không liệt kê task', () => {
    const text = sinh(DU_AN)
    expect(text).toContain('• GĐ1 Khởi tạo — 100% (1/1 xong)')
    expect(text).not.toContain('Thiết kế DB')
  })

  it('milestone chưa xong liệt kê từng task kèm người phụ trách, trạng thái, % và hạn', () => {
    const text = sinh(DU_AN)
    expect(text).toContain('• GĐ2 Tính năng — 30% (0/2 xong)')
    expect(text).toContain('  – Module báo cáo · Leo · Đang làm · 60% · hạn 20/08')
  })

  it('task không đặt hạn thì không có phần "hạn"', () => {
    const model: ProgressModel = {
      milestones: [
        {
          id: 'm1',
          name: 'GĐ',
          collapsed: false,
          tasks: [
            {
              id: 't1',
              name: 'Việc',
              owner: 'Leo',
              status: 'doing',
              priority: 'normal',
              due: '',
              percent: 20,
            },
          ],
        },
      ],
    }
    expect(sinh(model)).toContain('  – Việc · Leo · Đang làm · 20%')
    expect(sinh(model)).not.toContain('hạn')
  })

  it('task không có người phụ trách thì bỏ hẳn trường đó', () => {
    const model: ProgressModel = {
      milestones: [
        {
          id: 'm1',
          name: 'GĐ',
          collapsed: false,
          tasks: [
            {
              id: 't1',
              name: 'Việc',
              owner: '',
              status: 'todo',
              priority: 'normal',
              due: '',
              percent: 0,
            },
          ],
        },
      ],
    }
    expect(sinh(model)).toContain('  – Việc · Chưa làm · 0%')
  })

  it('có task quá hạn thì thêm dòng cảnh báo cuối, kèm hạn dd/MM', () => {
    expect(sinh(DU_AN)).toContain('⚠ Quá hạn: Auth (hạn 10/08)')
  })

  it('không có task quá hạn thì không có dòng cảnh báo', () => {
    const model: ProgressModel = {
      milestones: [
        {
          id: 'm1',
          name: 'GĐ',
          collapsed: false,
          tasks: [
            {
              id: 't1',
              name: 'Việc',
              owner: '',
              status: 'doing',
              priority: 'normal',
              due: '2026-12-01',
              percent: 10,
            },
          ],
        },
      ],
    }
    expect(sinh(model)).not.toContain('Quá hạn')
  })

  it('dự án chưa có task nào hiện "Tổng —" chứ không phải "Tổng 0%"', () => {
    expect(sinh(EMPTY_PROGRESS).split('\n')[0]).toBe('Cập nhật tiến độ — 13/08/2026 · Tổng —')
  })

  it('milestone rỗng hiện "chưa có việc" thay vì 0%', () => {
    const model: ProgressModel = {
      milestones: [{ id: 'm1', name: 'GĐ trống', collapsed: false, tasks: [] }],
    }
    expect(sinh(model)).toContain('• GĐ trống — chưa có việc')
  })
})
