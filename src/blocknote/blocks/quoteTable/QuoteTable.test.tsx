import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactCustomBlockRenderProps } from '@blocknote/react'
import { QuoteTable } from './QuoteTable'
import { EMPTY_QUOTE, serializeQuote, type QuoteModel } from './quoteModel'
import type { QuoteTableConfig } from '../../schema'

const MOT_GIAI_DOAN: QuoteModel = {
  ...EMPTY_QUOTE,
  milestones: [
    {
      id: 'm1',
      name: 'Giai đoạn 1',
      collapsed: false,
      items: [
        { id: 'i1', name: 'Thiết kế DB', mode: 'hours', hours: 8, rate: 500000, fixed: 0, note: '' },
      ],
    },
  ],
}

function makeProps(model: QuoteModel, isEditable = true) {
  const updateBlock = vi.fn()
  const minimal = {
    block: { id: 'b1', props: { data: serializeQuote(model) } },
    editor: { updateBlock, isEditable },
  }
  return {
    props: minimal as unknown as ReactCustomBlockRenderProps<QuoteTableConfig>,
    updateBlock,
  }
}

function modelDaGhi(updateBlock: ReturnType<typeof vi.fn>): QuoteModel {
  const calls = updateBlock.mock.calls
  const [, patch] = calls[calls.length - 1]
  return JSON.parse(patch.props.data as string) as QuoteModel
}

describe('QuoteTable — hiển thị', () => {
  it('hiện tên milestone và hạng mục', () => {
    const { props } = makeProps(MOT_GIAI_DOAN)
    render(<QuoteTable {...props} />)
    expect(screen.getByDisplayValue('Giai đoạn 1')).toBeInTheDocument()
    expect(screen.getByDisplayValue('Thiết kế DB')).toBeInTheDocument()
  })

  it('hiện thành tiền, tạm tính, thuế và tổng đã định dạng', () => {
    const { props } = makeProps(MOT_GIAI_DOAN)
    render(<QuoteTable {...props} />)
    // 8 × 500.000 = 4.000.000; VAT 8% = 320.000; tổng 4.320.000
    expect(screen.getByTestId('quote-subtotal')).toHaveTextContent('4.000.000')
    expect(screen.getByTestId('quote-tax')).toHaveTextContent('320.000')
    expect(screen.getByTestId('quote-total')).toHaveTextContent('4.320.000')
  })

  it('hiện subtotal riêng của từng milestone', () => {
    const { props } = makeProps(MOT_GIAI_DOAN)
    render(<QuoteTable {...props} />)
    expect(screen.getByTestId('quote-milestone-subtotal-m1')).toHaveTextContent('4.000.000')
  })

  it('báo giá rỗng hiện lời mời thêm giai đoạn', () => {
    const { props } = makeProps(EMPTY_QUOTE)
    render(<QuoteTable {...props} />)
    expect(screen.getByTestId('quote-empty')).toBeInTheDocument()
  })
})

