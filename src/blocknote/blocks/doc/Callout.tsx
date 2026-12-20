import type { ReactCustomBlockRenderProps } from '@blocknote/react'
import type { CalloutConfig } from '../../schema'
import { t } from '../../../i18n/dich'
import { chuanHoaTone, TONES } from './calloutModel'

/**
 * Block `callout` — khối nhấn mạnh có viền trái dày và nền nhạt theo sắc thái.
 *
 * BLOCK ĐẦU TIÊN của app dùng `content: 'inline'`. Hai hệ quả bắt buộc phải xử
 * lý, khác hẳn bốn block template vốn nhét mọi thứ vào prop `data`:
 *
 * 1. `contentRef` PHẢI được gắn vào đúng một phần tử. Đó là chỗ ProseMirror
 *    quản lý nội dung; không gắn thì block hiện ra rỗng vĩnh viễn và không lỗi
 *    nào báo. Nó phải được gắn ở CẢ hai chế độ — cắt nhầm nó ở nhánh chỉ đọc là
 *    trang công khai hiện ra một khung màu trống.
 * 2. Thanh nút đổi sắc thái PHẢI có `contentEditable={false}`. Nó là anh em của
 *    vùng nội dung bên trong một node editable — thiếu thuộc tính đó,
 *    ProseMirror coi nhãn nút là văn bản của tài liệu: con trỏ đi lạc vào đó,
 *    Backspace ở đầu block xoá nhãn nút, và chuỗi "Thông tin Kết quả Lưu ý" lọt
 *    vào bản xuất markdown.
 */
export function Callout(props: ReactCustomBlockRenderProps<CalloutConfig>) {
  const { block, editor, contentRef } = props
  const tone = chuanHoaTone(block.props.tone)

  return (
    <div className="doc-callout" data-tone={tone} data-testid="doc-callout">
      <div className="doc-callout-body" ref={contentRef} />
      {editor.isEditable && (
        <div
          className="doc-callout-tones"
          contentEditable={false}
          role="radiogroup"
          aria-label={t('editor.doc.callout.nhomAria')}
        >
          {TONES.map((muc) => (
            <button
              key={muc.id}
              type="button"
              role="radio"
              aria-checked={tone === muc.id}
              aria-label={muc.nhan}
              className="doc-callout-tone"
              data-tone={muc.id}
              data-testid={`doc-callout-tone-${muc.id}`}
              // `mousedown` mặc định dời selection của ProseMirror ra khỏi vùng
              // nội dung trước khi `click` chạy, nên `updateBlock` sẽ ghi trong
              // lúc con trỏ đã ở chỗ khác — người đang gõ dở mất chỗ đứng.
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => editor.updateBlock(block, { props: { tone: muc.id } })}
            >
              {muc.nhan}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
