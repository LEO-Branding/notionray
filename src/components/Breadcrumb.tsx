import { Fragment } from 'react'
import type { PageMeta } from '../collab/workspace'
import { t } from '../i18n/dich'

interface BreadcrumbProps {
  /** Chuỗi tổ tiên gốc→cha (getAncestors) + trang hiện tại là phần tử CUỐI. */
  trail: readonly PageMeta[]
  onSelectPage: (pageId: string) => void
}

const ELLIPSIS = Symbol('ellipsis')

export default function Breadcrumb({ trail, onSelectPage }: BreadcrumbProps) {
  // <= 1 chứ không phải === 0: trail luôn kèm trang hiện tại ở cuối, nên trang
  // KHÔNG có cha cho trail đúng 1 phần tử — lúc đó breadcrumb chỉ là bản sao
  // tĩnh của tiêu đề H1 bên dưới (mục cuối không phải link), không có gì để
  // điều hướng. Từ 2 phần tử trở lên mới có tổ tiên bấm được.
  if (trail.length <= 1) return null
  // Rút gọn giữa khi sâu: giữ gốc + 2 cấp cuối — độ sâu cây không
  // giới hạn về dữ liệu, UI tự lo phần hiển thị.
  const items: (PageMeta | typeof ELLIPSIS)[] =
    trail.length > 4 ? [trail[0], ELLIPSIS, ...trail.slice(-2)] : [...trail]
  const last = items[items.length - 1]
  return (
    <nav className="breadcrumb" aria-label={t('khung.sidebar.duongDan')} data-testid="breadcrumb">
      {items.map((item, i) => (
        <Fragment key={item === ELLIPSIS ? 'ellipsis' : item.id}>
          {i > 0 && <span className="breadcrumb-sep" aria-hidden="true">/</span>}
          {item === ELLIPSIS ? (
            <span className="breadcrumb-ellipsis">…</span>
          ) : item === last ? (
            <span className="breadcrumb-current" aria-current="page">
              {item.icon !== undefined && <span className="page-icon">{item.icon}</span>}
              {item.title}
            </span>
          ) : (
            <button type="button" className="breadcrumb-link" onClick={() => onSelectPage(item.id)}>
              {item.icon !== undefined && <span className="page-icon">{item.icon}</span>}
              {item.title}
            </button>
          )}
        </Fragment>
      ))}
    </nav>
  )
}
