import { useState } from 'react'
import { t } from '../../../i18n/dich'
import type { FormQuestionModel } from './formModel'

interface Props {
  model: FormQuestionModel
  ghi: (patch: Partial<FormQuestionModel>) => void
  blockId: string
  /**
   * 'soan' (mặc định): chủ soạn — có ô đơn vị/mốc thang, bốn kiểu text/single/
   * multi/select do FormQuestion vẽ (vì chúng dùng chung khối sửa lựa chọn).
   * 'dien': người điền form công khai — KHÔNG ô cấu hình, và vẽ đủ 8 kiểu ở đây
   * để FormQuestion chỉ còn là lớp điều phối. Mọi patch ở 'dien' chỉ mang `answer`.
   */
  cheDo?: 'soan' | 'dien'
  /** Server vừa từ chối câu này — `aria-invalid` đặt lên CONTROL (ARIA 1.2 không nhận trên div trần). */
  biLoi?: boolean
}

/**
 * Ô nhập của bốn kiểu "một giá trị": số, ngày, thang điểm, ô xác nhận — cộng
 * thêm bốn kiểu lựa chọn (text/single/multi/select) khi `cheDo="dien"`.
 *
 * Tách khỏi `FormQuestion.tsx` để file điều phối không phình quá tầm đọc một
 * lượt. Ở chế độ soạn, ba kiểu có danh sách lựa chọn (`single`/`multi`/`select`)
 * KHÔNG nằm ở đây: chúng dùng lại nguyên khối sửa lựa chọn của `FormQuestion`,
 * tách ra sẽ là hai bản sao của cùng một danh sách. Ở chế độ điền không có khối
 * sửa lựa chọn đó (người điền không được sửa câu hỏi), nên bốn kiểu còn lại vẽ
 * thẳng ở đây.
 *
 * KHÔNG ô nào ở đây dùng `defaultValue`: ô uncontrolled không cập nhật khi dữ
 * liệu đổi từ máy khác hoặc khi undo — đúng lỗi mà bốn block template cũ đang
 * mắc ở 18 chỗ.
 */
/** Dấu * cho câu bắt buộc: * ẩn với trình đọc màn hình, chữ "(bắt buộc)" chỉ dành cho nó. */
export function DauBatBuoc() {
  return (
    <span className="form-question-bat-buoc">
      <span aria-hidden="true">*</span>
      <span className="sr-only">{t('editor.form.batBuocSr')}</span>
    </span>
  )
}

