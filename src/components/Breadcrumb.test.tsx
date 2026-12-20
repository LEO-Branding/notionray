import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { PageMeta } from '../collab/workspace'
import Breadcrumb from './Breadcrumb'

const meta = (id: string, icon?: string): PageMeta =>
  ({ id, title: `Trang ${id}`, order: 0, createdAt: 'x', ...(icon !== undefined ? { icon } : {}) })

describe('Breadcrumb', () => {
  it('mục cuối là trang hiện tại (không phải nút), mục trước bấm được để nhảy', async () => {
    const user = userEvent.setup()
    const onSelectPage = vi.fn()
    render(<Breadcrumb trail={[meta('a'), meta('b')]} onSelectPage={onSelectPage} />)
    await user.click(screen.getByRole('button', { name: 'Trang a' }))
    expect(onSelectPage).toHaveBeenCalledWith('a')
    expect(screen.getByText('Trang b')).not.toHaveRole('button')
  })

  it('trail dài hơn 4 rút gọn thành đầu + … + 2 cuối', () => {
    render(
      <Breadcrumb trail={[meta('a'), meta('b'), meta('c'), meta('d'), meta('e')]} onSelectPage={vi.fn()} />,
    )
    expect(screen.getByText('Trang a')).toBeInTheDocument()
    expect(screen.getByText('…')).toBeInTheDocument()
    expect(screen.queryByText('Trang b')).toBeNull()
    expect(screen.queryByText('Trang c')).toBeNull()
    expect(screen.getByText('Trang d')).toBeInTheDocument()
    expect(screen.getByText('Trang e')).toBeInTheDocument()
  })

  it('hiện icon của từng mục khi có', () => {
    render(<Breadcrumb trail={[meta('a', '📚'), meta('b')]} onSelectPage={vi.fn()} />)
    expect(screen.getByText('📚')).toBeInTheDocument()
  })

  it('trail rỗng không render gì', () => {
    const { container } = render(<Breadcrumb trail={[]} onSelectPage={vi.fn()} />)
    expect(container).toBeEmptyDOMElement()
  })

  // WHY: trail LUÔN kèm trang hiện tại ở cuối (App.tsx dựng
  // [...getAncestors, activeMeta]). Trang gốc ⇒ trail 1 phần tử ⇒ breadcrumb
  // chỉ lặp lại icon+tên của tiêu đề H1 ngay bên dưới, không có link nào.
  it('trail chỉ có trang hiện tại (trang gốc) → không render gì', () => {
    const { container } = render(<Breadcrumb trail={[meta('a', '🎨')]} onSelectPage={vi.fn()} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('trail 2 phần tử vẫn render đủ, mục cha bấm được', async () => {
    const user = userEvent.setup()
    const onSelectPage = vi.fn()
    render(<Breadcrumb trail={[meta('cha'), meta('con')]} onSelectPage={onSelectPage} />)
    expect(screen.getByTestId('breadcrumb')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Trang cha' }))
    expect(onSelectPage).toHaveBeenCalledWith('cha')
  })
})
