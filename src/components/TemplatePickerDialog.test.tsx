import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import TemplatePickerDialog from './TemplatePickerDialog'
import { TEMPLATES } from '../templates/registry'
import { clearPendingTemplate, setPendingTemplate, takePendingTemplate } from '../blocknote/templatePending'

describe('TemplatePickerDialog', () => {
  it('đóng thì không hiện gì', () => {
    render(<TemplatePickerDialog open={false} onOpenChange={vi.fn()} onPick={vi.fn()} />)
    expect(screen.queryByTestId('template-picker')).not.toBeInTheDocument()
  })

  it('mở thì liệt kê đủ mọi template kèm mô tả', () => {
    render(<TemplatePickerDialog open onOpenChange={vi.fn()} onPick={vi.fn()} />)
    for (const template of TEMPLATES) {
      expect(screen.getByText(template.name)).toBeInTheDocument()
      expect(screen.getByText(template.description)).toBeInTheDocument()
    }
  })

  it('chọn một mẫu gọi onPick với đúng id rồi đóng dialog', async () => {
    const user = userEvent.setup()
    const onPick = vi.fn()
    const onOpenChange = vi.fn()
    render(<TemplatePickerDialog open onOpenChange={onOpenChange} onPick={onPick} />)

    await user.click(screen.getByTestId('template-option-bao-gia'))

    expect(onPick).toHaveBeenCalledWith('bao-gia')
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('bấm Esc đóng dialog', async () => {
    const user = userEvent.setup()
    const onOpenChange = vi.fn()
    render(<TemplatePickerDialog open onOpenChange={onOpenChange} onPick={vi.fn()} />)

    await user.keyboard('{Escape}')

    expect(onOpenChange).toHaveBeenCalledWith(false)
  })
})

describe('luồng tạo trang từ mẫu', () => {
  it('đặt pending rồi tiêu thụ đúng một lần cho đúng trang', () => {
    clearPendingTemplate()
    setPendingTemplate('trang-moi', 'tien-do')

    expect(takePendingTemplate('trang-khac')).toBeNull()
    expect(takePendingTemplate('trang-moi')).toBe('tien-do')
    expect(takePendingTemplate('trang-moi')).toBeNull()
  })
})
