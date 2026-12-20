import { beforeEach, describe, expect, it } from 'vitest'
import { danhDauBlockVuaChen, laBlockVuaChen, xoaBlockVuaChen } from './blockVuaChen'

describe('blockVuaChen', () => {
  beforeEach(() => {
    xoaBlockVuaChen()
  })

  it('nhận đúng block vừa được đánh dấu', () => {
    danhDauBlockVuaChen('b1')
    expect(laBlockVuaChen('b1')).toBe(true)
  })

  it('tiêu thụ ĐÚNG MỘT LẦN', () => {
    // Lần thứ hai phải là `false`: component có thể mount lại (StrictMode dựng
    // hai lượt, hoặc block re-render sau một lượt ghi CRDT) và không lần nào
    // trong số đó được phép cướp lại focus của người đang gõ ở chỗ khác.
    danhDauBlockVuaChen('b1')
    expect(laBlockVuaChen('b1')).toBe(true)
    expect(laBlockVuaChen('b1')).toBe(false)
  })

  it('không trả về true cho block khác', () => {
    danhDauBlockVuaChen('b1')
    expect(laBlockVuaChen('b2')).toBe(false)
  })

  it('hỏi khi chưa đánh dấu gì thì luôn false', () => {
    expect(laBlockVuaChen('b1')).toBe(false)
  })

  it('block khác hỏi trước KHÔNG tiêu thụ mất cờ của block đúng', () => {
    // `laBlockVuaChen` chạy trong `useEffect` của MỌI block cùng loại đang hiển
    // thị, không riêng block vừa chèn. Nếu một lượt hỏi trượt cũng xoá cờ thì
    // block đúng — mount sau nó — mất focus, và lỗi chỉ hiện khi trang đã có
    // sẵn vài block cùng loại.
    danhDauBlockVuaChen('b2')
    expect(laBlockVuaChen('b1')).toBe(false)
    expect(laBlockVuaChen('b2')).toBe(true)
  })
})
