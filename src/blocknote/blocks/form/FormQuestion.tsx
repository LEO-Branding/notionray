import { useEffect, useMemo, useState } from 'react'
import type { ReactCustomBlockRenderProps } from '@blocknote/react'
import type { FormQuestionConfig } from '../../schema'
import { rowLabel } from '../rowLabel'
import {
  isAnswered,
  parseQuestion,
  serializeQuestion,
  type FormQuestionModel,
  type QuestionKind,
} from './formModel'
import { DauBatBuoc, QuestionInputs } from './QuestionInputs'
import { hienThiCauHoi } from './answerText'
import { chuCauTraLoiUi } from './chuForm'
import { t } from '../../../i18n/dich'
import { useCheDoDien } from './cheDoDien'

// Id và thứ tự cố định ở đây; nhãn tra bằng hàm lúc render vì catalog chưa nạp lúc import module.
const CAC_KIEU: readonly QuestionKind[] = [
  'text',
  'single',
  'multi',
  'select',
  'number',
  'date',
  'scale',
  'check',
]

function nhanKieu(kind: QuestionKind): string {
  return t(`editor.form.kieu.${kind}`)
}

/** Ba kiểu có danh sách lựa chọn để người soạn thêm/sửa/xoá. */
const COKY_LUA_CHON: readonly QuestionKind[] = ['single', 'multi', 'select']

/**
 * Sinh id cho lựa chọn mới.
 *
 * CỐ Ý không dùng `utils/id.ts`: id ở đây chỉ cần duy nhất TRONG MỘT câu hỏi
 * (nó là khoá của `answer` trỏ tới `options`), và một id ngắn dạng `o1`/`o2` thì
 * đọc dữ liệu JSON dễ hơn hẳn một chuỗi UUID.
 *
 * Cách sinh là "số option hiện có + 1, rồi dò LÊN tới khi gặp id chưa dùng",
 * KHÔNG phải "lớn nhất hiện có + 1": với danh sách thủng lỗ (xoá `o1`..`o4`, còn
 * mỗi `o5`) hàm trả về `o2`. Duy nhất thì vẫn đảm bảo, còn thứ tự thì không —
 * đừng dựa vào id để suy ra thứ tự thêm vào.
 */
function idLuaChonMoi(options: readonly { id: string }[]): string {
  let n = options.length + 1
  const daCo = new Set(options.map((option) => option.id))
  while (daCo.has(`o${n}`)) n += 1
  return `o${n}`
}

