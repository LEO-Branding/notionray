import type { ReactCustomBlockRenderProps } from '@blocknote/react'
import type { QuoteTableConfig } from '../../schema'
import { t } from '../../../i18n/dich'
import { rowLabel } from '../rowLabel'
import {
  parseQuote,
  serializeQuote,
  formatVnd,
  type QuoteItem,
  type QuoteItemMode,
  type QuoteModel,
} from './quoteModel'
import { computeQuote } from './quoteCalc'

/** Id mới, duy nhất trong phạm vi một bảng — cùng lý do với `idLuaChonMoi`. */
function idMoi(tienTo: string, daCo: readonly string[]): string {
  let n = daCo.length + 1
  const tap = new Set(daCo)
  while (tap.has(`${tienTo}${n}`)) n += 1
  return `${tienTo}${n}`
}

/**
 * Đọc số TIỀN từ ô nhập; rỗng hoặc không phải số đều về 0, không bao giờ NaN.
 * Tròn đồng — chỉ dùng cho đơn giá, giá trọn gói, khoản phí, chiết khấu số tiền.
 */
function soTuO(value: string): number {
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0
}

/**
 * Đọc ĐẠI LƯỢNG KHÔNG PHẢI TIỀN từ ô nhập (số giờ), giữ tối đa 2 chữ số thập phân.
 *
 * Dùng `soTuO` cho số giờ là sai tiền: gõ 8,5 giờ thì lưu xuống 9, tổng nhảy từ
 * 4.250.000 lên 4.500.000, mà ô nhập uncontrolled vẫn hiện "8.5" — người dùng
 * nhìn thấy cùng lúc hai con số không khớp nhau và không có cảnh báo nào.
 */
function soThapPhanTuO(value: string): number {
  const n = Number(value)
  if (!Number.isFinite(n) || n <= 0) return 0
  return Math.round(n * 100) / 100
}

/**
 * Đọc phần trăm thuế từ ô nhập, kẹp về 0..100 NGAY LÚC GHI — cùng cách
 * `phanTramTuO` của ProgressTable.tsx làm với phần trăm hoàn thành.
 *
 * Không kẹp ở đây thì gõ 150 vẫn ghi thẳng `percent: 150` (và tổng hiển thị
 * lúc đó phản ánh 150%), trong khi `parseQuote` chỉ kẹp về 100 ở chiều ĐỌC —
 * nên mở lại trang, tổng đổi âm thầm so với con số người dùng vừa thấy.
 *
 * GIỮ thập phân (2 chữ số): VAT 8,5% và chiết khấu 2,5% là con số có thật.
 * `parseQuote` vốn đã nhận `tax.percent` thập phân ở chiều đọc — làm tròn ở
 * chiều ghi khiến chỉ cần bấm vào ô rồi tab ra là 8,5 thành 9 và tổng đổi, dù
 * người dùng không sửa gì.
 */
function phanTramTuO(value: string): number {
  const n = Number(value)
  if (!Number.isFinite(n)) return 0
  return Math.round(Math.min(100, Math.max(0, n)) * 100) / 100
}

const HANG_MUC_MOI = (id: string): QuoteItem => ({
  id,
  name: '',
  mode: 'hours',
  hours: 0,
  rate: 0,
  fixed: 0,
  note: '',
})

