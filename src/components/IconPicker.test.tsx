import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, type RenderResult } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import * as Tooltip from '@radix-ui/react-tooltip'
import IconPicker from './IconPicker'

// Tip (Lớp 3) bọc trigger của IconPicker bằng Radix Tooltip — Tooltip.Root
// ngoài Tooltip.Provider ném lỗi ngay khi mount, nên mọi render/rerender ở
// đây đều phải nằm trong Provider (delayDuration=0: test không cần chờ mở).
function renderPicker(props: React.ComponentProps<typeof IconPicker>): RenderResult {
  return render(
    <Tooltip.Provider delayDuration={0}>
      <IconPicker {...props} />
    </Tooltip.Provider>,
  )
}

function rerenderPicker(rerender: RenderResult['rerender'], props: React.ComponentProps<typeof IconPicker>) {
  rerender(
    <Tooltip.Provider delayDuration={0}>
      <IconPicker {...props} />
    </Tooltip.Provider>,
  )
}

describe('IconPicker', () => {
  it('nút hiện icon hiện tại, hoặc 📄 mờ khi chưa có', () => {
    const { rerender } = renderPicker({ icon: undefined, onSetIcon: vi.fn() })
    expect(screen.getByRole('button', { name: 'Chọn icon cho trang' })).toHaveTextContent('📄')
    rerenderPicker(rerender, { icon: '🚀', onSetIcon: vi.fn() })
    expect(screen.getByRole('button', { name: 'Chọn icon cho trang' })).toHaveTextContent('🚀')
  })

  it('mở popover, bấm một emoji trong lưới gọi onSetIcon và đóng popover', async () => {
    const user = userEvent.setup()
    const onSetIcon = vi.fn()
    renderPicker({ icon: undefined, onSetIcon })
    await user.click(screen.getByRole('button', { name: 'Chọn icon cho trang' }))
    await user.click(screen.getByRole('button', { name: 'Chọn 🚀' }))
    expect(onSetIcon).toHaveBeenCalledWith('🚀')
    expect(screen.queryByTestId('icon-picker-popover')).toBeNull()
  })

  it('nhập emoji tự do rồi Enter gọi onSetIcon với chuỗi đã cắt 8 ký tự', async () => {
    const user = userEvent.setup()
    const onSetIcon = vi.fn()
    renderPicker({ icon: undefined, onSetIcon })
    await user.click(screen.getByRole('button', { name: 'Chọn icon cho trang' }))
    await user.type(screen.getByPlaceholderText('Dán emoji…'), '🧑‍🚀{Enter}')
    expect(onSetIcon).toHaveBeenCalledWith('🧑‍🚀')
  })

  it('paste emoji ghép nhiều ZWJ (>8 code unit, 1 grapheme) giữ NGUYÊN VẸN, không cắt vỡ surrogate', async () => {
    const onSetIcon = vi.fn()
    renderPicker({ icon: undefined, onSetIcon })
    await userEvent.click(screen.getByRole('button', { name: 'Chọn icon cho trang' }))
    const familyEmoji = '👨🏽‍👩🏾‍👧🏻‍👦🏿'
    const input = screen.getByPlaceholderText('Dán emoji…')
    // fireEvent.change thay vì user.type từng ký tự: chuỗi ZWJ dài mô phỏng
    // đúng hành vi PASTE (một lần dán trọn cụm), không phải gõ rời từng
    // code point — cùng cách người dùng thực tế đưa emoji ghép vào ô này.
    fireEvent.change(input, { target: { value: familyEmoji } })
    fireEvent.keyDown(input, { key: 'Enter' })
    // So khớp NGUYÊN VĂN — bằng chứng trực tiếp chuỗi không bị cắt vỡ (một
    // lone surrogate ở giữa/cuối chuỗi sẽ làm chuỗi khác `familyEmoji`).
    expect(onSetIcon).toHaveBeenCalledWith(familyEmoji)
  })

  it('paste 10 emoji đơn cắt còn đúng 8 emoji (8 grapheme)', async () => {
    const onSetIcon = vi.fn()
    renderPicker({ icon: undefined, onSetIcon })
    await userEvent.click(screen.getByRole('button', { name: 'Chọn icon cho trang' }))
    const tenEmoji = '😀😁😂😃😄😅😆😇😈😉'
    const input = screen.getByPlaceholderText('Dán emoji…')
    fireEvent.change(input, { target: { value: tenEmoji } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onSetIcon).toHaveBeenCalledWith('😀😁😂😃😄😅😆😇')
  })

  it('Escape đóng popover (bẫy bàn phím)', async () => {
    const user = userEvent.setup()
    renderPicker({ icon: undefined, onSetIcon: vi.fn() })
    await user.click(screen.getByRole('button', { name: 'Chọn icon cho trang' }))
    expect(screen.getByTestId('icon-picker-popover')).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.queryByTestId('icon-picker-popover')).toBeNull()
  })

  it('nút Gỡ icon gọi onSetIcon(null)', async () => {
    const user = userEvent.setup()
    const onSetIcon = vi.fn()
    renderPicker({ icon: '🚀', onSetIcon })
    await user.click(screen.getByRole('button', { name: 'Chọn icon cho trang' }))
    await user.click(screen.getByRole('button', { name: 'Gỡ icon' }))
    expect(onSetIcon).toHaveBeenCalledWith(null)
  })
})
