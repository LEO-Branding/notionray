import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import {
  BlockSkeleton,
  BootSkeleton,
  EditorSkeleton,
  SearchResultsSkeleton,
  Skeleton,
} from './Skeleton'

describe('Skeleton — nguyên thuỷ', () => {
  it('nhận kích thước qua props và luôn ẩn khỏi trình đọc màn hình', () => {
    const { container } = render(<Skeleton width="50%" height="12px" />)
    const bar = container.querySelector('.skeleton') as HTMLElement
    expect(bar).not.toBeNull()
    expect(bar.getAttribute('aria-hidden')).toBe('true')
    expect(bar.style.width).toBe('50%')
    expect(bar.style.height).toBe('12px')
  })

  it('ghép thêm className mà không mất class .skeleton', () => {
    const { container } = render(<Skeleton className="skeleton-block" />)
    const bar = container.querySelector('.skeleton') as HTMLElement
    expect(bar.classList.contains('skeleton-block')).toBe(true)
  })
})

// WHY khoá a11y: trước Lớp 2 mỗi chỗ loading là một câu chữ, trình đọc màn hình
// đọc được. Thay bằng khối rỗng là MẤT thông tin đó nếu quên nhãn — hồi quy im
// lặng, không ai thấy trên màn hình.
// Kiểu tường minh: describe.each suy ra union của 4 kiểu component khác nhau
// và TypeScript từ chối gọi `<Preset testid=… />` trên union đó.
const PRESETS: Array<[string, (p: { testid?: string }) => JSX.Element, number]> = [
  ['EditorSkeleton', EditorSkeleton, 6],
  ['SearchResultsSkeleton', SearchResultsSkeleton, 6],
  ['BlockSkeleton', BlockSkeleton, 1],
  ['BootSkeleton', BootSkeleton, 4],
]

describe.each(PRESETS)('%s — preset', (_name, Preset, soThanh) => {
  it('gốc có role=status và chữ "Đang tải…" TỒN TẠI THẬT trong DOM (sr-only)', () => {
    render(<Preset />)
    const root = screen.getByRole('status')
    // aria-label trên role=status KHÔNG được đọc ổn định — live
    // region đọc PHẦN TỬ CON thay đổi, không đọc thuộc tính. Chữ phải là text
    // node thật, ẩn thị giác bằng .sr-only.
    expect(root).toHaveTextContent('Đang tải…')
    expect(root.querySelector('.sr-only')).not.toBeNull()
    expect(root.getAttribute('aria-label')).toBeNull()
  })

  it('render đúng số thanh skeleton', () => {
    const { container } = render(<Preset />)
    expect(container.querySelectorAll('.skeleton').length).toBe(soThanh)
  })

  it('gắn được data-testid để test cũ còn bám được', () => {
    render(<Preset testid="cho-nay-dang-tai" />)
    expect(screen.getByTestId('cho-nay-dang-tai')).not.toBeNull()
  })
})

describe('SearchResultsSkeleton — số hàng đổi được', () => {
  it('rows=2 cho 4 thanh (mỗi hàng 1 ô vuông + 1 dòng)', () => {
    const { container } = render(<SearchResultsSkeleton rows={2} />)
    expect(container.querySelectorAll('.skeleton').length).toBe(4)
  })
})
