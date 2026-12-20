import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactCustomBlockRenderProps } from '@blocknote/react'
import { Callout } from './Callout'
import type { CalloutConfig } from '../../schema'

function makeProps(tone: unknown, isEditable = true) {
  const updateBlock = vi.fn()
  const contentRef = vi.fn()
  const minimal = {
    block: { id: 'c1', props: { tone } },
    editor: { updateBlock, isEditable },
    contentRef,
  }
  return {
    props: minimal as unknown as ReactCustomBlockRenderProps<CalloutConfig>,
    updateBlock,
    contentRef,
  }
}

describe('Callout — chế độ sửa', () => {
  it('gắn data-tone theo prop', () => {
    const { props } = makeProps('warn')
    render(<Callout {...props} />)
    expect(screen.getByTestId('doc-callout')).toHaveAttribute('data-tone', 'warn')
  })

  it('sắc thái hỏng rơi về "info", KHÔNG ném', () => {
    const { props } = makeProps({ khong: 'phai chuoi' })
    render(<Callout {...props} />)
    expect(screen.getByTestId('doc-callout')).toHaveAttribute('data-tone', 'info')
  })

  it('gọi contentRef để ProseMirror gắn được nội dung inline', () => {
    // Không gọi `contentRef`, nội dung người dùng gõ KHÔNG có chỗ nào để bám —
    // block hiện ra rỗng vĩnh viễn và không lỗi nào báo.
    const { props, contentRef } = makeProps('info')
    render(<Callout {...props} />)
    expect(contentRef).toHaveBeenCalled()
  })

  it('bấm nút sắc thái ghi đúng prop tone', async () => {
    const user = userEvent.setup()
    const { props, updateBlock } = makeProps('info')
    render(<Callout {...props} />)

    await user.click(screen.getByRole('radio', { name: 'Lưu ý' }))

    expect(updateBlock).toHaveBeenLastCalledWith(props.block, { props: { tone: 'warn' } })
  })

  it('đúng ba nút sắc thái, và nút của sắc thái hiện tại được đánh dấu đã chọn', async () => {
    const { props } = makeProps('ok')
    render(<Callout {...props} />)

    const nut = screen.getAllByRole('radio')
    expect(nut).toHaveLength(3)
    expect(screen.getByRole('radio', { name: 'Kết quả' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('radio', { name: 'Thông tin' })).toHaveAttribute('aria-checked', 'false')
  })

  it('thanh nút KHÔNG nằm trong vùng ProseMirror quản lý', () => {
    // Thanh nút là anh em của vùng nội dung bên trong một node editable. Thiếu
    // `contentEditable={false}`, ProseMirror coi nhãn nút là văn bản của tài
    // liệu: con trỏ đi lạc vào đó, Backspace ở đầu block xoá nhãn nút, và chuỗi
    // "Thông tin Kết quả Lưu ý" lọt vào bản xuất markdown.
    const { props } = makeProps('info')
    render(<Callout {...props} />)

    const thanh = screen.getByRole('radiogroup')
    expect(thanh).toHaveAttribute('contenteditable', 'false')
  })
})

describe('Callout — chế độ chỉ đọc', () => {
  it('KHÔNG còn phần tử tương tác nào', () => {
    const { props } = makeProps('ok', false)
    const { container } = render(<Callout {...props} />)

    expect(container.querySelectorAll('button, input, select, textarea')).toHaveLength(0)
    expect(screen.queryAllByRole('radio')).toHaveLength(0)
  })

  it('vẫn giữ data-tone và vẫn gọi contentRef — nội dung phải hiện ra', () => {
    // Gate `isEditable` chỉ được cắt phần ĐIỀU KHIỂN. Cắt nhầm cả vùng nội dung
    // là trang công khai hiện ra một khung màu rỗng.
    const { props, contentRef } = makeProps('ok', false)
    render(<Callout {...props} />)

    expect(screen.getByTestId('doc-callout')).toHaveAttribute('data-tone', 'ok')
    expect(contentRef).toHaveBeenCalled()
  })
})
