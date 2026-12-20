import type { QuoteItem, QuoteModel } from './quoteModel'

export interface QuoteTotals {
  /** Thành tiền từng hạng mục, khoá theo `item.id`. */
  itemAmounts: Record<string, number>
  /** Subtotal từng milestone, khoá theo `milestone.id`. */
  milestoneSubtotals: Record<string, number>
  subtotal: number
  discountAmount: number
  /** Tạm tính trừ chiết khấu — con số thuế được tính trên nó. */
  taxBase: number
  taxAmount: number
  feesTotal: number
  total: number
}

function thanhTien(item: QuoteItem): number {
  // `Math.round` tại ĐÂY, ngay chỗ sinh tiền, chứ không dồn về cuối: mọi con số
  // hiển thị cho khách phải là con số thật sự được cộng vào tổng, nếu không bảng
  // sẽ có hàng "cộng lại không ra tổng" mà không ai giải thích được.
  return item.mode === 'hours' ? Math.round(item.hours * item.rate) : Math.round(item.fixed)
}

/**
 * Thứ tự tính, chốt theo quy ước hoá đơn Việt Nam — CHIẾT KHẤU TRƯỚC THUẾ:
 *
 *   thành tiền → subtotal milestone → tạm tính
 *   → trừ chiết khấu → căn cứ tính thuế → thuế → cộng phí khác → TỔNG
 *
 * Phí khác nằm NGOÀI căn cứ tính thuế: chúng là khoản thu hộ/chi hộ, tính thuế
 * lên chúng là tính thuế hai lần.
 */
export function computeQuote(model: QuoteModel): QuoteTotals {
  const itemAmounts: Record<string, number> = {}
  const milestoneSubtotals: Record<string, number> = {}
  let subtotal = 0

  for (const milestone of model.milestones) {
    let subtotalMilestone = 0
    for (const item of milestone.items) {
      const amount = thanhTien(item)
      itemAmounts[item.id] = amount
      subtotalMilestone += amount
    }
    milestoneSubtotals[milestone.id] = subtotalMilestone
    subtotal += subtotalMilestone
  }

  const discountRaw =
    model.discount.kind === 'percent'
      ? Math.round((subtotal * model.discount.value) / 100)
      : model.discount.kind === 'amount'
        ? Math.round(model.discount.value)
        : 0
  // Kẹp lại: chiết khấu vượt tạm tính sẽ cho căn cứ tính thuế ÂM, kéo theo thuế
  // âm và một "tổng" nhỏ hơn 0 — con số vô nghĩa trên báo giá.
  const discountAmount = Math.min(discountRaw, subtotal)

  const taxBase = subtotal - discountAmount
  const taxAmount = Math.round((taxBase * model.tax.percent) / 100)
  const feesTotal = model.fees.reduce((sum, fee) => sum + Math.round(fee.amount), 0)

  return {
    itemAmounts,
    milestoneSubtotals,
    subtotal,
    discountAmount,
    taxBase,
    taxAmount,
    feesTotal,
    total: taxBase + taxAmount + feesTotal,
  }
}
