import { describe, expect, it } from 'vitest'
import { computeQuote } from './quoteCalc'
import { EMPTY_QUOTE, type QuoteModel } from './quoteModel'

function baoGia(patch: Partial<QuoteModel>): QuoteModel {
  return { ...EMPTY_QUOTE, ...patch }
}

const HAI_GIAI_DOAN = baoGia({
  milestones: [
    {
      id: 'm1',
      name: 'Giai đoạn 1',
      collapsed: false,
      items: [
        { id: 'i1', name: 'Thiết kế DB', mode: 'hours', hours: 8, rate: 500000, fixed: 0, note: '' },
        { id: 'i2', name: 'Auth', mode: 'hours', hours: 16, rate: 500000, fixed: 0, note: '' },
      ],
    },
    {
      id: 'm2',
      name: 'Giai đoạn 2',
      collapsed: false,
      items: [
        { id: 'i3', name: 'Báo cáo', mode: 'fixed', hours: 0, rate: 0, fixed: 20000000, note: '' },
      ],
    },
  ],
})

describe('computeQuote', () => {
  it('hạng mục theo giờ tính hours × rate', () => {
    const totals = computeQuote(HAI_GIAI_DOAN)
    expect(totals.itemAmounts.i1).toBe(4000000)
    expect(totals.itemAmounts.i2).toBe(8000000)
  })

  it('hạng mục trọn gói lấy thẳng fixed, bỏ qua hours/rate', () => {
    const model = baoGia({
      milestones: [
        {
          id: 'm1',
          name: '',
          collapsed: false,
          items: [
            { id: 'i1', name: '', mode: 'fixed', hours: 99, rate: 99, fixed: 7000000, note: '' },
          ],
        },
      ],
    })
    expect(computeQuote(model).itemAmounts.i1).toBe(7000000)
  })

  it('subtotal từng milestone là tổng hạng mục con', () => {
    const totals = computeQuote(HAI_GIAI_DOAN)
    expect(totals.milestoneSubtotals.m1).toBe(12000000)
    expect(totals.milestoneSubtotals.m2).toBe(20000000)
  })

  it('tạm tính là tổng mọi milestone', () => {
    expect(computeQuote(HAI_GIAI_DOAN).subtotal).toBe(32000000)
  })

  it('milestone rỗng có subtotal 0 và không làm hỏng tạm tính', () => {
    const model = baoGia({
      milestones: [...HAI_GIAI_DOAN.milestones, { id: 'm3', name: 'Trống', items: [], collapsed: false }],
    })
    const totals = computeQuote(model)
    expect(totals.milestoneSubtotals.m3).toBe(0)
    expect(totals.subtotal).toBe(32000000)
  })

  it('không chiết khấu: căn cứ tính thuế bằng tạm tính, thuế 8%', () => {
    const totals = computeQuote(HAI_GIAI_DOAN)
    expect(totals.discountAmount).toBe(0)
    expect(totals.taxBase).toBe(32000000)
    expect(totals.taxAmount).toBe(2560000)
    expect(totals.total).toBe(34560000)
  })

  // CHỐT QUY ƯỚC: chiết khấu TRƯỚC thuế. Đảo thứ tự làm test này đỏ.
  it('chiết khấu phần trăm trừ vào tạm tính TRƯỚC khi tính thuế', () => {
    const model = baoGia({
      ...HAI_GIAI_DOAN,
      discount: { kind: 'percent', value: 10, label: 'Khách quen' },
    })
    const totals = computeQuote(model)
    expect(totals.discountAmount).toBe(3200000)
    expect(totals.taxBase).toBe(28800000)
    expect(totals.taxAmount).toBe(2304000)
    expect(totals.total).toBe(31104000)
  })

  it('chiết khấu số tiền tuyệt đối trừ đúng số đó', () => {
    const model = baoGia({
      ...HAI_GIAI_DOAN,
      discount: { kind: 'amount', value: 2000000, label: '' },
    })
    const totals = computeQuote(model)
    expect(totals.discountAmount).toBe(2000000)
    expect(totals.taxBase).toBe(30000000)
  })

  it('chiết khấu lớn hơn tạm tính bị kẹp lại, căn cứ tính thuế không âm', () => {
    const model = baoGia({
      ...HAI_GIAI_DOAN,
      discount: { kind: 'amount', value: 999000000, label: '' },
    })
    const totals = computeQuote(model)
    expect(totals.discountAmount).toBe(32000000)
    expect(totals.taxBase).toBe(0)
    expect(totals.taxAmount).toBe(0)
    expect(totals.total).toBe(0)
  })

  it('phí khác cộng SAU thuế, không bị tính thuế', () => {
    const model = baoGia({
      ...HAI_GIAI_DOAN,
      fees: [{ id: 'f1', label: 'Phí triển khai', amount: 1000000 }],
    })
    const totals = computeQuote(model)
    expect(totals.feesTotal).toBe(1000000)
    expect(totals.taxAmount).toBe(2560000)
    expect(totals.total).toBe(35560000)
  })

  it('số giờ lẻ cho ra thành tiền ĐÚNG, vẫn tròn đồng', () => {
    const model = baoGia({
      milestones: [
        {
          id: 'm1',
          name: '',
          collapsed: false,
          items: [
            { id: 'i1', name: '', mode: 'hours', hours: 8.5, rate: 500000, fixed: 0, note: '' },
          ],
        },
      ],
      tax: { label: 'VAT', percent: 0 },
    })
    const totals = computeQuote(model)

    // Canh HỢP ĐỒNG CỦA TẦNG TÍNH: `thanhTien` làm tròn TÍCH (hours × rate),
    // không làm tròn số giờ. Chỗ từng làm tròn số giờ là `parseQuote` và ô
    // nhập — hai chỗ đó có test riêng ở `quoteModel.test.ts` /
    // `QuoteTable.test.tsx`; test này KHÔNG canh chúng.
    expect(totals.itemAmounts.i1).toBe(4250000)
    expect(totals.subtotal).toBe(4250000)
    expect(Number.isInteger(totals.total)).toBe(true)
  })

  it('chiết khấu phần trăm lẻ tính đúng', () => {
    const model = baoGia({
      milestones: [
        {
          id: 'm1',
          name: '',
          collapsed: false,
          items: [
            { id: 'i1', name: '', mode: 'fixed', hours: 0, rate: 0, fixed: 100000000, note: '' },
          ],
        },
      ],
      discount: { kind: 'percent', value: 2.5, label: 'Chiết khấu' },
      tax: { label: 'VAT', percent: 0 },
    })

    // 2,5% của 100 triệu = 2.500.000. Cũng chỉ canh tầng tính — `computeQuote`
    // vốn chưa bao giờ làm tròn phần trăm; chỗ hỏng là parse và ô nhập.
    expect(computeQuote(model).discountAmount).toBe(2500000)
  })

  it('làm tròn về đồng, không để lại phần thập phân', () => {
    const model = baoGia({
      milestones: [
        {
          id: 'm1',
          name: '',
          collapsed: false,
          items: [
            { id: 'i1', name: '', mode: 'hours', hours: 3, rate: 333333, fixed: 0, note: '' },
          ],
        },
      ],
      tax: { label: 'VAT', percent: 8 },
    })
    const totals = computeQuote(model)
    expect(Number.isInteger(totals.taxAmount)).toBe(true)
    expect(Number.isInteger(totals.total)).toBe(true)
  })

  it('báo giá rỗng cho mọi con số bằng 0', () => {
    const totals = computeQuote(EMPTY_QUOTE)
    expect(totals).toMatchObject({
      subtotal: 0,
      discountAmount: 0,
      taxBase: 0,
      taxAmount: 0,
      feesTotal: 0,
      total: 0,
    })
  })
})
