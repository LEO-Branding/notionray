import type { ReactNode } from 'react'

interface EmptyStateProps {
  /** Minh hoạ SVG — trang trí thuần, nghĩa nằm ở `title`/`description`. */
  art: ReactNode
  title: string
  description?: string
  /** Nút CTA. Bỏ trống khi trạng thái rỗng không có hành động nào hợp lý. */
  action?: ReactNode
  /** 'lg' cho ca chiếm cả vùng nội dung, 'sm' cho ca nằm trong modal. */
  size?: 'lg' | 'sm'
}

function EmptyState({ art, title, description, action, size = 'lg' }: EmptyStateProps) {
  return (
    <div className={size === 'sm' ? 'empty-state is-sm' : 'empty-state'}>
      {art}
      <p className="empty-state-title">{title}</p>
      {description !== undefined && <p className="empty-state-desc">{description}</p>}
      {action}
    </div>
  )
}

export default EmptyState
