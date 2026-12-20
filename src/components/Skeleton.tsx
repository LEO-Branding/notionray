import type { CSSProperties, ReactNode } from 'react'
import { t } from '../i18n/dich'

interface SkeletonProps {
  className?: string
  width?: string
  height?: string
  radius?: string
}

/**
 * Một thanh skeleton. Cố ý KHÔNG mang ngữ nghĩa: nhãn cho trình đọc màn hình
 * nằm ở preset bọc ngoài, còn từng thanh chỉ là hình khối trang trí.
 */
export function Skeleton({ className, width, height, radius }: SkeletonProps) {
  const style: CSSProperties = { width, height, borderRadius: radius }
  return (
    <span
      className={className === undefined ? 'skeleton' : `skeleton ${className}`}
      style={style}
      aria-hidden="true"
    />
  )
}

/**
 * Khung chung của mọi preset. `role="status"` + nhãn là phần BẮT BUỘC: nó thay
 * cho câu chữ "Đang tải…" mà skeleton vừa xoá khỏi màn hình.
 */
function SkeletonRoot({ testid, children }: { testid?: string; children: ReactNode }) {
  return (
    <div className="skeleton-root" role="status" data-testid={testid}>
      {/* Text node thật thay aria-label: live region role=status đọc nội dung
          con, không đọc thuộc tính — aria-label ở đây từng là lời hứa suông. */}
      <span className="sr-only">{t('congKhai.khungTai.dangTai')}</span>
      {children}
    </div>
  )
}

/** Vùng soạn thảo: khối tiêu đề + 5 dòng dài lệch nhau, tách hai cụm. */
export function EditorSkeleton({ testid }: { testid?: string }) {
  return (
    <SkeletonRoot testid={testid}>
      <Skeleton className="skeleton-title" width="62%" height="30px" radius="var(--radius-2)" />
      <div className="skeleton-lines">
        <Skeleton width="96%" height="13px" />
        <Skeleton width="88%" height="13px" />
        <Skeleton width="93%" height="13px" />
      </div>
      <div className="skeleton-lines">
        <Skeleton width="71%" height="13px" />
        <Skeleton width="45%" height="13px" />
      </div>
    </SkeletonRoot>
  )
}

/** Danh sách kết quả tìm kiếm: mỗi hàng một ô icon vuông + một dòng chữ. */
export function SearchResultsSkeleton({ rows = 3, testid }: { rows?: number; testid?: string }) {
  const beRong = ['62%', '47%', '71%']
  return (
    <SkeletonRoot testid={testid}>
      {Array.from({ length: rows }, (_, i) => (
        <div className="skeleton-row" key={i}>
          <Skeleton width="18px" height="18px" radius="var(--radius-1)" />
          <Skeleton width={beRong[i % beRong.length]} height="13px" />
        </div>
      ))}
    </SkeletonRoot>
  )
}

/**
 * Biểu đồ / sơ đồ: MỘT khối chữ nhật, không phải dòng chữ. Chart và mermaid
 * nằm lọt trong dòng văn bản — skeleton hình dòng ở đó đọc như đoạn văn hỏng.
 */
export function BlockSkeleton({ testid }: { testid?: string }) {
  return (
    <SkeletonRoot testid={testid}>
      <Skeleton className="skeleton-block" radius="var(--radius-2)" />
    </SkeletonRoot>
  )
}

/** Nạp workspace: chưa biết gì về nội dung nên chỉ gợi khung tiêu đề + 3 dòng. */
export function BootSkeleton({ testid }: { testid?: string }) {
  return (
    <SkeletonRoot testid={testid}>
      <Skeleton className="skeleton-title" width="42%" height="26px" radius="var(--radius-2)" />
      <div className="skeleton-lines">
        <Skeleton width="90%" height="13px" />
        <Skeleton width="80%" height="13px" />
        <Skeleton width="58%" height="13px" />
      </div>
    </SkeletonRoot>
  )
}
