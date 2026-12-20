import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import EmptyState from './EmptyState'
import { ArtEmptyTrash, ArtNoPages, ArtNoResults } from './emptyStateArt'

describe('EmptyState', () => {
  it('render tiêu đề, mô tả và hành động', () => {
    const onClick = vi.fn()
    render(
      <EmptyState
        art={<ArtNoPages />}
        title="Chưa có trang nào"
        description="Tạo trang mới để bắt đầu."
        action={<button type="button" onClick={onClick}>+ Trang mới</button>}
      />,
    )
    expect(screen.getByText('Chưa có trang nào')).not.toBeNull()
    expect(screen.getByText('Tạo trang mới để bắt đầu.')).not.toBeNull()
    screen.getByRole('button', { name: '+ Trang mới' }).click()
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('bỏ được mô tả và hành động', () => {
    const { container } = render(<EmptyState art={<ArtEmptyTrash />} title="Thùng rác trống" />)
    expect(screen.getByText('Thùng rác trống')).not.toBeNull()
    expect(container.querySelector('button')).toBeNull()
  })

  it('size sm gắn modifier class', () => {
    const { container } = render(<EmptyState art={<ArtNoResults />} title="X" size="sm" />)
    expect(container.querySelector('.empty-state.is-sm')).not.toBeNull()
  })
})

// WHY: minh hoạ là trang trí thuần — nghĩa nằm ở chữ bên dưới. SVG lọt vào cây
// a11y sẽ đọc thành rác cho người dùng trình đọc màn hình.
describe.each([
  ['ArtNoPages', ArtNoPages],
  ['ArtEmptyTrash', ArtEmptyTrash],
  ['ArtNoResults', ArtNoResults],
])('%s', (_name, Art) => {
  it('svg ẩn khỏi trình đọc màn hình và không nhận tiêu điểm', () => {
    const { container } = render(<Art />)
    const svg = container.querySelector('svg') as SVGElement
    expect(svg).not.toBeNull()
    expect(svg.getAttribute('aria-hidden')).toBe('true')
    expect(svg.getAttribute('focusable')).toBe('false')
  })
})
