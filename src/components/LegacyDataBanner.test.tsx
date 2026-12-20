import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import LegacyDataBanner from './LegacyDataBanner'

describe('LegacyDataBanner', () => {
  it('hiện cảnh báo + 2 nút; Chuyển ngay gọi onMigrate, Bỏ qua gọi onDismiss', async () => {
    const user = userEvent.setup()
    const onMigrate = vi.fn()
    const onDismiss = vi.fn()
    render(<LegacyDataBanner onMigrate={onMigrate} onDismiss={onDismiss} busy={false} />)
    expect(screen.getByRole('status')).toHaveTextContent('dữ liệu cũ chưa được chuyển')
    await user.click(screen.getByRole('button', { name: 'Chuyển ngay' }))
    expect(onMigrate).toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Bỏ qua' }))
    expect(onDismiss).toHaveBeenCalled()
  })

  it('busy: nút Chuyển ngay disabled, hiện "Đang chuyển…"', () => {
    render(<LegacyDataBanner onMigrate={vi.fn()} onDismiss={vi.fn()} busy={true} />)
    expect(screen.getByRole('button', { name: 'Đang chuyển…' })).toBeDisabled()
  })
})
