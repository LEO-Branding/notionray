import { useEffect, useRef, useState } from 'react'
import type { ReactCustomBlockRenderProps } from '@blocknote/react'
import type { DocTagConfig } from '../../schema'
import { laBlockVuaChen } from '../../blockVuaChen'
import { t } from '../../../i18n/dich'

/**
 * Block `docTag` — viên chữ nhỏ mở đầu một mục con bên trong card.
 *
 * Prop `text` là CHUỖI THUẦN, không phải `data` JSON: dữ liệu ở đây đúng một
 * chuỗi, và prop nguyên thuỷ thì `models/factory.ts` clone nông được an toàn.
 * Dùng JSON cho một trường duy nhất là gánh thêm một tầng parse không mua được
 * gì. Đây cũng là khác biệt duy nhất về hình dạng prop giữa các block trình bày.
 *
 * Đường kẻ ngăn phía trên (trừ viên đầu tiên trong card) do CSS ở
 * `publicPage.css` lo — hai rule mang marker `tag:ke` và `tag:ke-dau`. Không làm
 * ở đây vì block không biết nó đứng thứ mấy trong card.
 */
export function DocTag(props: ReactCustomBlockRenderProps<DocTagConfig>) {
  const { block, editor } = props
  // `text` tới từ CRDT / thao tác dán / file backup — kiểu khai trong propSchema
  // KHÔNG đảm bảo giá trị lúc chạy, BlockNote không xác nhận gì cả.
  const text = typeof block.props.text === 'string' ? block.props.text : ''

  // Bản nháp cục bộ, đúng nếp ô mô tả của `DocHero`. Ô PHẢI controlled: một ô
  // `defaultValue` đứng yên khi prop đổi từ ngoài (Ctrl+Z, hoặc máy khác sửa qua
  // CRDT), rồi `onBlur` so chữ CŨ còn trong DOM với prop MỚI, thấy khác nhau và
  // ghi ngược — thay đổi của máy kia biến mất mà không ai bấm gì để xoá. Mệnh đề
  // `value !== text` bên dưới KHÔNG phải cờ "người dùng có gõ không", nó là phép
  // so DOM-với-prop; chỉ khi ô controlled thì hai vế mới cùng nói về một thứ.
  const [nhap, setNhap] = useState<string | null>(null)

  // Nhận focus KHI VÀ CHỈ KHI chính block này vừa được chèn từ slash menu. Cờ
  // tiêu thụ một lần nên một lượt mount lại (StrictMode dựng hai lượt, hay block
  // render lại sau lượt ghi CRDT) không cướp lại con trỏ của người đang gõ ở
  // chỗ khác. Deps rỗng: chỉ hỏi đúng một lần lúc mount.
  const oNhap = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (laBlockVuaChen(block.id)) oNhap.current?.focus()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (!editor.isEditable) {
    // Nhãn rỗng ở chế độ chỉ đọc KHÔNG để lại viên trống: một chấm màu không chữ
    // giữa tài liệu trông đúng như lỗi render.
    if (text === '') return null
    return (
      <span className="doc-tag" data-testid="doc-tag">
        {text}
      </span>
    )
  }

  return (
    <span className="doc-tag is-editing" data-testid="doc-tag">
      <input
        ref={oNhap}
        className="doc-tag-input"
        data-testid="doc-tag-input"
        aria-label={t('editor.doc.tag.aria')}
        value={nhap ?? text}
        placeholder={t('editor.doc.tag.goiY')}
        onChange={(event) => setNhap(event.currentTarget.value)}
        onBlur={(event) => {
          const value = event.currentTarget.value
          setNhap(null)
          // So với giá trị cũ: `onBlur` chạy vô điều kiện, nên chỉ bấm vào rồi
          // bấm ra cũng thành một transaction ProseMirror và một lượt ghi CRDT
          // rỗng nghĩa.
          if (value !== text) editor.updateBlock(block, { props: { text: value } })
        }}
      />
    </span>
  )
}
