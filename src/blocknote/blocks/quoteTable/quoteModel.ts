/**
 * Model của block `quoteTable`.
 *
 * Cấu trúc là milestone LỒNG hạng mục (không phải bảng phẳng có cột giai đoạn):
 * khách đọc báo giá cần thấy rõ từng giai đoạn bao nhiêu tiền để chốt điều khoản
 * thanh toán theo đợt.
 *
 * Mọi số tiền là SỐ NGUYÊN ĐỒNG. Không giữ số thực trung gian rồi làm tròn ở
 * cuối — sai một đồng trên hoá đơn thật là lỗi thật.
 */

export type QuoteItemMode = 'hours' | 'fixed'
export type QuoteDiscountKind = 'none' | 'percent' | 'amount'

export interface QuoteItem {
  id: string
  name: string
  mode: QuoteItemMode
  /** Dùng khi `mode === 'hours'`. */
  hours: number
  /** Đồng mỗi giờ; dùng khi `mode === 'hours'`. */
  rate: number
  /** Dùng khi `mode === 'fixed'`. */
  fixed: number
  note: string
}

export interface QuoteMilestone {
  id: string
  name: string
  items: QuoteItem[]
  collapsed: boolean
}

export interface QuoteDiscount {
  kind: QuoteDiscountKind
  /** Phần trăm khi `kind === 'percent'`, số tiền khi `kind === 'amount'`. */
  value: number
  label: string
}

export interface QuoteTax {
  label: string
  /** 0..100. */
  percent: number
}

export interface QuoteFee {
  id: string
  label: string
  amount: number
}

export interface QuoteModel {
  /** Chỉ VND đợt này; giữ trường để mở rộng mà không phải migrate dữ liệu. */
  currency: 'VND'
  milestones: QuoteMilestone[]
  discount: QuoteDiscount
  tax: QuoteTax
  fees: QuoteFee[]
  note: string
}

export const EMPTY_QUOTE: QuoteModel = {
  currency: 'VND',
  milestones: [],
  discount: { kind: 'none', value: 0, label: 'Chiết khấu' },
  tax: { label: 'VAT', percent: 8 },
  fees: [],
  note: '',
}

const MODES: readonly QuoteItemMode[] = ['hours', 'fixed']
const DISCOUNT_KINDS: readonly QuoteDiscountKind[] = ['none', 'percent', 'amount']

function asString(value: unknown, mac = ''): string {
  return typeof value === 'string' ? value : mac
}

/** Số TIỀN không âm, không NaN/Infinity, làm tròn về số nguyên đồng. */
function asAmount(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return 0
  return Math.round(value)
}

/**
 * ĐẠI LƯỢNG KHÔNG PHẢI TIỀN (số giờ, phần trăm): không âm, giữ tối đa 2 chữ số
 * thập phân.
 *
 * Đừng dùng `asAmount` cho những trường này. Làm tròn về số nguyên ở đây làm
 * sai tiền thật: 8,5 giờ thành 9 giờ, chiết khấu 2,5% thành 3% (lệch 500.000đ
 * trên một báo giá 100 triệu). Tệ hơn, ô nhập là uncontrolled nên vẫn hiện
 * "8.5" trong khi tổng đã tính theo 9 — hai con số mâu thuẫn trên cùng bảng.
 *
 * Tiền vẫn tròn đồng: `quoteCalc.thanhTien` đã `Math.round(hours * rate)` ngay
 * chỗ sinh tiền, nên phần thập phân của số giờ không bao giờ rò ra tổng.
 */
function asQuantity(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return 0
  return Math.round(value * 100) / 100
}

function asItem(value: unknown): QuoteItem | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  if (typeof record.id !== 'string') return null
  return {
    id: record.id,
    name: asString(record.name),
    mode: MODES.includes(record.mode as QuoteItemMode) ? (record.mode as QuoteItemMode) : 'hours',
    hours: asQuantity(record.hours),
    rate: asAmount(record.rate),
    fixed: asAmount(record.fixed),
    note: asString(record.note),
  }
}

function asMilestone(value: unknown): QuoteMilestone | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  if (typeof record.id !== 'string') return null
  const items = Array.isArray(record.items)
    ? record.items.map(asItem).filter((item): item is QuoteItem => item !== null)
    : []
  return {
    id: record.id,
    name: asString(record.name),
    items,
    collapsed: record.collapsed === true,
  }
}

export function parseQuote(data: unknown): QuoteModel {
  if (typeof data !== 'string' || data === '') return EMPTY_QUOTE

  let raw: unknown
  try {
    raw = JSON.parse(data)
  } catch {
    return EMPTY_QUOTE
  }
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return EMPTY_QUOTE

  const record = raw as Record<string, unknown>
  const discountRaw = (record.discount ?? {}) as Record<string, unknown>
  const taxRaw = (record.tax ?? {}) as Record<string, unknown>
  const discountKind: QuoteDiscountKind = DISCOUNT_KINDS.includes(
    discountRaw.kind as QuoteDiscountKind,
  )
    ? (discountRaw.kind as QuoteDiscountKind)
    : 'none'

  return {
    currency: 'VND',
    milestones: Array.isArray(record.milestones)
      ? record.milestones.map(asMilestone).filter((m): m is QuoteMilestone => m !== null)
      : [],
    discount: {
      kind: discountKind,
      // MỘT field `value`, HAI đơn vị: phần trăm giữ thập phân, số tiền tròn
      // đồng. Đọc theo `kind` chứ không dùng chung một hàm.
      value: discountKind === 'percent' ? asQuantity(discountRaw.value) : asAmount(discountRaw.value),
      label: asString(discountRaw.label, 'Chiết khấu'),
    },
    tax: {
      label: asString(taxRaw.label, 'VAT'),
      percent:
        typeof taxRaw.percent === 'number' && Number.isFinite(taxRaw.percent)
          ? Math.min(100, Math.max(0, taxRaw.percent))
          : 8,
    },
    fees: Array.isArray(record.fees)
      ? record.fees
          .map((fee): QuoteFee | null => {
            if (fee === null || typeof fee !== 'object') return null
            const f = fee as Record<string, unknown>
            if (typeof f.id !== 'string') return null
            return { id: f.id, label: asString(f.label), amount: asAmount(f.amount) }
          })
          .filter((fee): fee is QuoteFee => fee !== null)
      : [],
    note: asString(record.note),
  }
}

export function serializeQuote(model: QuoteModel): string {
  return JSON.stringify(model)
}

const DINH_DANG_VND = new Intl.NumberFormat('vi-VN')

export function formatVnd(amount: number): string {
  return DINH_DANG_VND.format(amount)
}
