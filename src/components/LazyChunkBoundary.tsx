import { Component, type ErrorInfo, type ReactNode } from 'react'
import { t } from '../i18n/dich'

interface LazyChunkBoundaryProps {
  children: ReactNode
  /** Cụm danh từ đã dịch của khối, đưa vào câu báo lỗi. Ví dụ: 'trình soạn thảo' / 'the editor'. */
  label: string
  testid: string
}

interface LazyChunkBoundaryState {
  failed: boolean
}

/**
 * Chốt chặn cho các khối tải lười (`React.lazy`). `<Suspense>` chỉ CHỜ chunk,
 * nó không bắt lỗi: khi `import()` động reject — deploy đổi hash chunk trong
 * lúc tab đang mở, mạng chập chờn — lỗi trôi thẳng lên ErrorBoundary gốc và
 * hạ toàn bộ cây React. Mất cả sidebar lẫn những banner vốn là đường thoát dữ
 * liệu, chỉ vì một khối phụ không tải được.
 *
 * KHÔNG gộp vào ErrorBoundary gốc: cái đó là màn hình cuối phiên (chỉ thoát
 * bằng reload) và cố ý không phụ thuộc module nào của app. Cái này ngược lại —
 * hỏng cục bộ, phần còn lại vẫn dùng được.
 */
class LazyChunkBoundary extends Component<LazyChunkBoundaryProps, LazyChunkBoundaryState> {
  state: LazyChunkBoundaryState = { failed: false }

  static getDerivedStateFromError(): LazyChunkBoundaryState {
    return { failed: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`[LazyChunkBoundary] Could not load ${this.props.label}.`, error, info.componentStack)
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div role="alert" data-testid={this.props.testid} className="lazy-chunk-failed">
        <span>{t('congKhai.khungTai.khongTai', { nhan: this.props.label })}</span>
        <button type="button" onClick={() => window.location.reload()}>
          {t('congKhai.khungTai.taiLaiTrang')}
        </button>
      </div>
    )
  }
}

export default LazyChunkBoundary
