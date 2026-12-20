import { Component, type ErrorInfo, type ReactNode } from 'react'
import { collectRescueBundle } from '../collab/rescue'
import { ngonNguHienTai } from '../i18n/dich'
import { CHU_MAN_CUU } from '../i18n/nhanCoDinh'
import type { NgonNgu } from '../i18n/kieu'
import type { ChuManCuu } from '../i18n/nhanCoDinh'

interface ErrorBoundaryProps {
  children: ReactNode
  /** Ngôn ngữ đã chọn của người dùng, khi catalog nạp hỏng nên `ngonNguHienTai()` không còn đáng tin. */
  lang?: NgonNgu
}

type RescueState = 'idle' | 'working' | 'done' | 'empty' | 'error'

interface ErrorBoundaryState {
  error: Error | null
  rescue: RescueState
  rescuedDocs: number
}

/**
 * Tải chuỗi xuống thành file — BẢN NỘI BỘ, cố ý không dùng `utils/downloadBlob`
 * (xem ghi chú ở chính file đó). Đường thoát dữ liệu cuối cùng của người dùng
 * không nên phụ thuộc thêm module app nào ngoài thứ bắt buộc.
 */
function download(filename: string, content: string): void {
  const anchor = document.createElement('a')
  let blobUrl: string | null = null
  if (typeof URL.createObjectURL === 'function') {
    blobUrl = URL.createObjectURL(new Blob([content], { type: 'application/json' }))
    anchor.href = blobUrl
  } else {
    anchor.href = `data:application/json;charset=utf-8,${encodeURIComponent(content)}`
  }
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  if (blobUrl !== null) {
    // Không revoke ngay: một số trình duyệt hủy download nếu URL chết trước khi
    // bắt đầu ghi.
    const url = blobUrl
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }
}

class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null, rescue: 'idle', rescuedDocs: 0 }

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[app] Uncaught error — showing the recovery screen.', error, info.componentStack)
  }

  // `collectRescueBundle` import TĨNH, khác kỷ luật import động ở phần còn lại
  // của app: tới được màn hình này nghĩa là app đã hỏng, và một chunk phải tải
  // thêm qua mạng đúng là thứ có thể hỏng nốt (hoặc máy đang offline — kịch bản
  // mà nút này CẦN hoạt động nhất). Module nằm sẵn trong bộ nhớ là điều kiện để
  // nút còn dùng được. Chi phí bundle không đáng kể: yjs đã có trong entry.
  private handleRescue = (): void => {
    this.setState({ rescue: 'working' })
    void collectRescueBundle()
      .then((bundle) => {
        if (bundle.docs.length === 0) {
          this.setState({ rescue: 'empty', rescuedDocs: 0 })
          return
        }
        const stamp = bundle.exportedAt.replace(/[:.]/g, '-')
        download(`notionray-cuu-du-lieu-${stamp}.json`, JSON.stringify(bundle, null, 2))
        this.setState({ rescue: 'done', rescuedDocs: bundle.docs.length })
      })
      .catch((error: unknown) => {
        console.error('[app] Could not rescue data from IndexedDB.', error)
        this.setState({ rescue: 'error' })
      })
  }

  private renderRescueStatus(chu: ChuManCuu): ReactNode {
    switch (this.state.rescue) {
      case 'working':
        return <p data-testid="rescue-status">{chu.dangGom}</p>
      case 'done':
        return (
          <p data-testid="rescue-status">{chu.daTai(this.state.rescuedDocs)}</p>
        )
      case 'empty':
        return (
          <p data-testid="rescue-status">{chu.rong}</p>
        )
      case 'error':
        return (
          <p data-testid="rescue-status">{chu.loi}</p>
        )
      default:
        return null
    }
  }

  render(): ReactNode {
    if (this.state.error === null) {
      return this.props.children
    }
    const chu = CHU_MAN_CUU[this.props.lang ?? ngonNguHienTai()]
    return (
      <div role="alert" data-testid="error-boundary-fallback" className="error-boundary-fallback">
        <h1>{chu.tieuDe}</h1>
        <p>{chu.matDuLieu}</p>
        <p>{chu.offline}</p>
        <button type="button" onClick={() => window.location.reload()}>
          {chu.taiLai}
        </button>
        <button
          type="button"
          data-testid="rescue-download-button"
          onClick={this.handleRescue}
          disabled={this.state.rescue === 'working'}
        >
          {chu.cuuDuLieu}
        </button>
        {this.renderRescueStatus(chu)}
      </div>
    )
  }
}

export default ErrorBoundary
