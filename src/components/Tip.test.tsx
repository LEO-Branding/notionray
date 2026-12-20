import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as Tooltip from '@radix-ui/react-tooltip'
import Tip from './Tip'

function boc(ui: React.ReactElement) {
  return render(<Tooltip.Provider delayDuration={0}>{ui}</Tooltip.Provider>)
}

describe('Tip', () => {
  it('render trigger bình thường, chưa hover thì không có tooltip', () => {
    boc(
      <Tip label="Tìm kiếm" shortcut="Ctrl+K">
        <button type="button">nút</button>
      </Tip>,
    )
    expect(screen.getByRole('button', { name: 'nút' })).toBeInTheDocument()
    expect(document.querySelector('.tooltip')).toBeNull()
  })

  it('focus vào trigger thì hiện label + phím tắt trong <kbd>', async () => {
    boc(
      <Tip label="Tìm kiếm" shortcut="Ctrl+K">
        <button type="button">nút</button>
      </Tip>,
    )
    screen.getByRole('button', { name: 'nút' }).focus()
    // Matcher REGEX bắt buộc: Radix render "Tìm kiếm" + <kbd>Ctrl+K</kbd> cùng
    // phần tử nên textContent là "Tìm kiếmCtrl+K" — matcher chuỗi bằng-đúng
    // của testing-library sẽ không khớp phần tử nào.
    const tip = await screen.findAllByText(/Tìm kiếm/)
    expect(tip.length).toBeGreaterThan(0)
    expect(document.querySelector('.tooltip-kbd')?.textContent).toBe('Ctrl+K')
  })
})
