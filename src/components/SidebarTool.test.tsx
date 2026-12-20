import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import * as Tooltip from '@radix-ui/react-tooltip'
import SidebarTool from './SidebarTool'

// WHY: các khu Dữ liệu/Sync chuyển từ footer luôn-hiện sang popover — nếu
// popover không mở/đóng đúng thì toàn bộ xuất/nhập dữ liệu KHÔNG THỂ truy cập
// được nữa (nặng hơn nhiều so với thời còn là footer).
describe('SidebarTool', () => {
  function renderTool() {
    return render(
      <Tooltip.Provider delayDuration={0}>
        <div>
          <SidebarTool icon="⇅" label="Dữ liệu" testid="tool-data">
            <button type="button">Xuất</button>
          </SidebarTool>
          <button type="button">Bên ngoài</button>
        </div>
      </Tooltip.Provider>,
    )
  }

  it('mặc định đóng; bấm icon mở popover, bấm lần nữa đóng', async () => {
    const user = userEvent.setup()
    renderTool()
    expect(screen.queryByRole('group', { name: 'Dữ liệu' })).toBeNull()
    await user.click(screen.getByTestId('tool-data'))
    expect(screen.getByRole('group', { name: 'Dữ liệu' })).toBeInTheDocument()
    expect(screen.getByTestId('tool-data')).toHaveAttribute('aria-expanded', 'true')
    await user.click(screen.getByTestId('tool-data'))
    expect(screen.queryByRole('group', { name: 'Dữ liệu' })).toBeNull()
  })

  it('click bên ngoài đóng; click bên trong KHÔNG đóng', async () => {
    const user = userEvent.setup()
    renderTool()
    await user.click(screen.getByTestId('tool-data'))
    await user.click(screen.getByRole('button', { name: 'Xuất' }))
    expect(screen.getByRole('group', { name: 'Dữ liệu' })).toBeInTheDocument()
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Bên ngoài' }))
    expect(screen.queryByRole('group', { name: 'Dữ liệu' })).toBeNull()
  })

  it('Escape đóng popover', async () => {
    const user = userEvent.setup()
    renderTool()
    await user.click(screen.getByTestId('tool-data'))
    fireEvent.keyDown(screen.getByRole('group', { name: 'Dữ liệu' }), { key: 'Escape' })
    expect(screen.queryByRole('group', { name: 'Dữ liệu' })).toBeNull()
  })

  // WHY: `status` là kênh DUY NHẤT lộ trạng thái đồng bộ ra accessibility tree
  // (icon con SyncStatusDot tự aria-hidden — xem ConnectionIndicator.tsx) —
  // App.tsx truyền `status={syncStatusLabel}` cho nút "Đồng bộ". Chưa test nào
  // khoá hành vi ghép chuỗi này nên có thể gãy âm thầm mà suite vẫn xanh.
  it('không truyền status: Tip + aria-label chỉ là label trần', async () => {
    const user = userEvent.setup()
    renderTool()
    expect(screen.getByTestId('tool-data')).toHaveAttribute('aria-label', 'Dữ liệu')
    await user.click(screen.getByTestId('tool-data'))
    expect(screen.getByRole('group', { name: 'Dữ liệu' })).toBeInTheDocument()
  })

  it('có status (nhãn thật của trạng thái đồng bộ): aria-label ghép "label — status"', () => {
    render(
      <Tooltip.Provider delayDuration={0}>
        <SidebarTool
          icon="☁"
          label="Đồng bộ"
          status="Mất kết nối — vẫn lưu trên máy"
          testid="tool-sync"
        >
          <span>nội dung</span>
        </SidebarTool>
      </Tooltip.Provider>,
    )
    expect(screen.getByTestId('tool-sync')).toHaveAttribute(
      'aria-label',
      'Đồng bộ — Mất kết nối — vẫn lưu trên máy',
    )
  })
})
