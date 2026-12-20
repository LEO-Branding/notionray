import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactCustomBlockRenderProps } from '@blocknote/react'
import { QuoteTable } from './QuoteTable'
import { EMPTY_QUOTE, serializeQuote, type QuoteModel } from './quoteModel'
import type { QuoteTableConfig } from '../../schema'
import { napNgonNgu } from '../../../i18n/dich'
import { CAC_VUNG_CONG_KHAI } from '../../../i18n/vungCongKhai'
import { dungNgonNgu } from '../../../test/ngonNgu'

const CHU_VIET = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i
const TEN_KHOA = /\beditor\.[a-zA-Z]/

const CO_HANG_MUC: QuoteModel = {
  ...EMPTY_QUOTE,
  discount: { kind: 'percent', value: 10, label: 'Discount' },
  fees: [{ id: 'f1', label: 'Travel', amount: 100000 }],
  milestones: [
    {
      id: 'm1',
      name: 'Phase 1',
      collapsed: false,
      items: [
        { id: 'i1', name: 'Database design', mode: 'hours', hours: 8, rate: 500000, fixed: 0, note: '' },
        { id: 'i2', name: 'Deployment', mode: 'fixed', hours: 0, rate: 0, fixed: 2000000, note: '' },
      ],
    },
  ],
}

function makeProps(model: QuoteModel, isEditable: boolean) {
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

/** Chữ người dùng thấy hoặc đọc qua trình đọc màn hình: nội dung văn bản, nhãn và placeholder. */
function chuHienRa(container: HTMLElement): string {
  const thuocTinh = [...container.querySelectorAll('[aria-label],[placeholder]')].map(
    (el) => `${el.getAttribute('aria-label') ?? ''} ${el.getAttribute('placeholder') ?? ''}`,
  )
  return [container.textContent ?? '', ...thuocTinh].join('\n')
}

function modelDaGhi(updateBlock: ReturnType<typeof vi.fn>): QuoteModel {
  const calls = updateBlock.mock.calls
  const [, patch] = calls[calls.length - 1]
  return JSON.parse(patch.props.data as string) as QuoteModel
}

describe('QuoteTable — tiếng Anh, chỉ nạp các vùng của /p/', () => {
  beforeEach(async () => {
    await napNgonNgu('en', CAC_VUNG_CONG_KHAI)
  })
  afterEach(async () => {
    await dungNgonNgu('vi')
  })

  it('khi sửa: không còn chữ Việt, không lộ tên khoá', () => {
    const { props } = makeProps(CO_HANG_MUC, true)
    const { container } = render(<QuoteTable {...props} />)
    const chu = chuHienRa(container)
    expect(chu).not.toMatch(CHU_VIET)
    expect(chu).not.toMatch(TEN_KHOA)
    expect(chu).toContain('Subtotal')
    expect(chu).toContain('TOTAL')
  })

  it('khi xem: không còn chữ Việt, không lộ tên khoá', () => {
    const { props } = makeProps(CO_HANG_MUC, false)
    const { container } = render(<QuoteTable {...props} />)
    const chu = chuHienRa(container)
    expect(chu).not.toMatch(CHU_VIET)
    expect(chu).not.toMatch(TEN_KHOA)
    expect(chu).toContain('Fixed price')
  })

  it('bảng rỗng ở chế độ xem hiện lời báo bằng tiếng Anh', () => {
    const { props } = makeProps(EMPTY_QUOTE, false)
    const { container } = render(<QuoteTable {...props} />)
    expect(screen.getByTestId('quote-empty')).toHaveTextContent('No phases yet.')
    expect(chuHienRa(container)).not.toMatch(TEN_KHOA)
  })

  it('thêm giai đoạn mới ghi tên mặc định tiếng Anh', async () => {
    const { props, updateBlock } = makeProps(EMPTY_QUOTE, true)
    render(<QuoteTable {...props} />)
    await userEvent.click(screen.getByTestId('quote-add-milestone'))
    expect(modelDaGhi(updateBlock).milestones[0].name).toBe('New phase')
  })

  it('thêm khoản phí mới ghi nhãn mặc định tiếng Anh', async () => {
    const { props, updateBlock } = makeProps(EMPTY_QUOTE, true)
    render(<QuoteTable {...props} />)
    await userEvent.click(screen.getByTestId('quote-add-fee'))
    expect(modelDaGhi(updateBlock).fees[0].label).toBe('Other fee')
  })
})