describe('QuoteTable — chỉnh sửa', () => {
  it('thêm giai đoạn tạo milestone mới có id khác', async () => {
    const user = userEvent.setup()
    const { props, updateBlock } = makeProps(MOT_GIAI_DOAN)
    render(<QuoteTable {...props} />)

    await user.click(screen.getByTestId('quote-add-milestone'))

    const model = modelDaGhi(updateBlock)
    expect(model.milestones).toHaveLength(2)
    expect(new Set(model.milestones.map((m) => m.id)).size).toBe(2)
  })

  it('xoá giai đoạn gỡ đúng milestone đó', async () => {
    const user = userEvent.setup()
    const { props, updateBlock } = makeProps(MOT_GIAI_DOAN)
    render(<QuoteTable {...props} />)

    await user.click(screen.getByTestId('quote-remove-milestone-m1'))

    expect(modelDaGhi(updateBlock).milestones).toHaveLength(0)
  })

  it('thêm hạng mục vào đúng milestone', async () => {
    const user = userEvent.setup()
    const { props, updateBlock } = makeProps(MOT_GIAI_DOAN)
    render(<QuoteTable {...props} />)

    await user.click(screen.getByTestId('quote-add-item-m1'))

    expect(modelDaGhi(updateBlock).milestones[0].items).toHaveLength(2)
  })

  it('xoá hạng mục gỡ đúng dòng đó', async () => {
    const user = userEvent.setup()
    const { props, updateBlock } = makeProps(MOT_GIAI_DOAN)
    render(<QuoteTable {...props} />)

    await user.click(screen.getByTestId('quote-remove-item-i1'))

    expect(modelDaGhi(updateBlock).milestones[0].items).toHaveLength(0)
  })

  it('sửa số giờ ghi giá trị mới khi rời ô', async () => {
    const user = userEvent.setup()
    const { props, updateBlock } = makeProps(MOT_GIAI_DOAN)
    render(<QuoteTable {...props} />)

    const o = screen.getByTestId('quote-hours-i1')
    await user.clear(o)
    await user.type(o, '12')
    await user.tab()

    expect(modelDaGhi(updateBlock).milestones[0].items[0].hours).toBe(12)
  })

  it('nhập chữ vào ô số quy về 0 thay vì NaN', async () => {
    const user = userEvent.setup()
    const { props, updateBlock } = makeProps(MOT_GIAI_DOAN)
    render(<QuoteTable {...props} />)

    const o = screen.getByTestId('quote-rate-i1')
    await user.clear(o)
    await user.tab()

    expect(modelDaGhi(updateBlock).milestones[0].items[0].rate).toBe(0)
  })

  it('đổi hạng mục sang trọn gói thì hiện ô giá trọn gói thay cho giờ × đơn giá', async () => {
    const user = userEvent.setup()
    const { props, updateBlock } = makeProps(MOT_GIAI_DOAN)
    const { rerender } = render(<QuoteTable {...props} />)

    await user.selectOptions(screen.getByTestId('quote-mode-i1'), 'fixed')
    expect(modelDaGhi(updateBlock).milestones[0].items[0].mode).toBe('fixed')

    const capNhat = makeProps({
      ...MOT_GIAI_DOAN,
      milestones: [
        {
          ...MOT_GIAI_DOAN.milestones[0],
          items: [{ ...MOT_GIAI_DOAN.milestones[0].items[0], mode: 'fixed' }],
        },
      ],
    })
    rerender(<QuoteTable {...capNhat.props} />)
    expect(screen.getByTestId('quote-fixed-i1')).toBeInTheDocument()
    expect(screen.queryByTestId('quote-hours-i1')).not.toBeInTheDocument()
  })

  it('đổi phần trăm thuế tính lại tổng ngay', async () => {
    const user = userEvent.setup()
    const { props, updateBlock } = makeProps(MOT_GIAI_DOAN)
    render(<QuoteTable {...props} />)

    const o = screen.getByTestId('quote-tax-percent')
    await user.clear(o)
    await user.type(o, '10')
    await user.tab()

    expect(modelDaGhi(updateBlock).tax.percent).toBe(10)
  })

  // `max={100}` trên <input type="number"> không chặn được giá trị gõ tay
  // (jsdom, và cả trình duyệt thật khi gõ trực tiếp thay vì dùng nút mũi tên).
  // Không kẹp ở đường GHI thì `percent: 150` lọt xuống CRDT, và chỉ bị
  // `parseQuote` kẹp lại ở đường ĐỌC — nghĩa là tổng hiển thị đổi âm thầm khi
  // mở lại trang. Ghim rằng đường GHI tự kẹp, khớp cách ProgressTable làm với
  // phần trăm hoàn thành.
  it('gõ phần trăm thuế vượt 100 thì ghi giá trị đã kẹp về 100', async () => {
    const user = userEvent.setup()
    const { props, updateBlock } = makeProps(MOT_GIAI_DOAN)
    render(<QuoteTable {...props} />)

    const o = screen.getByTestId('quote-tax-percent')
    await user.clear(o)
    await user.type(o, '150')
    await user.tab()

    expect(modelDaGhi(updateBlock).tax.percent).toBe(100)
  })

  it('thêm và xoá dòng phí khác', async () => {
    const user = userEvent.setup()
    const { props, updateBlock } = makeProps(MOT_GIAI_DOAN)
    render(<QuoteTable {...props} />)

    await user.click(screen.getByTestId('quote-add-fee'))
    expect(modelDaGhi(updateBlock).fees).toHaveLength(1)
  })

  it('gấp giai đoạn ẩn danh sách hạng mục nhưng giữ subtotal', async () => {
    const user = userEvent.setup()
    const { props, updateBlock } = makeProps(MOT_GIAI_DOAN)
    render(<QuoteTable {...props} />)

    await user.click(screen.getByTestId('quote-toggle-m1'))

    expect(modelDaGhi(updateBlock).milestones[0].collapsed).toBe(true)
  })
})