export function QuestionInputs({ model, ghi: ghiGoc, blockId, cheDo = 'soan', biLoi = false }: Props) {
  const dien = cheDo === 'dien'
  const loiAttr = biLoi ? { 'aria-invalid': true as const } : {}
  // `aria-required` chỉ hợp lệ trên control có ngữ nghĩa "yêu cầu nhập" thật —
  // ARIA 1.2 KHÔNG cho phép trên `role="group"` (`multi`, `scale`), nên hai
  // kiểu đó không được spread `canAttr`.
  const canAttr = dien && model.batBuoc ? { 'aria-required': true as const } : {}
  // Ở chế độ điền, chặn mọi trường ngoài `answer` NGAY tại đây — không để một
  // nhánh render nào bên dưới lỡ ghi `unit`/`scaleMax` vào state điền.
  const ghi = dien
    ? (patch: Partial<FormQuestionModel>) => ghiGoc({ answer: patch.answer ?? [] })
    : ghiGoc
  // Nhịp ghi khác nhau theo kiểu và đó là chủ đích:
  // - số: gõ từng ký tự mà commit thì mỗi phím là một transaction ProseMirror,
  //   rác undo history và ghi đè cả chuỗi `data` trên CRDT → commit khi rời ô.
  // - ngày: người dùng chọn trong lịch rồi bỏ đi, không có nhịp "rời ô" tự
  //   nhiên nào → commit ngay khi đổi.
  const [nhapSo, setNhapSo] = useState<string | null>(null)
  const [nhapDonVi, setNhapDonVi] = useState<string | null>(null)
  const [nhapMoc, setNhapMoc] = useState<string | null>(null)
  const [nhapVanBan, setNhapVanBan] = useState<string | null>(null)

  if (model.kind === 'number') {
    const soHienTai = model.answer[0] ?? ''
    return (
      <div className="form-question-number-row">
        <input
          className="form-question-number"
          data-testid="form-question-number"
          aria-label={t('editor.form.giaTriSo')}
          {...loiAttr}
          {...canAttr}
          // KHÔNG dùng type="number": nó nuốt dấu phẩy thập phân kiểu Việt và
          // chặn dán chuỗi có ký hiệu tiền tệ.
          type="text"
          inputMode="decimal"
          value={nhapSo ?? soHienTai}
          placeholder={t('editor.form.nhapSo')}
          onChange={(event) => setNhapSo(event.currentTarget.value)}
          onBlur={(event) => {
            const value = event.currentTarget.value
            setNhapSo(null)
            if (value !== soHienTai) ghi({ answer: value === '' ? [] : [value] })
          }}
        />
        {dien
          ? (model.unit !== '' && <span className="form-question-unit-text">{model.unit}</span>)
          : (
              <input
                className="form-question-unit"
                data-testid="form-question-unit"
                aria-label={t('editor.form.donVi')}
                value={nhapDonVi ?? model.unit}
                placeholder={t('editor.form.donVi')}
                onChange={(event) => setNhapDonVi(event.currentTarget.value)}
                onBlur={(event) => {
                  const value = event.currentTarget.value
                  setNhapDonVi(null)
                  if (value !== model.unit) ghi({ unit: value })
                }}
              />
            )}
      </div>
    )
  }

  if (model.kind === 'date') {
    return (
      <input
        className="form-question-date"
        data-testid="form-question-date"
        aria-label={t('editor.form.ngay')}
        {...loiAttr}
        {...canAttr}
        type="date"
        value={model.answer[0] ?? ''}
        onChange={(event) => {
          const value = event.currentTarget.value
          ghi({ answer: value === '' ? [] : [value] })
        }}
      />
    )
  }

  if (model.kind === 'scale') {
    const dangChon = model.answer[0] ?? ''
    return (
      <div className="form-question-scale-row">
        {/* `group` không nhận aria-invalid (ARIA 1.2) và đây là nút toggle chứ không phải radio — chỉ có viền `is-loi` ở wrapper. */}
        <div className="form-question-scale" role="group" aria-label={t('editor.form.thangDiem')}>
          {Array.from({ length: model.scaleMax }, (_, i) => String(i + 1)).map((muc) => (
            <button
              key={muc}
              type="button"
              data-testid={`form-question-scale-${muc}`}
              aria-pressed={dangChon === muc}
              onClick={() => ghi({ answer: dangChon === muc ? [] : [muc] })}
            >
              {muc}
            </button>
          ))}
        </div>
        {!dien && (
          <label className="form-question-scalemax">
            <span>{t('editor.form.moc')}</span>
            <input
              data-testid="form-question-scalemax"
              aria-label={t('editor.form.mocTren')}
              type="text"
              inputMode="numeric"
              value={nhapMoc ?? String(model.scaleMax)}
              onChange={(event) => setNhapMoc(event.currentTarget.value)}
              onBlur={(event) => {
                const value = event.currentTarget.value.trim()
                setNhapMoc(null)
                // Rác hoặc bỏ trống: giữ nguyên mốc cũ. Ghi đại một giá trị mặc
                // định ở đây sẽ âm thầm đổi thang của người dùng vì họ lỡ tay.
                //
                // Chỉ nhận chuỗi TOÀN CHỮ SỐ. `Number.parseInt` một mình nhận cả
                // TIỀN TỐ số, nên lời hứa ngay trên chỉ đúng với rác THUẦN:
                // '3abc' ra thang 3, '7.9' ra 7, '0x5' và '1e3' ra 2 — người
                // dùng lỡ tay gõ dính chữ rồi thấy thang đổi sang một con số họ
                // không hề nhập. Luật này khớp với `asScaleMax` ở `formModel.ts`
                // (chỉ số NGUYÊN không âm mới là một mốc thang).
                if (!/^\d+$/.test(value)) return
                // Kẹp NGAY tại chỗ ghi, không phó mặc `asScaleMax` lúc đọc lại:
                // hàm đó trả về 5 cho mọi giá trị ngoài khoảng, nên gõ 99 sẽ thấy
                // thang nhảy về 5 thay vì về 10 — khó hiểu với người dùng.
                const moc = Math.min(10, Math.max(2, Number.parseInt(value, 10)))
                if (moc === model.scaleMax) return
                // Hạ mốc xuống dưới đáp án đang có thì XOÁ luôn đáp án: giữ lại
                // thì màn hình hiện một thang không nút nào được chọn (trông như
                // chưa chấm) trong khi chế độ đọc, trang công khai `/p/`, khối
                // Tổng hợp, Markdown, PDF và ô tìm kiếm đều in ra "7/5" — một
                // điểm số không tồn tại trên thang. Cùng cách `FormQuestion.tsx`
                // xoá đáp án khi kiểu mới không còn cùng "ngôn ngữ" với kiểu cũ.
                // Đây chỉ là lớp giữ cho hành vi UI dễ hiểu; lớp thật sự đóng lỗ
                // là `isAnswered` ở `formModel.ts` (dữ liệu còn tới từ nơi khác).
                const dapAnCu = Number.parseInt(model.answer[0] ?? '', 10)
                ghi(dapAnCu > moc ? { scaleMax: moc, answer: [] } : { scaleMax: moc })
              }}
            />
          </label>
        )}
      </div>
    )
  }

  if (model.kind === 'check') {
    const daTick = model.answer[0] === '1'
    return (
      <label className="form-question-check-row">
        <input
          type="checkbox"
          data-testid="form-question-check"
          name={`q-${blockId}`}
          {...loiAttr}
          {...canAttr}
          checked={daTick}
          onChange={() => ghi({ answer: daTick ? [] : ['1'] })}
        />
        <span>{model.prompt.trim() === '' ? t('editor.form.xacNhan') : model.prompt}{dien && model.batBuoc && <DauBatBuoc />}</span>
      </label>
    )
  }

  // Bốn kiểu dưới đây ở chế độ soạn do `FormQuestion` vẽ (dùng chung khối sửa
  // lựa chọn); ở chế độ điền không có khối sửa đó nên vẽ thẳng ở đây.
  if (!dien) return null

  if (model.kind === 'text') {
    return (
      <textarea
        className="form-question-text"
        data-testid="form-question-text"
        aria-label={model.prompt.trim() === '' ? t('editor.form.cauTraLoi') : model.prompt}
        {...loiAttr}
        {...canAttr}
        rows={3}
        value={nhapVanBan ?? model.answer.join('\n')}
        placeholder={t('editor.form.nhapCauTraLoi')}
        onChange={(event) => setNhapVanBan(event.currentTarget.value)}
        onBlur={(event) => {
          const value = event.currentTarget.value
          setNhapVanBan(null)
          if (value !== model.answer.join('\n')) ghi({ answer: value === '' ? [] : [value] })
        }}
      />
    )
  }

  if (model.kind === 'single') {
    return (
      <div className="form-question-options" role="radiogroup" aria-label={model.prompt.trim() === '' ? t('editor.form.cauHoi') : model.prompt} {...loiAttr} {...canAttr}>
        {model.options.map((o) => (
          <label key={o.id} className="form-question-option">
            <input type="radio" name={`q-${blockId}`} checked={model.answer[0] === o.id} onChange={() => ghi({ answer: [o.id] })} />
            <span>{o.label}</span>
          </label>
        ))}
      </div>
    )
  }

  if (model.kind === 'multi') {
    return (
      <div className="form-question-options" role="group" aria-label={model.prompt.trim() === '' ? t('editor.form.cauHoi') : model.prompt}>
        {model.options.map((o) => {
          const daChon = model.answer.includes(o.id)
          return (
            <label key={o.id} className="form-question-option">
              <input
                type="checkbox"
                checked={daChon}
                {...loiAttr}
                onChange={() => ghi({ answer: daChon ? model.answer.filter((v) => v !== o.id) : [...model.answer, o.id] })}
              />
              <span>{o.label}</span>
            </label>
          )
        })}
      </div>
    )
  }

  if (model.kind === 'select') {
    return (
      <select
        className="form-question-select"
        data-testid="form-question-select"
        aria-label={model.prompt.trim() === '' ? t('editor.form.luaChon') : model.prompt}
        {...loiAttr}
        {...canAttr}
        value={model.answer[0] ?? ''}
        onChange={(event) => {
          const v = event.currentTarget.value
          ghi({ answer: v === '' ? [] : [v] })
        }}
      >
        <option value="">{t('editor.form.chon')}</option>
        {model.options.map((o) => (
          <option key={o.id} value={o.id}>{o.label}</option>
        ))}
      </select>
    )
  }

  return null
}