export function FormQuestion(props: ReactCustomBlockRenderProps<FormQuestionConfig>) {
  const { block, editor } = props
  const model = useMemo(() => parseQuestion(block.props.data), [block.props.data])
  const editable = editor.isEditable
  const dien = useCheDoDien()

  // Báo danh câu bắt buộc cho FormDien đếm tiến độ (chỉ ở chế độ điền). Tính
  // sẵn `daTraLoi` bằng `isAnswered` NGAY TẠI ĐÂY — `formModel.ts` đã nằm
  // trong chunk Editor nên gọi thêm không tốn gì; `FormDien` (chunk động khác)
  // chỉ nhận về một boolean, không import bất kỳ giá trị nào từ `formModel.ts`
  // (đã đo: làm vậy thì Rollup tách `formModel` thành chunk chia sẻ và
  // tên chunk lọt mảng preload của entry, +15 B gzip — xem `cheDoDien.ts`).
  // Deps có `daTraLoi` — huỷ đăng ký cũ rồi báo danh lại mỗi khi câu trả lời
  // đổi từ chưa-trả-lời sang đã-trả-lời (hoặc ngược lại).
  const dangKy = dien?.dangKy
  const daTraLoi = isAnswered({ ...model, answer: dien?.traLoi[block.id] ?? [] })
  useEffect(() => {
    if (editable || dangKy === undefined || !model.batBuoc) return
    return dangKy(block.id, daTraLoi)
  }, [editable, dangKy, block.id, model.batBuoc, daTraLoi])

  // State cục bộ CHỈ cho ô văn bản dài: gõ từng ký tự mà commit thì mỗi phím là
  // một transaction ProseMirror — rác undo history và ghi đè cả chuỗi `data`
  // trên CRDT. Commit khi rời ô, đúng pattern MermaidBlockSpec.
  const [nhap, setNhap] = useState<string | null>(null)
  const [nhapPrompt, setNhapPrompt] = useState<string | null>(null)
  const [nhapKey, setNhapKey] = useState<string | null>(null)
  const [nhapNhan, setNhapNhan] = useState<{ id: string; text: string } | null>(null)

  const ghi = (patch: Partial<FormQuestionModel>) => {
    const next: FormQuestionModel = { ...model, ...patch }
    editor.updateBlock(block, { props: { data: serializeQuestion(next) } })
  }

  const chon = (optionId: string) => {
    if (model.kind === 'single') {
      ghi({ answer: [optionId] })
      return
    }
    const daChon = model.answer.includes(optionId)
    ghi({
      answer: daChon
        ? model.answer.filter((value) => value !== optionId)
        : [...model.answer, optionId],
    })
  }

  const xoaLuaChon = (optionId: string) => {
    ghi({
      options: model.options.filter((option) => option.id !== optionId),
      // Gỡ khỏi `answer` luôn: để lại id mồ côi thì `isAnswered` trả false trong
      // khi câu vẫn trông như đã chọn — trạng thái không ai đọc ra được.
      answer: model.answer.filter((value) => value !== optionId),
    })
  }

  // Chế độ ĐIỀN (trang form công khai): editor vẫn read-only, câu trả lời sống
  // trong context của FormDien. KHÔNG hiện `model.answer` — đó là câu trả lời
  // riêng của chủ (template dùng làm checklist), người điền bắt đầu trống.
  if (!editable && dien !== null) {
    const modelDien: FormQuestionModel = { ...model, answer: dien.traLoi[block.id] ?? [] }
    const biLoi = (dien.loiBlockIds ?? [dien.loiBlockId]).includes(block.id)
    return (
      <div className={biLoi ? 'form-question is-dien is-loi' : 'form-question is-dien'} data-testid="form-question">
        {/* Kiểu `check` đã tự in prompt trong nhãn ô tick (QuestionInputs) —
            không lặp thêm một dòng ở đây. */}
        {model.kind !== 'check' && (
          <p className="form-question-prompt">
            {model.prompt.trim() === '' ? t('editor.form.cauHoi') : model.prompt}
            {model.batBuoc && <DauBatBuoc />}
          </p>
        )}
        {model.note.trim() !== '' && <p className="form-question-note">{model.note}</p>}
        <QuestionInputs
          model={modelDien}
          ghi={(patch) => dien.dat(block.id, patch.answer ?? [])}
          blockId={block.id}
          cheDo="dien"
          biLoi={biLoi}
        />
      </div>
    )
  }

  if (!editable) {
    const { cauHoi, dapAn, daTraLoi } = hienThiCauHoi(model, chuCauTraLoiUi())
    return (
      <div className="form-question" data-testid="form-question">
        <p className="form-question-prompt">{cauHoi}{model.batBuoc && <DauBatBuoc />}</p>
        {daTraLoi ? (
          <p className="form-question-answer">{dapAn}</p>
        ) : (
          <p className="form-question-empty">{dapAn}</p>
        )}
      </div>
    )
  }

  // Câu lựa chọn không có option CÓ NHÃN thì không câu trả lời nào được `isAnswered`
  // (client) lẫn `daTraLoi` (server) tính là đã trả lời — bật Bắt buộc ở đây là
  // khoá form với mọi khách. Chỉ khoá ô tick khi model đang KHÔNG bắt
  // buộc: đã bật rồi (rồi mới xoá hết nhãn) thì vẫn phải tắt được.
  const khongTheBatBuoc =
    !model.batBuoc && COKY_LUA_CHON.includes(model.kind) && !model.options.some((o) => o.label.trim() !== '')

  return (
    <div className="form-question" data-testid="form-question">
      <div className="form-question-head">
        <input
          className="form-question-prompt-input"
          data-testid="form-question-prompt"
          aria-label={t('editor.form.noiDungCauHoi')}
          value={nhapPrompt ?? model.prompt}
          placeholder={t('editor.form.nhapCauHoi')}
          onChange={(event) => setNhapPrompt(event.currentTarget.value)}
          onBlur={(event) => {
            const value = event.currentTarget.value
            setNhapPrompt(null)
            if (value !== model.prompt) ghi({ prompt: value })
          }}
        />
        <input
          className="form-question-key-input"
          data-testid="form-question-key"
          aria-label={t('editor.form.nhanNgan')}
          value={nhapKey ?? model.key}
          placeholder={t('editor.form.nhanNgan')}
          onChange={(event) => setNhapKey(event.currentTarget.value)}
          onBlur={(event) => {
            const value = event.currentTarget.value
            setNhapKey(null)
            if (value !== model.key) ghi({ key: value })
          }}
        />
        <select
          className="form-question-kind"
          data-testid="form-question-kind"
          aria-label={t('editor.form.kieuCauHoi')}
          value={model.kind}
          onChange={(event) => {
            const kindMoi = event.currentTarget.value as QuestionKind
            // Chỉ giữ `answer` khi CẢ kiểu cũ lẫn kiểu mới đều dùng `option.id`
            // làm đáp án (COKY_LUA_CHON) — đúng luật `parseQuestion` đã áp cho
            // `multi -> single` (giữ lựa chọn đầu). Mọi hướng còn lại đáp án cũ
            // không còn cùng "ngôn ngữ" với kiểu mới (chuỗi tự do của `text` lọt
            // sang `check`/`scale`/`number` sẽ bị đọc nhầm thành đã trả lời), nên
            // phải xoá — KHÔNG được clear vô điều kiện.
            const giuDapAn = COKY_LUA_CHON.includes(model.kind) && COKY_LUA_CHON.includes(kindMoi)
            ghi({ kind: kindMoi, answer: giuDapAn ? model.answer : [] })
          }}
        >
          {CAC_KIEU.map((kind) => (
            <option key={kind} value={kind}>
              {nhanKieu(kind)}
            </option>
          ))}
        </select>
        <label
          className="form-question-bat-buoc-soan"
          title={khongTheBatBuoc ? t('editor.form.batBuocGoiY') : undefined}
        >
          <input
            type="checkbox"
            data-testid="form-question-bat-buoc"
            checked={model.batBuoc}
            disabled={khongTheBatBuoc}
            onChange={(event) => ghi({ batBuoc: event.currentTarget.checked })}
          />
          {t('editor.form.batBuoc')}
        </label>
        <button
          type="button"
          className="form-question-remove"
          data-testid="form-question-remove"
          onClick={() => editor.removeBlocks([block.id])}
        >
          {t('editor.form.xoaCau')}
        </button>
      </div>

      {model.kind === 'text' && (
        <textarea
          className="form-question-text"
          data-testid="form-question-text"
          aria-label={t('editor.form.cauTraLoi')}
          rows={3}
          value={nhap ?? model.answer.join('\n')}
          placeholder={t('editor.form.nhapCauTraLoi')}
          onChange={(event) => setNhap(event.currentTarget.value)}
          onBlur={(event) => {
            const value = event.currentTarget.value
            setNhap(null)
            if (value !== model.answer.join('\n')) ghi({ answer: [value] })
          }}
        />
      )}

      <QuestionInputs model={model} ghi={ghi} blockId={block.id} />

      {COKY_LUA_CHON.includes(model.kind) && (
        <>
          {model.kind === 'select' && (
            <select
              className="form-question-select"
              data-testid="form-question-select"
              aria-label={t('editor.form.chonMotGiaTri')}
              value={model.answer[0] ?? ''}
              onChange={(event) => {
                const value = event.currentTarget.value
                ghi({ answer: value === '' ? [] : [value] })
              }}
            >
              <option value="">{t('editor.form.chuaChon')}</option>
              {model.options.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          )}
          <ul className="form-question-options">
            {model.options.map((option, viTriLuaChon) => (
              <li key={option.id} className="form-question-option">
                {model.kind === 'select' ? (
                  <span className="form-question-option-static">{option.label}</span>
                ) : (
                  <label>
                    <input
                      type={model.kind === 'single' ? 'radio' : 'checkbox'}
                      name={`q-${block.id}`}
                      checked={model.answer.includes(option.id)}
                      onChange={() => chon(option.id)}
                    />
                    <span>{option.label}</span>
                  </label>
                )}
                <input
                  className="form-question-option-label"
                  data-testid={`form-question-option-label-${option.id}`}
                  aria-label={t('editor.form.suaNhanLuaChon', {
                    ten: rowLabel(option.label, viTriLuaChon + 1),
                  })}
                  value={nhapNhan?.id === option.id ? nhapNhan.text : option.label}
                  onChange={(event) =>
                    setNhapNhan({ id: option.id, text: event.currentTarget.value })
                  }
                  onBlur={(event) => {
                    const label = event.currentTarget.value
                    setNhapNhan(null)
                    // Nhãn trắng dựng ra trạng thái không ai đọc ra được:
                    // `isAnswered` vẫn thấy đáp án khớp `option.id` nên tính là
                    // ĐÃ trả lời, còn `answerText` dựng chuỗi từ NHÃN nên trả
                    // rỗng — chế độ đọc hiện "Chưa trả lời" trong khi khối Tổng
                    // hợp xếp vào nhóm đã trả lời. Bỏ qua bản sửa và giữ nhãn
                    // cũ (`setNhapNhan(null)` ở trên đã trả ô về giá trị model).
                    if (label.trim() === '') return
                    if (label === option.label) return
                    ghi({
                      options: model.options.map((item) =>
                        item.id === option.id ? { ...item, label } : item,
                      ),
                    })
                  }}
                />
                <button
                  type="button"
                  data-testid={`form-question-remove-option-${option.id}`}
                  aria-label={t('editor.form.xoaLuaChon', {
                    ten: rowLabel(option.label, viTriLuaChon + 1),
                  })}
                  onClick={() => xoaLuaChon(option.id)}
                >
                  ×
                </button>
              </li>
            ))}
            <li>
              <button
                type="button"
                data-testid="form-question-add-option"
                onClick={() =>
                  ghi({
                    options: [
                      ...model.options,
                      { id: idLuaChonMoi(model.options), label: t('editor.form.luaChonMoi') },
                    ],
                  })
                }
              >
                {t('editor.form.themLuaChon')}
              </button>
            </li>
          </ul>
        </>
      )}

      <button
        type="button"
        className="form-question-add"
        data-testid="form-question-add"
        onClick={() =>
          // `data: ''` chứ không phải JSON của câu rỗng: default của propSchema
          // là chuỗi rỗng và `parseQuestion('')` đã trả về đúng câu mặc định.
          editor.insertBlocks([{ type: 'formQuestion', props: { data: '' } }], block.id, 'after')
        }
      >
        {t('editor.form.themCau')}
      </button>
    </div>
  )
}
