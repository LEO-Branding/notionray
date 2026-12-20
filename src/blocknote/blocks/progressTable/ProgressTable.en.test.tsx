import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactCustomBlockRenderProps } from '@blocknote/react'
import { ProgressTable } from './ProgressTable'
import { EMPTY_PROGRESS, serializeProgress, type ProgressModel } from './progressModel'
import { computeProgress } from './progressCalc'
import { buildStatusUpdate } from './progressStatusText'
import type { ProgressTableConfig } from '../../schema'
import { dungNgonNgu } from '../../../test/ngonNgu'

vi.mock('../../../utils/today', () => ({ homNayISO: () => '2026-08-13' }))

const CHU_VIET = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i
const TEN_KHOA = /\beditor\.[a-zA-Z]/

const DU_AN: ProgressModel = {
  milestones: [
    {
      id: 'm1',
      name: 'Kickoff',
      collapsed: false,
      tasks: [
        { id: 't1', name: 'Database design', owner: 'Leo', status: 'done', priority: 'normal', due: '', percent: 100 },
      ],
    },
    {
      id: 'm2',
      name: 'Features',
      collapsed: false,
      tasks: [
        { id: 't2', name: 'Reports', owner: 'Leo', status: 'doing', priority: 'high', due: '2026-08-20', percent: 60 },
        { id: 't3', name: 'Auth', owner: 'Mai', status: 'blocked', priority: 'urgent', due: '2026-08-10', percent: 0 },
      ],
    },
    { id: 'm3', name: 'Later', collapsed: false, tasks: [] },
  ],
}

function makeProps(model: ProgressModel, isEditable: boolean) {
  const updateBlock = vi.fn()
  const minimal = {
    block: { id: 'b1', props: { data: serializeProgress(model) } },
    editor: { updateBlock, isEditable },
  }
  return {
    props: minimal as unknown as ReactCustomBlockRenderProps<ProgressTableConfig>,
    updateBlock,
  }
}

function chuHienRa(container: HTMLElement): string {
  const thuocTinh = [...container.querySelectorAll('[aria-label],[placeholder]')].map(
    (el) => `${el.getAttribute('aria-label') ?? ''} ${el.getAttribute('placeholder') ?? ''}`,
  )
  return [container.textContent ?? '', ...thuocTinh].join('\n')
}

describe('ProgressTable — tiếng Anh', () => {
  beforeEach(async () => {
    await dungNgonNgu('en')
  })
  afterEach(async () => {
    await dungNgonNgu('vi')
  })

  it('khi sửa: không còn chữ Việt, không lộ tên khoá', () => {
    const { props } = makeProps(DU_AN, true)
    const { container } = render(<ProgressTable {...props} />)
    const chu = chuHienRa(container)
    expect(chu).not.toMatch(CHU_VIET)
    expect(chu).not.toMatch(TEN_KHOA)
    expect(chu).toContain('Total progress: ')
    expect(chu).toContain('In progress')
  })

  it('khi xem: nhãn trạng thái, ưu tiên và tiến độ giai đoạn bằng tiếng Anh', () => {
    const { props } = makeProps(DU_AN, false)
    const { container } = render(<ProgressTable {...props} />)
    const chu = chuHienRa(container)
    expect(chu).not.toMatch(CHU_VIET)
    expect(chu).not.toMatch(TEN_KHOA)
    expect(screen.getByTestId('progress-task-t3')).toHaveTextContent('Blocked')
    expect(screen.getByTestId('progress-task-t3')).toHaveTextContent('Urgent')
    expect(screen.getByTestId('progress-milestone-m1')).toHaveTextContent('100% (1/1 done)')
    expect(screen.getByTestId('progress-milestone-m3')).toHaveTextContent('no tasks yet')
  })

  it('bảng rỗng ở chế độ xem hiện lời báo bằng tiếng Anh', () => {
    const { props } = makeProps(EMPTY_PROGRESS, false)
    render(<ProgressTable {...props} />)
    expect(screen.getByTestId('progress-empty')).toHaveTextContent('No phases yet.')
  })

  it('thêm giai đoạn mới ghi tên mặc định tiếng Anh', async () => {
    const { props, updateBlock } = makeProps(EMPTY_PROGRESS, true)
    render(<ProgressTable {...props} />)
    await userEvent.click(screen.getByTestId('progress-add-milestone'))
    const [, patch] = updateBlock.mock.calls[0]
    const model = JSON.parse(patch.props.data as string) as ProgressModel
    expect(model.milestones[0].name).toBe('New phase')
  })

  it('buildStatusUpdate ra câu tiếng Anh với ngày MM/DD đúng', () => {
    const totals = computeProgress(DU_AN, '2026-08-13')
    const dong = buildStatusUpdate(DU_AN, totals, '2026-08-13').split('\n')
    expect(dong[0]).toBe('Progress update — 08/13/2026 · Total 65%')
    expect(dong).toContain('• Kickoff — 100% (1/1 done)')
    expect(dong).toContain('• Later — no tasks yet')
    expect(dong).toContain('  – Reports · Leo · In progress · 60% · due 08/20')
    expect(dong).toContain('⚠ Overdue: Auth (due 08/10)')
  })
})
