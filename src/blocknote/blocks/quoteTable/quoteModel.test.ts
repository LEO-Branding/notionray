import { describe, expect, it } from 'vitest'
import { EMPTY_QUOTE, formatVnd, parseQuote, serializeQuote } from './quoteModel'

describe('parseQuote', () => {
  it('chuỗi rỗng trả về báo giá mặc định', () => {
    expect(parseQuote('')).toEqual(EMPTY_QUOTE)
  })

  it('JSON hỏng trả về mặc định, không ném', () => {
    expect(() => parseQuote('{hỏng')).not.toThrow()
    expect(parseQuote('{hỏng')).toEqual(EMPTY_QUOTE)
  })

  it('đọc đủ milestone lồng hạng mục', () => {
    const data = JSON.stringify({
      milestones: [
        {
          id: 'm1',
          name: 'Giai đoạn 1',
          collapsed: false,
          items: [
            { id: 'i1', name: 'Thiết kế DB', mode: 'hours', hours: 8, rate: 500000, fixed: 0, note: '' },
          ],
        },
      ],
    })
    const model = parseQuote(data)
    expect(model.milestones).toHaveLength(1)
    expect(model.milestones[0].items[0]).toEqual({
      id: 'i1',
      name: 'Thiết kế DB',
      mode: 'hours',
      hours: 8,
      rate: 500000,
      fixed: 0,
      note: '',
    })
  })

  it('số âm bị kẹp về 0 (không có hạng mục âm)', () => {
    const data = JSON.stringify({
      milestones: [
        { id: 'm1', name: '', items: [{ id: 'i1', name: '', mode: 'hours', hours: -5, rate: -1, fixed: -9 }] },
      ],
    })
    const item = parseQuote(data).milestones[0].items[0]
    expect(item).toMatchObject({ hours: 0, rate: 0, fixed: 0 })
  })

  it('giá trị không phải số quy về 0', () => {
    const data = JSON.stringify({
      milestones: [
        { id: 'm1', name: '', items: [{ id: 'i1', name: '', mode: 'fixed', fixed: 'nhiều' }] },
      ],
    })
    expect(parseQuote(data).milestones[0].items[0].fixed).toBe(0)
  })

  it('mode lạ quy về "hours"', () => {
    const data = JSON.stringify({
      milestones: [{ id: 'm1', name: '', items: [{ id: 'i1', name: '', mode: 'đổi chác' }] }],
    })
    expect(parseQuote(data).milestones[0].items[0].mode).toBe('hours')
  })

  it('thuế phần trăm bị kẹp trong khoảng 0..100', () => {
    expect(parseQuote(JSON.stringify({ tax: { label: 'VAT', percent: 250 } })).tax.percent).toBe(100)
    expect(parseQuote(JSON.stringify({ tax: { label: 'VAT', percent: -5 } })).tax.percent).toBe(0)
  })

  it('thiếu tax thì lấy mặc định VAT 8%', () => {
    expect(parseQuote('{}').tax).toEqual({ label: 'VAT', percent: 8 })
  })

  it('discount kind lạ quy về "none"', () => {
    const data = JSON.stringify({ discount: { kind: 'quà tặng', value: 10, label: '' } })
    expect(parseQuote(data).discount.kind).toBe('none')
  })

  it('hạng mục không phải object bị loại bỏ', () => {
    const data = JSON.stringify({
      milestones: [{ id: 'm1', name: '', items: ['rác', null, { id: 'i1', name: 'Giữ' }] }],
    })
    expect(parseQuote(data).milestones[0].items.map((i) => i.id)).toEqual(['i1'])
  })
})

describe('serializeQuote', () => {
  it('serialize rồi parse trả lại đúng model', () => {
    const model = {
      ...EMPTY_QUOTE,
      milestones: [
        {
          id: 'm1',
          name: 'GĐ1',
          collapsed: false,
          items: [
            { id: 'i1', name: 'A', mode: 'fixed' as const, hours: 0, rate: 0, fixed: 1000, note: '' },
          ],
        },
      ],
    }
    expect(parseQuote(serializeQuote(model))).toEqual(model)
  })
})

describe('formatVnd', () => {
  it('chèn dấu phân cách hàng nghìn kiểu Việt Nam', () => {
    // ` `/`.` tuỳ ICU — chỉ chốt việc số được nhóm lại, không chốt ký tự.
    expect(formatVnd(34560000).replace(/\D/g, '')).toBe('34560000')
    expect(formatVnd(34560000)).not.toBe('34560000')
  })

  it('số 0 hiện "0"', () => {
    expect(formatVnd(0)).toBe('0')
  })
})

// ---------------------------------------------------------------------------
// Đại lượng KHÔNG phải tiền từng dùng chung `asAmount` với tiền, nên bị làm tròn
// về số nguyên: 8,5 giờ thành 9 (tổng lệch 250.000đ trên đơn giá 500k), chiết
// khấu 2,5% thành 3% (lệch 500.000đ trên báo giá 100 triệu). Tiền thì vẫn phải
// tròn đồng — hai luật khác nhau, đừng gộp lại.
// ---------------------------------------------------------------------------
describe('parseQuote — giữ thập phân cho đại lượng không phải tiền', () => {
  const doc = (patch: Record<string, unknown>) => JSON.stringify(patch)

  it('số giờ giữ nguyên phần thập phân', () => {
    const model = parseQuote(
      doc({
        milestones: [
          {
            id: 'm1',
            name: '',
            collapsed: false,
            items: [{ id: 'i1', name: '', mode: 'hours', hours: 8.5, rate: 500000, fixed: 0 }],
          },
        ],
      }),
    )
    expect(model.milestones[0].items[0].hours).toBe(8.5)
  })

  it('chiết khấu PHẦN TRĂM giữ thập phân', () => {
    const model = parseQuote(doc({ discount: { kind: 'percent', value: 2.5, label: 'CK' } }))
    expect(model.discount.value).toBe(2.5)
  })

  it('chiết khấu SỐ TIỀN vẫn tròn đồng', () => {
    const model = parseQuote(doc({ discount: { kind: 'amount', value: 1500.6, label: 'CK' } }))
    expect(model.discount.value).toBe(1501)
  })

  it('đơn giá và giá trọn gói vẫn tròn đồng', () => {
    const model = parseQuote(
      doc({
        milestones: [
          {
            id: 'm1',
            name: '',
            collapsed: false,
            items: [{ id: 'i1', name: '', mode: 'fixed', hours: 0, rate: 100.4, fixed: 999.5 }],
          },
        ],
      }),
    )
    expect(model.milestones[0].items[0].rate).toBe(100)
    expect(model.milestones[0].items[0].fixed).toBe(1000)
  })
})
