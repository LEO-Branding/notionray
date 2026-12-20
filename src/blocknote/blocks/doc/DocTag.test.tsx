import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactCustomBlockRenderProps } from '@blocknote/react'
import { DocTag } from './DocTag'
import { danhDauBlockVuaChen, xoaBlockVuaChen } from '../../blockVuaChen'
import type { DocTagConfig } from '../../schema'

function makeProps(text: unknown, isEditable = true) {
  const updateBlock = vi.fn()
  const minimal = { block: { id: 't1', props: { text } }, editor: { updateBlock, isEditable } }
  return { props: minimal as unknown as ReactCustomBlockRenderProps<DocTagConfig>, updateBlock }
}

describe('DocTag — chế độ sửa', () => {
  it('hiện nội dung nhãn', () => {
    const { props } = makeProps('Nhóm chức năng')
    render(<DocTag {...props} />)
    expect(screen.getByDisplayValue('Nhóm chức năng')).toBeInTheDocument()
  })

  it('sửa rồi rời ô thì ghi vào prop text', async () => {
    const user = userEvent.setup()
    const { props, updateBlock } = makeProps('')
    render(<DocTag {...props} />)

    await user.type(screen.getByTestId('doc-tag-input'), 'Front-end')
    await user.tab()

    expect(updateBlock).toHaveBeenLastCalledWith(props.block, { props: { text: 'Front-end' } })
  })

  it('rời ô mà không sửa gì → KHÔNG ghi lượt nào', async () => {
    const user = userEvent.setup()
    const { props, updateBlock } = makeProps('Giữ nguyên')
    render(<DocTag {...props} />)

    await user.click(screen.getByTestId('doc-tag-input'))
    await user.tab()

    expect(updateBlock).not.toHaveBeenCalled()
  })

  it.each([undefined, null, 42, { khong: 'phai chuoi' }])(
    'prop hỏng %p hiện ra rỗng, KHÔNG ném',
    (text) => {
      const { props } = makeProps(text)
      render(<DocTag {...props} />)
      expect(screen.getByTestId('doc-tag-input')).toHaveValue('')
    },
  )
})

describe('DocTag — focus sau khi vừa chèn từ slash menu', () => {
  beforeEach(() => {
    xoaBlockVuaChen()
  })

  it('ô nhập nhận focus khi block này vừa được chèn', () => {
    // Không có bước này thì chèn nhãn mục rồi gõ ngay là mất trắng chữ vừa gõ:
    // block `content: 'none'` không có vùng văn bản nào giữ con trỏ.
    danhDauBlockVuaChen('t1')
    const { props } = makeProps('')
    render(<DocTag {...props} />)

    expect(document.activeElement).toBe(screen.getByTestId('doc-tag-input'))
  })

  it('KHÔNG cướp focus khi block chỉ đang render lại bình thường', () => {
    const { props } = makeProps('Nhóm chức năng')
    render(<DocTag {...props} />)

    expect(document.activeElement).not.toBe(screen.getByTestId('doc-tag-input'))
  })
})

describe('DocTag — ô nhập phải theo kịp prop', () => {
  it('text đổi từ NGOÀI (undo, hoặc máy khác qua CRDT) thì ô hiện giá trị mới', () => {
    const { props } = makeProps('Alpha')
    const { rerender } = render(<DocTag {...props} />)

    rerender(<DocTag {...makeProps('Beta').props} />)

    expect(screen.getByTestId('doc-tag-input')).toHaveValue('Beta')
  })

  it('sau khi text đổi từ ngoài, chạm vào ô rồi rời đi KHÔNG ghi ngược giá trị cũ', async () => {
    // Ô uncontrolled đứng yên khi prop đổi, nên `onBlur` so chữ CŨ trong DOM với
    // prop MỚI, thấy khác nhau và ghi ngược — thay đổi của máy kia biến mất mà
    // không ai bấm gì để xoá, và một lượt Ctrl+Z bị huỷ ngược y hệt.
    const user = userEvent.setup()
    const { rerender } = render(<DocTag {...makeProps('Alpha').props} />)

    const sau = makeProps('Beta')
    rerender(<DocTag {...sau.props} />)
    await user.click(screen.getByTestId('doc-tag-input'))
    await user.tab()

    expect(sau.updateBlock).not.toHaveBeenCalled()
  })
})

describe('DocTag — chế độ chỉ đọc', () => {
  it('KHÔNG còn phần tử nhập nào', () => {
    const { props } = makeProps('Nhóm chức năng', false)
    const { container } = render(<DocTag {...props} />)

    expect(container.querySelectorAll('input, textarea, select, button')).toHaveLength(0)
    expect(screen.getByText('Nhóm chức năng')).toBeInTheDocument()
  })

  it('nhãn RỖNG ở chế độ chỉ đọc không để lại viên trống', () => {
    // Một chấm màu không chữ giữa tài liệu trông đúng như lỗi render.
    const { props } = makeProps('', false)
    expect(render(<DocTag {...props} />).container.textContent).toBe('')
  })

  it('prop hỏng ở chế độ chỉ đọc cũng không để lại viên trống', () => {
    const { props } = makeProps(42, false)
    expect(render(<DocTag {...props} />).container.textContent).toBe('')
  })
})