export function QuoteTable(props: ReactCustomBlockRenderProps<QuoteTableConfig>) {
  const { block, editor } = props
  const model = parseQuote(block.props.data)
  const editable = editor.isEditable
  const totals = computeQuote(model)

  const ghi = (patch: Partial<QuoteModel>) => {
    editor.updateBlock(block, { props: { data: serializeQuote({ ...model, ...patch }) } })
  }

  const suaHangMuc = (milestoneId: string, itemId: string, patch: Partial<QuoteItem>) => {
    ghi({
      milestones: model.milestones.map((milestone) =>
        milestone.id !== milestoneId
          ? milestone
          : {
              ...milestone,
              items: milestone.items.map((item) =>
                item.id === itemId ? { ...item, ...patch } : item,
              ),
            },
      ),
    })
  }

  const moiId = () =>
    idMoi('i', model.milestones.flatMap((milestone) => milestone.items.map((item) => item.id)))

  return (
    <div className="quote-table" data-testid="quote-table">
      {model.milestones.length === 0 ? (
        <p className="quote-empty" data-testid="quote-empty">
          {t('editor.baoGia.chuaCoGiaiDoan')}
          {editable ? t('editor.baoGia.huongDan') : ''}
        </p>
      ) : null}

      {model.milestones.map((milestone, viTriGiaiDoan) => {
        // Chỉ giấu hạng mục khi ĐANG SỬA: người xem trang công khai không có nút
        // mở ra, giấu đi là mất luôn nội dung với họ.
        const anHangMuc = editable && milestone.collapsed
        return (
          <section key={milestone.id} className="quote-milestone">
            <header className="quote-milestone-head">
              {editable ? (
                <>
                  <button
                    type="button"
                    data-testid={`quote-toggle-${milestone.id}`}
                    aria-label={
                      milestone.collapsed ? t('editor.baoGia.moGiaiDoan') : t('editor.baoGia.gapGiaiDoan')
                    }
                    onClick={() =>
                      ghi({
                        milestones: model.milestones.map((item) =>
                          item.id === milestone.id
                            ? { ...item, collapsed: !item.collapsed }
                            : item,
                        ),
                      })
                    }
                  >
                    {milestone.collapsed ? '▸' : '▾'}
                  </button>
                  <input
                    className="quote-milestone-name"
                    aria-label={t('editor.baoGia.tenGiaiDoan')}
                    defaultValue={milestone.name}
                    placeholder={t('editor.baoGia.tenGiaiDoan')}
                    onBlur={(event) => {
                      const name = event.currentTarget.value
                      if (name === milestone.name) return
                      ghi({
                        milestones: model.milestones.map((item) =>
                          item.id === milestone.id ? { ...item, name } : item,
                        ),
                      })
                    }}
                  />
                </>
              ) : (
                <span className="quote-milestone-name-text">{milestone.name}</span>
              )}
              <span
                className="quote-milestone-subtotal"
                data-testid={`quote-milestone-subtotal-${milestone.id}`}
              >
                {formatVnd(totals.milestoneSubtotals[milestone.id] ?? 0)}
              </span>
              {editable ? (
                <button
                  type="button"
                  data-testid={`quote-remove-milestone-${milestone.id}`}
                  aria-label={t('editor.baoGia.xoaGiaiDoan', {
                    ten: rowLabel(milestone.name, viTriGiaiDoan + 1),
                  })}
                  onClick={() =>
                    ghi({ milestones: model.milestones.filter((item) => item.id !== milestone.id) })
                  }
                >
                  ×
                </button>
              ) : null}
            </header>

            {anHangMuc ? null : (
              <ul className="quote-items">
                {milestone.items.map((item, viTriHangMuc) => (
                  <li key={item.id} className="quote-item">
                    {editable ? (
                      <>
                        <input
                          className="quote-item-name"
                          aria-label={t('editor.baoGia.tenHangMuc')}
                          defaultValue={item.name}
                          placeholder={t('editor.baoGia.tenHangMuc')}
                          onBlur={(event) => {
                            const name = event.currentTarget.value
                            if (name !== item.name) suaHangMuc(milestone.id, item.id, { name })
                          }}
                        />
                        <select
                          data-testid={`quote-mode-${item.id}`}
                          aria-label={t('editor.baoGia.cachTinh')}
                          value={item.mode}
                          onChange={(event) =>
                            suaHangMuc(milestone.id, item.id, {
                              mode: event.currentTarget.value as QuoteItemMode,
                            })
                          }
                        >
                          <option value="hours">{t('editor.baoGia.gioDonGia')}</option>
                          <option value="fixed">{t('editor.baoGia.tronGoi')}</option>
                        </select>
                        {item.mode === 'hours' ? (
                          <>
                            <input
                              type="number"
                              min={0}
                              // Thiếu `step` thì trình duyệt mặc định step=1 và
                              // đánh dấu 8,5 là :invalid — trong khi số giờ lẻ
                              // là chuyện bình thường.
                              step="any"
                              data-testid={`quote-hours-${item.id}`}
                              aria-label={t('editor.baoGia.soGio')}
                              defaultValue={item.hours}
                              onBlur={(event) => {
                                const hours = soThapPhanTuO(event.currentTarget.value)
                                if (hours !== item.hours) {
                                  suaHangMuc(milestone.id, item.id, { hours })
                                }
                              }}
                            />
                            <input
                              type="number"
                              min={0}
                              data-testid={`quote-rate-${item.id}`}
                              aria-label={t('editor.baoGia.donGiaMoiGio')}
                              defaultValue={item.rate}
                              onBlur={(event) => {
                                const rate = soTuO(event.currentTarget.value)
                                if (rate !== item.rate) suaHangMuc(milestone.id, item.id, { rate })
                              }}
                            />
                          </>
                        ) : (
                          <input
                            type="number"
                            min={0}
                            data-testid={`quote-fixed-${item.id}`}
                            aria-label={t('editor.baoGia.giaTronGoi')}
                            defaultValue={item.fixed}
                            onBlur={(event) => {
                              const fixed = soTuO(event.currentTarget.value)
                              if (fixed !== item.fixed) suaHangMuc(milestone.id, item.id, { fixed })
                            }}
                          />
                        )}
                        <span className="quote-item-amount">
                          {formatVnd(totals.itemAmounts[item.id] ?? 0)}
                        </span>
                        <button
                          type="button"
                          data-testid={`quote-remove-item-${item.id}`}
                          aria-label={t('editor.baoGia.xoaHangMuc', {
                            ten: rowLabel(item.name, viTriHangMuc + 1),
                          })}
                          onClick={() =>
                            ghi({
                              milestones: model.milestones.map((m) =>
                                m.id !== milestone.id
                                  ? m
                                  : { ...m, items: m.items.filter((it) => it.id !== item.id) },
                              ),
                            })
                          }
                        >
                          ×
                        </button>
                      </>
                    ) : (
                      <>
                        <span className="quote-item-name-text">{item.name}</span>
                        <span className="quote-item-detail">
                          {item.mode === 'hours'
                            ? `${item.hours}h × ${formatVnd(item.rate)}`
                            : t('editor.baoGia.tronGoi')}
                        </span>
                        <span className="quote-item-amount">
                          {formatVnd(totals.itemAmounts[item.id] ?? 0)}
                        </span>
                      </>
                    )}
                  </li>
                ))}
                {editable ? (
                  <li>
                    <button
                      type="button"
                      data-testid={`quote-add-item-${milestone.id}`}
                      onClick={() =>
                        ghi({
                          milestones: model.milestones.map((m) =>
                            m.id !== milestone.id
                              ? m
                              : { ...m, items: [...m.items, HANG_MUC_MOI(moiId())] },
                          ),
                        })
                      }
                    >
                      {t('editor.baoGia.themHangMuc')}
                    </button>
                  </li>
                ) : null}
              </ul>
            )}
          </section>
        )
      })}

      {editable ? (
        <button
          type="button"
          className="quote-add-milestone"
          data-testid="quote-add-milestone"
          onClick={() =>
            ghi({
              milestones: [
                ...model.milestones,
                {
                  id: idMoi('m', model.milestones.map((m) => m.id)),
                  name: t('editor.baoGia.giaiDoanMoi'),
                  items: [],
                  collapsed: false,
                },
              ],
            })
          }
        >
          {t('editor.baoGia.themGiaiDoan')}
        </button>
      ) : null}

      <dl className="quote-totals">
        <div>
          <dt>{t('editor.baoGia.tamTinh')}</dt>
          <dd data-testid="quote-subtotal">{formatVnd(totals.subtotal)}</dd>
        </div>

        {model.discount.kind !== 'none' || editable ? (
          <div>
            <dt>
              {editable ? (
                <select
                  data-testid="quote-discount-kind"
                  aria-label={t('editor.baoGia.kieuChietKhau')}
                  value={model.discount.kind}
                  onChange={(event) => {
                    // Đổi đơn vị thì con số cũ HẾT NGHĨA, phải về 0 chứ không
                    // được mang sang: 20 (phần trăm) chuyển sang "số tiền" thành
                    // 20 ₫, còn 5.000.000 (₫) chuyển sang "phần trăm" thì
                    // `computeQuote` kẹp `discountAmount` về đúng tạm tính — tức
                    // chiết khấu 100% và tổng bằng 0. Cả hai đều là con số sai
                    // in thẳng ra báo giá gửi khách.
                    ghi({
                      discount: {
                        ...model.discount,
                        kind: event.currentTarget.value as QuoteModel['discount']['kind'],
                        value: 0,
                      },
                    })
                  }}
                >
                  <option value="none">{t('editor.baoGia.khongChietKhau')}</option>
                  <option value="percent">{t('editor.baoGia.chietKhauPhanTram')}</option>
                  <option value="amount">{t('editor.baoGia.chietKhauSoTien')}</option>
                </select>
              ) : (
                model.discount.label
              )}
            </dt>
            <dd data-testid="quote-discount">
              {editable && model.discount.kind !== 'none' ? (
                <input
                  // Ô này uncontrolled (`defaultValue`, xem ghi chú kiến trúc ở
                  // đầu file). Không có `key` thì đổi đơn vị xong DOM VẪN giữ số
                  // cũ: người dùng bấm vào rồi rời đi là `onBlur` ghi thẳng số
                  // đó trở lại, xoá sạch việc reset về 0 ở trên.
                  key={model.discount.kind}
                  type="number"
                  min={0}
                  {...(model.discount.kind === 'percent' ? { max: 100, step: 'any' } : {})}
                  data-testid="quote-discount-value"
                  aria-label={t('editor.baoGia.giaTriChietKhau')}
                  defaultValue={model.discount.value}
                  onBlur={(event) => {
                    // Phần trăm kẹp 0..100 ngay lúc ghi, ĐÚNG cách ô thuế ngay
                    // dưới làm; số tiền thì không có trần.
                    const value =
                      model.discount.kind === 'percent'
                        ? phanTramTuO(event.currentTarget.value)
                        : soTuO(event.currentTarget.value)
                    if (value !== model.discount.value) ghi({ discount: { ...model.discount, value } })
                  }}
                />
              ) : null}
              {`− ${formatVnd(totals.discountAmount)}`}
            </dd>
          </div>
        ) : null}

        <div>
          <dt>
            {model.tax.label}
            {editable ? (
              <input
                type="number"
                min={0}
                max={100}
                step="any"
                data-testid="quote-tax-percent"
                aria-label={t('editor.baoGia.phanTramThue')}
                defaultValue={model.tax.percent}
                onBlur={(event) => {
                  const percent = phanTramTuO(event.currentTarget.value)
                  if (percent !== model.tax.percent) ghi({ tax: { ...model.tax, percent } })
                }}
              />
            ) : (
              ` ${model.tax.percent}%`
            )}
          </dt>
          <dd data-testid="quote-tax">{formatVnd(totals.taxAmount)}</dd>
        </div>

        {model.fees.map((fee, viTriPhi) => (
          <div key={fee.id}>
            <dt>
              {editable ? (
                <input
                  aria-label={t('editor.baoGia.tenKhoanPhi')}
                  defaultValue={fee.label}
                  placeholder={t('editor.baoGia.khoanPhi')}
                  onBlur={(event) => {
                    const label = event.currentTarget.value
                    if (label === fee.label) return
                    ghi({
                      fees: model.fees.map((item) =>
                        item.id === fee.id ? { ...item, label } : item,
                      ),
                    })
                  }}
                />
              ) : (
                fee.label
              )}
            </dt>
            <dd>
              {editable ? (
                <>
                  <input
                    type="number"
                    min={0}
                    aria-label={t('editor.baoGia.soTienCua', { ten: fee.label })}
                    defaultValue={fee.amount}
                    onBlur={(event) => {
                      const amount = soTuO(event.currentTarget.value)
                      if (amount === fee.amount) return
                      ghi({
                        fees: model.fees.map((item) =>
                          item.id === fee.id ? { ...item, amount } : item,
                        ),
                      })
                    }}
                  />
                  <button
                    type="button"
                    aria-label={t('editor.baoGia.xoaKhoanPhi', {
                      ten: rowLabel(fee.label, viTriPhi + 1),
                    })}
                    onClick={() => ghi({ fees: model.fees.filter((item) => item.id !== fee.id) })}
                  >
                    ×
                  </button>
                </>
              ) : (
                formatVnd(fee.amount)
              )}
            </dd>
          </div>
        ))}

        {editable ? (
          <div>
            <dt>
              <button
                type="button"
                data-testid="quote-add-fee"
                onClick={() =>
                  ghi({
                    fees: [
                      ...model.fees,
                      { id: idMoi('f', model.fees.map((fee) => fee.id)), label: t('editor.baoGia.phiKhac'), amount: 0 },
                    ],
                  })
                }
              >
                {t('editor.baoGia.themPhiKhac')}
              </button>
            </dt>
            <dd />
          </div>
        ) : null}

        <div className="quote-grand-total">
          <dt>{t('editor.baoGia.tong')}</dt>
          <dd data-testid="quote-total">{formatVnd(totals.total)}</dd>
        </div>
      </dl>
    </div>
  )
}
