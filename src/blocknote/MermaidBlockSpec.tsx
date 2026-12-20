import { lazy, Suspense, useState, type KeyboardEvent } from 'react'
import type { ReactCustomBlockRenderProps } from '@blocknote/react'
import type { MermaidBlockConfig } from './schema'
import LazyChunkBoundary from '../components/LazyChunkBoundary'
import { BlockSkeleton } from '../components/Skeleton'
import { t } from '../i18n/dich'

// React.lazy đẩy mermaid (+ initialize trong module đó) ra chunk riêng — entry
// không còn phải tải core mermaid. Side-effect `mermaid.initialize(...)` chạy khi
// chunk nạp lần đầu, TRƯỚC render đầu tiên của MermaidBlock — bất biến an toàn
// XSS của P0 (securityLevel: 'strict') giữ nguyên, chỉ đổi thời điểm nạp.
const MermaidBlock = lazy(() => import('../components/MermaidBlock'))

export function MermaidBlockSpec(props: ReactCustomBlockRenderProps<MermaidBlockConfig>) {
  const { block, editor } = props
  const [isEditing, setIsEditing] = useState(false)
  // `String(...)`: BlockNote SUY RA kiểu string cho prop này từ `propSchema` nhưng
  // KHÔNG kiểm chứng giá trị nạp từ `initialContent`. Một `source` là object đi
  // thẳng vào JSX làm React ném "Objects are not valid as a React child" → sập cả
  // cây. `storage.ts` đã chuẩn hoá ở ranh giới localStorage; đây là chắn thứ hai
  // cho các nguồn khác (paste, code tương lai).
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
      <div data-testid="mermaid-block-editor">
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
    <div data-testid="mermaid-block-editor" onClick={() => setIsEditing(true)}>
      {/* Block VỪA ĐƯỢC CHÈN có `source: ''` (default của schema). Đưa chuỗi rỗng
          cho `MermaidBlock` thì mermaid trả về thông báo lỗi tiếng Anh cụt đuôi
          ("No diagram type detected matching given configuration for text:") —
          ấn tượng đầu tiên với block mới là "hỏng rồi", trong khi người dùng chưa
          hề làm gì sai. Đây là lời mời nhập, không phải lỗi. Xử lý ở wrapper vì
          design.md cấm sửa logic render bên trong `MermaidBlock`. */}
      {source.trim() === '' ? (
        <div data-testid="mermaid-empty">
          {t('editor.chrome.mermaidTrong')}
        </div>
      ) : (
        <LazyChunkBoundary label={t('editor.chrome.nhanSoDo')} testid="mermaid-load-failed">
          <Suspense fallback={<BlockSkeleton testid="mermaid-loading" />}>
            <MermaidBlock code={source} />
          </Suspense>
        </LazyChunkBoundary>
      )}
    </div>
  )
}
