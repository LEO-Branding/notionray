import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactCustomBlockRenderProps } from '@blocknote/react'
import { ProgressTable } from './ProgressTable'
import { EMPTY_PROGRESS, serializeProgress, type ProgressModel } from './progressModel'
import type { ProgressTableConfig } from '../../schema'

vi.mock('../../../utils/today', () => ({ homNayISO: () => '2026-08-13' }))
vi.mock('../../../utils/clipboardText', () => ({
  writeClipboardText: vi.fn().mockResolvedValue(undefined),
}))
import { writeClipboardText } from '../../../utils/clipboardText'

const DU_AN: ProgressModel = {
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
          due: '2026-08-10',
          percent: 60,
        },
      ],
    },
  ],
}

function makeProps(model: ProgressModel, isEditable = true) {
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

/**
 * Harness CÓ VÒNG PHẢN HỒI — dùng khi cần kiểm "ô nhập có theo model không".
 *
 * `makeProps` ở trên đưa `updateBlock: vi.fn()`, thứ KHÔNG ghi ngược vào
 * `block.props.data`, nên component không bao giờ vẽ lại với dữ liệu mới. Mọi
 * lỗi kiểu "component tự đổi giá trị mà ô nhập uncontrolled của chính nó không
 * theo" đều vô hình với harness đó — đúng lý do lỗi "% không nhảy khi đặt Xong"
 * lọt qua cả tám file test của bốn block.
 *
 * Cái này ghi ngược thật rồi render lại, giống BlockNote làm ngoài đời.
 */
function BangCoPhanHoi({ khoiTao }: { khoiTao: ProgressModel }) {
  const [data, setData] = useState(() => serializeProgress(khoiTao))
  const props = {
    block: { id: 'b1', props: { data } },
    editor: {
      updateBlock: (_id: unknown, patch: { props: { data: string } }) => setData(patch.props.data),
      isEditable: true,
    },
  } as unknown as ReactCustomBlockRenderProps<ProgressTableConfig>
  return <ProgressTable {...props} />
}

function modelDaGhi(updateBlock: ReturnType<typeof vi.fn>): ProgressModel {
  const calls = updateBlock.mock.calls
  const [, patch] = calls[calls.length - 1]
  return JSON.parse(patch.props.data as string) as ProgressModel
}

describe('ProgressTable — hiển thị', () => {
  it('hiện % tổng của dự án', () => {
    const { props } = makeProps(DU_AN)
    render(<ProgressTable {...props} />)
    expect(screen.getByTestId('progress-overall')).toHaveTextContent('60%')
  })

  it('dự án chưa có task nào hiện dấu gạch, không phải 0%', () => {
    const { props } = makeProps({ milestones: [{ id: 'm1', name: 'GĐ', collapsed: false, tasks: [] }] })
    render(<ProgressTable {...props} />)
    expect(screen.getByTestId('progress-overall')).toHaveTextContent('—')
  })

  it('model rỗng hiện lời mời thêm giai đoạn', () => {
    const { props } = makeProps(EMPTY_PROGRESS)
    render(<ProgressTable {...props} />)
    expect(screen.getByTestId('progress-empty')).toBeInTheDocument()
  })

  it('task quá hạn được đánh dấu', () => {
    const { props } = makeProps(DU_AN)
    render(<ProgressTable {...props} />)
    expect(screen.getByTestId('progress-task-t1')).toHaveAttribute('data-overdue', 'true')
  })

  it('task còn hạn không bị đánh dấu quá hạn', () => {
    const model: ProgressModel = {
      milestones: [
        {
          ...DU_AN.milestones[0],
          tasks: [{ ...DU_AN.milestones[0].tasks[0], due: '2026-12-01' }],
        },
      ],
    }
    const { props } = makeProps(model)
    render(<ProgressTable {...props} />)
    expect(screen.getByTestId('progress-task-t1')).toHaveAttribute('data-overdue', 'false')
  })
})

describe('ProgressTable — chỉnh sửa', () => {
  it('thêm giai đoạn và thêm việc', async () => {
    const user = userEvent.setup()
    const { props, updateBlock } = makeProps(DU_AN)
    render(<ProgressTable {...props} />)

    await user.click(screen.getByTestId('progress-add-milestone'))
    expect(modelDaGhi(updateBlock).milestones).toHaveLength(2)

    await user.click(screen.getByTestId('progress-add-task-m1'))
    expect(modelDaGhi(updateBlock).milestones[0].tasks).toHaveLength(2)
  })

  it('xoá việc gỡ đúng task', async () => {
    const user = userEvent.setup()
    const { props, updateBlock } = makeProps(DU_AN)
    render(<ProgressTable {...props} />)

    await user.click(screen.getByTestId('progress-remove-task-t1'))

    expect(modelDaGhi(updateBlock).milestones[0].tasks).toHaveLength(0)
  })

  it('sửa % ghi giá trị mới', async () => {
    const user = userEvent.setup()
    const { props, updateBlock } = makeProps(DU_AN)
    render(<ProgressTable {...props} />)

    const o = screen.getByTestId('progress-percent-t1')
    await user.clear(o)
    await user.type(o, '80')
    await user.tab()

    expect(modelDaGhi(updateBlock).milestones[0].tasks[0].percent).toBe(80)
  })

  // RÀNG BUỘC BẤT ĐỐI XỨNG, cố ý — xem comment trong component.
  it('đặt trạng thái Xong tự đẩy % lên 100', async () => {
    const user = userEvent.setup()
    const { props, updateBlock } = makeProps(DU_AN)
    render(<ProgressTable {...props} />)

    await user.selectOptions(screen.getByTestId('progress-status-t1'), 'done')

    const task = modelDaGhi(updateBlock).milestones[0].tasks[0]
    expect(task.status).toBe('done')
    expect(task.percent).toBe(100)
  })

  it('kéo % lên 100 KHÔNG tự đổi trạng thái sang Xong', async () => {
    const user = userEvent.setup()
    const { props, updateBlock } = makeProps(DU_AN)
    render(<ProgressTable {...props} />)

    const o = screen.getByTestId('progress-percent-t1')
    await user.clear(o)
    await user.type(o, '100')
    await user.tab()

    expect(modelDaGhi(updateBlock).milestones[0].tasks[0].status).toBe('doing')
  })

  it('đổi người phụ trách và hạn', async () => {
    const user = userEvent.setup()
    const { props, updateBlock } = makeProps(DU_AN)
    render(<ProgressTable {...props} />)

    const o = screen.getByTestId('progress-owner-t1')
    await user.clear(o)
    await user.type(o, 'Mai')
    await user.tab()

    expect(modelDaGhi(updateBlock).milestones[0].tasks[0].owner).toBe('Mai')
  })
})

describe('ProgressTable — bản cập nhật gửi khách', () => {
  it('nút sao chép ghi đúng đoạn văn cập nhật', async () => {
    const user = userEvent.setup()
    const { props } = makeProps(DU_AN)
    render(<ProgressTable {...props} />)

    await user.click(screen.getByTestId('progress-copy'))

    expect(writeClipboardText).toHaveBeenCalledWith(
      [
        'Cập nhật tiến độ — 13/08/2026 · Tổng 60%',
        '• GĐ1 — 60% (0/1 xong)',
        '  – Auth · Leo · Đang làm · 60% · hạn 10/08',
        '⚠ Quá hạn: Auth (hạn 10/08)',
      ].join('\n'),
    )
  })

  it('nhãn "Đã chép" tự trở lại sau một nhịp, không dính vĩnh viễn', async () => {
    // fireEvent chứ KHÔNG userEvent: userEvent tự lên lịch delay giữa các sự
    // kiện con, và cặp nó với fake timers thì click không bao giờ hoàn tất
    // (test treo tới hết timeout). Ở đây chỉ cần đúng một cú click.
    vi.useFakeTimers()
    try {
      const { props } = makeProps(DU_AN)
      render(<ProgressTable {...props} />)

      await act(async () => {
        fireEvent.click(screen.getByTestId('progress-copy'))
      })
      expect(screen.getByTestId('progress-copy')).toHaveTextContent('Đã chép')

      await act(async () => {
        vi.advanceTimersByTime(2000)
      })

      // Không reset thì người dùng không còn cách nào biết lần chép SAU có chạy
      // hay không — nút đứng im ở "Đã chép" từ lần đầu tới hết phiên.
      expect(screen.getByTestId('progress-copy')).toHaveTextContent('Sao chép bản cập nhật')
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('ProgressTable — chế độ chỉ đọc', () => {
  it('không có ô nhập nào, nhưng VẪN có nút sao chép', () => {
    const { props } = makeProps(DU_AN, false)
    const { container } = render(<ProgressTable {...props} />)

    expect(container.querySelectorAll('input, textarea, select')).toHaveLength(0)
    expect(screen.getByTestId('progress-copy')).toBeInTheDocument()
  })

  it('vẫn hiện tên việc, người phụ trách và trạng thái dưới dạng chữ', () => {
    const { props } = makeProps(DU_AN, false)
    render(<ProgressTable {...props} />)

    expect(screen.getByText('Auth')).toBeInTheDocument()
    expect(screen.getByText('Leo')).toBeInTheDocument()
    expect(screen.getByText('Đang làm')).toBeInTheDocument()
  })
})

describe('ProgressTable — ô nhập theo kịp model tự đổi', () => {
  it('đặt trạng thái "Xong" thì ô % nhảy theo lên 100', async () => {
    const user = userEvent.setup()
    render(<BangCoPhanHoi khoiTao={DU_AN} />)
    expect(screen.getByTestId('progress-percent-t1')).toHaveValue(60)

    await user.selectOptions(screen.getByTestId('progress-status-t1'), 'done')

    // `doiTrangThai` đẩy percent lên 100. Trước khi có `key`, ô uncontrolled
    // vẫn hiện 60 trong khi tổng đã báo 100% — hai con số mâu thuẫn cùng màn.
    expect(screen.getByTestId('progress-percent-t1')).toHaveValue(100)
    expect(screen.getByTestId('progress-overall')).toHaveTextContent('100%')
  })

  it('rời khỏi ô % sau khi đặt "Xong" KHÔNG ghi ngược con số cũ', async () => {
    const user = userEvent.setup()
    render(<BangCoPhanHoi khoiTao={DU_AN} />)
    await user.selectOptions(screen.getByTestId('progress-status-t1'), 'done')

    // Chỉ bấm vào rồi rời đi, không sửa gì. Ô còn hiện 60 thì `onBlur` thấy
    // 60 !== 100 và ghi `percent: 60` kèm `status: 'done'`; màn hình tự lành vì
    // `asTask` ép lại 100 lúc đọc, nhưng file export mang đúng con số sai đó.
    await user.click(screen.getByTestId('progress-percent-t1'))
    await user.tab()

    expect(screen.getByTestId('progress-percent-t1')).toHaveValue(100)
  })
})
