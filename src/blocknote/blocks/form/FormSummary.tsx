import { useEffect, useReducer } from 'react'
import type { ReactCustomBlockRenderProps } from '@blocknote/react'
import type { FormSummaryConfig } from '../../schema'
import { useCopyFeedback } from '../useCopyFeedback'
import { collectQuestions, type BlockLike } from './formCollect'
import { t } from '../../../i18n/dich'
import { buildSummary, cauDem, summaryToMarkdown } from './formSummaryText'
import { chuTongHopFormUi } from './chuForm'
import { useCheDoDien } from './cheDoDien'

function docTieuDe(data: unknown, tieuDeMacDinh: string): string {
  if (typeof data !== 'string' || data === '') return tieuDeMacDinh
  try {
    const raw = JSON.parse(data) as Record<string, unknown>
    // `.trim()` khớp luật của `tieuDeCua` bên `formSummaryResolveBlocks.ts`
    // (đường xuất Markdown/PDF) — so `!== ''` thì tiêu
    // đề toàn dấu cách hiện TRẮNG trên màn hình mà bản xuất lại rơi về mặc
    // định "Tổng hợp".
    return typeof raw.title === 'string' && raw.title.trim() !== '' ? raw.title : tieuDeMacDinh
  } catch {
    return tieuDeMacDinh
  }
}

export function FormSummary(props: ReactCustomBlockRenderProps<FormSummaryConfig>) {
  const { block, editor } = props
  const editable = editor.isEditable
  const dien = useCheDoDien()
  const [trangThaiChep, copy] = useCopyFeedback()

  // BẮT BUỘC: khối này đọc dữ liệu của block KHÁC, nên React không có cách nào
  // biết cần vẽ lại khi người dùng trả lời một câu hỏi ở trên. Không có đoạn
  // đăng ký này, tóm tắt đứng im và trông y hệt một bug.
  // `onChange` mặc định bao gồm cả thay đổi đến từ người dùng khác qua CRDT.
  //
  // ĐỪNG lọc bằng `context.getChanges()` — đã thử và ĐO ra LỖ, ở mọi kích
  // thước. Trên tài liệu 400 block, một lời gọi `getChanges()` tốn 1,77 ms
  // trong khi trọn lượt vẽ lại mà nó né chỉ tốn 0,244 ms; nhánh có lọc chậm
  // hơn 7,4× dù đã bỏ qua 40/40 lượt vẽ lại. Lý do: `editor.document` đi qua
  // `blockCache` (WeakMap trong BlockNoteEditor) nên chỉ là MỘT lượt duyệt
  // phần lớn cache-hit, còn `getChanges()` dựng bản đồ block cho CẢ
  // `tr.before` LẪN `tr.doc` — hai lượt duyệt, kèm `doc.resolve()` mỗi block
  // và deep-equal từng block — và ở đường `onChange` nó KHÔNG được memoize
  // (khác đường `beforeChange`), nên mỗi khối tổng hợp trên trang lại trả giá
  // một lần nữa. Chi phí hiện tại ~0,24 ms/phím trên 400 block, tức ~1,5% một
  // khung hình 16 ms: không có bottleneck để tối ưu.
  const [, veLai] = useReducer((n: number) => n + 1, 0)
  useEffect(() => editor.onChange(veLai), [editor])

  const chu = chuTongHopFormUi()
  const tieuDe = docTieuDe(block.props.data, chu.tieuDeMacDinh)
  const cauHoiThuDuoc = collectQuestions(editor.document as unknown as BlockLike[])
  // Chế độ điền: đếm theo câu trả lời của NGƯỜI ĐIỀN (context), bỏ qua `answer`
  // của chủ đang nằm trong doc — chủ có thể để sẵn đáp án mẫu làm checklist,
  // đáp án đó không phải là câu trả lời của khách.
  const view = buildSummary(
    dien === null
      ? cauHoiThuDuoc
      : cauHoiThuDuoc.map((q) => ({ ...q, model: { ...q.model, answer: dien.traLoi[q.id] ?? [] } })),
    chu.cauTraLoi,
  )

  const chep = () => copy(summaryToMarkdown(view, tieuDe, undefined, chu))

  return (
    <div className="form-summary" data-testid="form-summary">
      <div className="form-summary-head">
        {editable ? (
          <input
            className="form-summary-title"
            data-testid="form-summary-title"
            aria-label={t('editor.form.tongHop.tieuDe')}
            defaultValue={tieuDe}
            onBlur={(event) => {
              const title = event.currentTarget.value
              if (title !== tieuDe) {
                editor.updateBlock(block, { props: { data: JSON.stringify({ title }) } })
              }
            }}
          />
        ) : (
          <p className="form-summary-title-text">{tieuDe}</p>
        )}
        {/* Nút sao chép giữ cả ở chế độ chỉ đọc: chép không phải là sửa, và đây
            chính là thao tác người xem trang công khai cần nhất. Ẩn hẳn ở chế
            độ điền: Markdown chép ra là bản TÓM TẮT của trang, không phải bài
            nộp của khách — hiện nút này dễ khiến khách tưởng nhầm là "gửi". */}
        {dien === null && (
          <button
            type="button"
            className="form-summary-copy"
            data-testid="form-summary-copy"
            onClick={chep}
          >
            {trangThaiChep === 'copied'
              ? t('editor.form.tongHop.daChep')
              : trangThaiChep === 'error'
                ? t('editor.form.tongHop.chepLoi')
                : t('editor.form.tongHop.saoChep')}
          </button>
        )}
      </div>

      {view.total === 0 ? (
        <p className="form-summary-empty" data-testid="form-summary-empty">
          {t('editor.form.tongHop.trong')}
        </p>
      ) : (
        <>
          <p className="form-summary-count" data-testid="form-summary-count">
            {cauDem(view, chu)}
          </p>
          <ul className="form-summary-lines">
            {view.lines.map((line, index) => (
              <li key={`${line.label}-${index}`} className="form-summary-line">
                <span className="form-summary-label">{line.label}</span>
                <span
                  className={
                    line.multiline ? 'form-summary-value is-multiline' : 'form-summary-value'
                  }
                >
                  {line.value}
                </span>
              </li>
            ))}
          </ul>
          {view.unanswered.length > 0 ? (
            <p className="form-summary-unanswered" data-testid="form-summary-unanswered">
              {chu.canhBao(view.unanswered.join(' · '))}
            </p>
          ) : null}
        </>
      )}
    </div>
  )
}
