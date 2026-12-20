import { useEffect, useRef, useState } from 'react'
import type { ReactCustomBlockRenderProps } from '@blocknote/react'
import type { DocHeroConfig } from '../../schema'
import { laBlockVuaChen } from '../../blockVuaChen'
import { t } from '../../../i18n/dich'
import { parseHero, serializeHero, type DocHeroModel } from './docHeroModel'

/**
 * Block `docHero` — phần mở đầu tài liệu: một đoạn mô tả xám cộng vài viên badge
 * mang màu chủ đạo.
 *
 * Trên `/p/<slug>` ở kiểu tài liệu, hero nằm NGOÀI mọi card: nó đứng trước tiêu
 * đề cấp 2 đầu tiên nên không khớp luật `card:than` (xem `publicPage.css`). Đó
 * là bố cục cố ý, không phải thiếu sót — khớp đúng bản mẫu.
 */
export function DocHero(props: ReactCustomBlockRenderProps<DocHeroConfig>) {
  const { block, editor } = props
  const model = parseHero(block.props.data)
  const editable = editor.isEditable

  // State cục bộ cho ô mô tả: gõ từng ký tự mà commit thì mỗi phím là một
  // transaction ProseMirror — rác undo history và ghi đè cả chuỗi `data` trên
  // CRDT. Commit khi rời ô, đúng pattern FormQuestion/MermaidBlockSpec.
  const [nhap, setNhap] = useState<string | null>(null)

  // Bản nháp của ô badge ĐANG gõ. Chỉ một ô giữ được con trỏ tại một thời điểm
  // nên một ô nháp duy nhất kèm chỉ số là đủ, không cần map.
  //
  // Vì sao badge PHẢI controlled như ô mô tả, chứ không `defaultValue`: giá trị
  // trong DOM của một ô uncontrolled CHÍNH LÀ state cục bộ gắn với từng dòng.
  // Danh sách key theo chỉ số nên khi một badge bị xoá, React tái dùng đúng
  // node DOM đó cho badge kế tiếp — mà node đã bị đánh dấu "bẩn" từ lúc mount
  // nên thuộc tính `value` mới không còn chảy vào giá trị hiển thị. Ô hiện chữ
  // của badge đã xoá, rồi `onBlur` so chữ đó với prop mới và GHI NGƯỢC: badge
  // vừa xoá sống lại, badge lành bên cạnh mất, không một dấu vết nào. Cùng lớp
  // lỗi mà `QuoteTable.tsx` đã vá bằng `key={model.discount.kind}`.
  const [nhapBadge, setNhapBadge] = useState<{ i: number; value: string } | null>(null)

  // Ô mô tả nhận focus KHI VÀ CHỈ KHI chính block này vừa được chèn từ slash
  // menu — xem ghi chú cùng nội dung ở `DocTag.tsx` và `blockVuaChen.ts`.
  const oMoTa = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    if (laBlockVuaChen(block.id)) oMoTa.current?.focus()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const ghi = (patch: Partial<DocHeroModel>) => {
    editor.updateBlock(block, { props: { data: serializeHero({ ...model, ...patch }) } })
  }

  if (!editable) {
    // Hero rỗng ở chế độ chỉ đọc KHÔNG được để lại khung nào: một ô xám không
    // nội dung nằm ngay dưới tiêu đề trang công khai trông đúng như lỗi render.
    if (model.description === '' && model.badges.length === 0) return null

    return (
      <div className="doc-hero" data-testid="doc-hero">
        {model.description !== '' && <p className="doc-hero-desc">{model.description}</p>}
        {model.badges.length > 0 && (
          <ul className="doc-hero-badges">
            {model.badges.map((badge, i) => (
              <li key={i} className="doc-hero-badge">
                {badge}
              </li>
            ))}
          </ul>
        )}
      </div>
    )
  }

  return (
    <div className="doc-hero" data-testid="doc-hero">
      <textarea
        ref={oMoTa}
        className="doc-hero-desc-input"
        data-testid="doc-hero-desc"
        aria-label={t('editor.doc.hero.moTaAria')}
        rows={2}
        placeholder={t('editor.doc.hero.moTaGoiY')}
        value={nhap ?? model.description}
        onChange={(event) => setNhap(event.currentTarget.value)}
        onBlur={(event) => {
          const value = event.currentTarget.value
          setNhap(null)
          // So với giá trị cũ: `onBlur` chạy vô điều kiện, nên chỉ bấm vào rồi
          // bấm ra cũng thành một transaction ProseMirror và một lượt ghi CRDT
          // rỗng nghĩa.
          if (value !== model.description) ghi({ description: value })
        }}
      />
      <ul className="doc-hero-badges">
        {model.badges.map((badge, i) => (
          // Key theo CHỈ SỐ: badge không có id nào và hai badge trùng chữ là hợp
          // lệ, nên chỉ số là thứ duy nhất phân biệt được chúng. An toàn CHỈ VÌ
          // ô nhập bên trong là controlled — xem ghi chú `nhapBadge` ở trên.
          // Cũng vì key theo vị trí mà mọi chỗ sửa/xoá phải làm theo VỊ TRÍ chứ
          // không theo giá trị: lọc theo giá trị sẽ gỡ luôn cái badge trùng chữ
          // đứng ở chỗ khác.
          <li key={i} className="doc-hero-badge is-editing">
            <input
              className="doc-hero-badge-input"
              data-testid={`doc-hero-badge-${i}`}
              aria-label={t('editor.doc.hero.nhanAria', { n: i + 1 })}
              value={nhapBadge?.i === i ? nhapBadge.value : badge}
              onChange={(event) => setNhapBadge({ i, value: event.currentTarget.value })}
              onBlur={(event) => {
                const value = event.currentTarget.value
                setNhapBadge(null)
                if (value === badge) return
                ghi({ badges: model.badges.map((item, j) => (j === i ? value : item)) })
              }}
            />
            <button
              type="button"
              className="doc-hero-badge-remove"
              data-testid={`doc-hero-remove-badge-${i}`}
              aria-label={t('editor.doc.hero.xoaNhanAria', { n: i + 1 })}
              onClick={() => ghi({ badges: model.badges.filter((_, j) => j !== i) })}
            >
              ×
            </button>
          </li>
        ))}
        <li>
          <button
            type="button"
            className="doc-hero-add"
            data-testid="doc-hero-add-badge"
            onClick={() => ghi({ badges: [...model.badges, t('editor.doc.hero.nhanMoi')] })}
          >
            {t('editor.doc.hero.themNhan')}
          </button>
        </li>
      </ul>
    </div>
  )
}
