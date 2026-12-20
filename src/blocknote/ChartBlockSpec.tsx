import { lazy, Suspense, useState, type KeyboardEvent } from 'react'
import type { ReactCustomBlockRenderProps } from '@blocknote/react'
import type { ChartBlockConfig } from './schema'
import { CHART_PLACEHOLDER_EXAMPLE } from './chartPlaceholder'
import LazyChunkBoundary from '../components/LazyChunkBoundary'
import { BlockSkeleton } from '../components/Skeleton'
import { t } from '../i18n/dich'

// React.lazy đẩy chart.js + react-chartjs-2 (+ ChartJS.register trong module đó)
// ra chunk riêng — entry không còn phải tải core Chart.js. Xem ghi chú cùng chỗ
// trong `MermaidBlockSpec.tsx`: side-effect `register(...)` chạy khi chunk nạp
// lần đầu, TRƯỚC render đầu tiên của ChartBlock, y hệt pattern của block mermaid.
const ChartBlock = lazy(() => import('../components/ChartBlock'))

export function ChartBlockSpec(props: ReactCustomBlockRenderProps<ChartBlockConfig>) {
  const { block, editor } = props
  const [isEditing, setIsEditing] = useState(false)
  // Xem ghi chú cùng chỗ trong `MermaidBlockSpec.tsx`: `props.source` đến từ dữ
  // liệu chưa kiểm chứng nên phải ép về string trước khi dùng.
  const source = String(block.props.source ?? '')

  const commit = (value: string) => {
    // Chỉ ghi khi nội dung thực sự đổi: `editor.updateBlock` luôn dispatch một
    // transaction ProseMirror, nên commit vô nghĩa sẽ đẩy rác vào undo history
    // và kích hoạt onChange/auto-save mỗi lần người dùng chỉ bấm vào rồi bỏ ra.
    if (value !== source) {
      editor.updateBlock(block, { props: { source: value } })
    }
    setIsEditing(false)
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    // `isComposing`: khi gõ qua IME (tiếng Việt, tiếng Nhật...), Enter dùng để
    // xác nhận từ đang soạn chứ không phải để commit block.
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault()
      commit(event.currentTarget.value)
    }
  }

  if (isEditing) {
    return (
      <div data-testid="chart-block-editor">
        <textarea
          autoFocus
          defaultValue={source}
          onBlur={(event) => commit(event.currentTarget.value)}
          onKeyDown={handleKeyDown}
        />
      </div>
    )
  }

  return (
    <div data-testid="chart-block-editor" onClick={() => setIsEditing(true)}>
      {/* Xem ghi chú cùng chỗ trong `MermaidBlockSpec.tsx`: block vừa chèn có
          `source: ''`, và chuỗi rỗng đưa vào `ChartBlock` cho ra thông báo LỖI
          ("JSON không hợp lệ…") thay vì một lời mời nhập. */}
      {source.trim() === '' ? (
        <div data-testid="chart-empty">
          {t('editor.chrome.bieuDoTrong', { viDu: CHART_PLACEHOLDER_EXAMPLE })}
        </div>
      ) : (
        <LazyChunkBoundary label={t('editor.chrome.nhanBieuDo')} testid="chart-load-failed">
          <Suspense fallback={<BlockSkeleton testid="chart-loading" />}>
            <ChartBlock json={source} />
          </Suspense>
        </LazyChunkBoundary>
      )}
    </div>
  )
}