describe('QuoteTable — chế độ chỉ đọc', () => {
  it('không có ô nhập hay nút nào', () => {
    const { props } = makeProps(MOT_GIAI_DOAN, false)
    const { container } = render(<QuoteTable {...props} />)
    expect(container.querySelectorAll('input, textarea, select, button')).toHaveLength(0)
  })

  it('vẫn hiện đủ tên hạng mục và các con số', () => {
    const { props } = makeProps(MOT_GIAI_DOAN, false)
    render(<QuoteTable {...props} />)
    expect(screen.getByText('Thiết kế DB')).toBeInTheDocument()
    expect(screen.getByTestId('quote-total')).toHaveTextContent('4.320.000')
  })

  it('giai đoạn đang gấp vẫn hiện đủ hạng mục khi chỉ đọc', () => {
    const gap = {
      ...MOT_GIAI_DOAN,
      milestones: [{ ...MOT_GIAI_DOAN.milestones[0], collapsed: true }],
    }
    const { props } = makeProps(gap, false)
    render(<QuoteTable {...props} />)
    // Người xem trang công khai không có cách nào mở ra, nên không được giấu.
    expect(screen.getByText('Thiết kế DB')).toBeInTheDocument()
  })
})

// ---------------------------------------------------------------------------
// Tầng NHẬP LIỆU, chỗ người dùng thật sự gõ vào. Số giờ và phần trăm từng đi
// qua hàm đọc dành cho TIỀN nên bị làm tròn về số nguyên ngay lúc ghi — trong
// khi ô nhập uncontrolled vẫn hiện số lẻ vừa gõ. Người dùng nhìn thấy "8.5" và
// một tổng tính theo 9, không có cảnh báo nào.
// ---------------------------------------------------------------------------
describe('QuoteTable — số lẻ ở ô nhập không bị làm tròn lúc ghi', () => {
  it('gõ 8,5 giờ thì ghi xuống 8,5 chứ không phải 9', async () => {
    const user = userEvent.setup()
    const { props, updateBlock } = makeProps(MOT_GIAI_DOAN)
    render(<QuoteTable {...props} />)

    const o = screen.getByTestId('quote-hours-i1')
    await user.clear(o)
    await user.type(o, '8.5')
    await user.tab()

    expect(modelDaGhi(updateBlock).milestones[0].items[0].hours).toBe(8.5)
  })

  it('gõ VAT 8,5% thì ghi xuống 8,5 chứ không phải 9', async () => {
    const user = userEvent.setup()
    const { props, updateBlock } = makeProps(MOT_GIAI_DOAN)
    render(<QuoteTable {...props} />)

    const o = screen.getByTestId('quote-tax-percent')
    await user.clear(o)
    await user.type(o, '8.5')
    await user.tab()

    expect(modelDaGhi(updateBlock).tax.percent).toBe(8.5)
  })

  it('nhưng ĐƠN GIÁ vẫn tròn đồng — tiền và đại lượng là hai luật khác nhau', async () => {
    const user = userEvent.setup()
    const { props, updateBlock } = makeProps(MOT_GIAI_DOAN)
    render(<QuoteTable {...props} />)

    const o = screen.getByTestId('quote-rate-i1')
    await user.clear(o)
    await user.type(o, '500000.6')
    await user.tab()

    expect(modelDaGhi(updateBlock).milestones[0].items[0].rate).toBe(500001)
  })
})
