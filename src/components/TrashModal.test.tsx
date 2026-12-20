import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import * as Tooltip from '@radix-ui/react-tooltip'
import type { PageMeta } from '../collab/workspace'
import TrashModal from './TrashModal'

const DEL = '2026-08-01T00:00:00.000Z'
const meta = (id: string, extra: Partial<PageMeta> = {}): PageMeta =>
  ({ id, title: `Trang ${id}`, order: 0, createdAt: 'x', deletedAt: DEL, ...extra })

function baseProps(trashedPages: PageMeta[]) {
  return { open: true, trashedPages, onRestore: vi.fn(), onHardDelete: vi.fn(), onClose: vi.fn() }
}

describe('TrashModal', () => {
  it('chỉ hiện GỐC nhánh, kèm số trang con trong nhánh', () => {
    render(
      <Tooltip.Provider delayDuration={0}>
        <TrashModal {...baseProps([meta('a'), meta('a1', { parentId: 'a' })])} />
      </Tooltip.Provider>,
    )
    expect(screen.getByText('Trang a')).toBeInTheDocument()
    expect(screen.queryByText('Trang a1')).toBeNull()
    expect(screen.getByText(/1 trang con/)).toBeInTheDocument()
  })

  it('trang xoá lẻ dưới cha CÒN SỐNG vẫn là gốc nhánh trong thùng rác', () => {
    // cha 'song' không nằm trong trashedPages (nó còn sống)
    render(
      <Tooltip.Provider delayDuration={0}>
        <TrashModal {...baseProps([meta('con', { parentId: 'song' })])} />
      </Tooltip.Provider>,
    )
    expect(screen.getByText('Trang con')).toBeInTheDocument()
  })

  it('Khôi phục gọi onRestore với id gốc nhánh', async () => {
    const user = userEvent.setup()
    const props = baseProps([meta('a')])
    render(
      <Tooltip.Provider delayDuration={0}>
        <TrashModal {...props} />
      </Tooltip.Provider>,
    )
    await user.click(screen.getByRole('button', { name: 'Khôi phục Trang a' }))
    expect(props.onRestore).toHaveBeenCalledWith('a')
  })

  it('Xoá vĩnh viễn cần bấm 2 lần (xác nhận inline), lần 2 mới gọi onHardDelete', async () => {
    const user = userEvent.setup()
    const props = baseProps([meta('a')])
    render(
      <Tooltip.Provider delayDuration={0}>
        <TrashModal {...props} />
      </Tooltip.Provider>,
    )
    await user.click(screen.getByRole('button', { name: 'Xoá vĩnh viễn Trang a' }))
    expect(props.onHardDelete).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Chắc chắn xoá vĩnh viễn Trang a' }))
    expect(props.onHardDelete).toHaveBeenCalledWith('a')
  })

  it('Khôi phục trả focus về dialog (không rơi về body) để Esc lần sau vẫn đóng được modal', async () => {
    // Trong app thật, bấm Khôi phục làm dòng đó unmount khỏi <ul> — nếu
    // không chủ động trả focus về dialog, trình duyệt để focus rơi về
    // <body>, và Esc gõ tiếp theo không bubble tới onKeyDown của dialog
    // (dialog không phải tổ tiên của body) nên modal kẹt không đóng được.
    const user = userEvent.setup()
    const props = baseProps([meta('a')])
    render(
      <Tooltip.Provider delayDuration={0}>
        <TrashModal {...props} />
      </Tooltip.Provider>,
    )
    await user.click(screen.getByRole('button', { name: 'Khôi phục Trang a' }))
    expect(screen.getByRole('dialog', { name: 'Thùng rác' })).toHaveFocus()
  })

  it('Chắc chắn xoá vĩnh viễn trả focus về dialog (không rơi về body)', async () => {
    const user = userEvent.setup()
    const props = baseProps([meta('a')])
    render(
      <Tooltip.Provider delayDuration={0}>
        <TrashModal {...props} />
      </Tooltip.Provider>,
    )
    await user.click(screen.getByRole('button', { name: 'Xoá vĩnh viễn Trang a' }))
    await user.click(screen.getByRole('button', { name: 'Chắc chắn xoá vĩnh viễn Trang a' }))
    expect(screen.getByRole('dialog', { name: 'Thùng rác' })).toHaveFocus()
  })

  it('đóng rồi mở lại modal khi đang ở trạng thái xác nhận xoá: quay về "Xoá vĩnh viễn" ban đầu, không kẹt "Chắc chắn xoá?" (TrashModal.tsx:38)', async () => {
    // Bẫy: `open` giờ luôn mounted (Dialog root không còn conditional-mount),
    // effect `if (!open) setConfirmingId(null)` (dòng 38) là nơi DUY NHẤT dọn
    // trạng thái xác nhận 2 bước — chưa test nào toggle `open` nên effect này
    // có thể gãy âm thầm mà cả suite vẫn xanh.
    const user = userEvent.setup()
    const props = baseProps([meta('a')])
    const { rerender } = render(
      <Tooltip.Provider delayDuration={0}>
        <TrashModal {...props} />
      </Tooltip.Provider>,
    )
    await user.click(screen.getByRole('button', { name: 'Xoá vĩnh viễn Trang a' }))
    expect(screen.getByRole('button', { name: 'Chắc chắn xoá vĩnh viễn Trang a' })).toBeInTheDocument()

    rerender(
      <Tooltip.Provider delayDuration={0}>
        <TrashModal {...props} open={false} />
      </Tooltip.Provider>,
    )
    rerender(
      <Tooltip.Provider delayDuration={0}>
        <TrashModal {...props} open={true} />
      </Tooltip.Provider>,
    )

    expect(screen.queryByRole('button', { name: 'Chắc chắn xoá vĩnh viễn Trang a' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Xoá vĩnh viễn Trang a' })).toBeInTheDocument()
  })

  it('thùng rác rỗng hiện thông điệp trống, Esc gọi onClose', async () => {
    const user = userEvent.setup()
    const props = baseProps([])
    render(
      <Tooltip.Provider delayDuration={0}>
        <TrashModal {...props} />
      </Tooltip.Provider>,
    )
    expect(screen.getByText('Thùng rác trống')).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(props.onClose).toHaveBeenCalled()
  })
})
