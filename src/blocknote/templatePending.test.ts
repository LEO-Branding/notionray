import { afterEach, describe, expect, it } from 'vitest'
import { clearPendingTemplate, setPendingTemplate, takePendingTemplate } from './templatePending'

afterEach(() => clearPendingTemplate())

describe('templatePending', () => {
  it('không có gì chờ thì trả về null', () => {
    expect(takePendingTemplate('p1')).toBeNull()
  })

  it('lấy được template đã đặt cho đúng trang', () => {
    setPendingTemplate('p1', 'bao-gia')
    expect(takePendingTemplate('p1')).toBe('bao-gia')
  })

  it('TIÊU THỤ MỘT LẦN: lấy lần thứ hai trả về null', () => {
    setPendingTemplate('p1', 'bao-gia')
    takePendingTemplate('p1')
    expect(takePendingTemplate('p1')).toBeNull()
  })

  it('trang khác không lấy được, và pending vẫn còn cho đúng trang của nó', () => {
    setPendingTemplate('p1', 'bao-gia')
    expect(takePendingTemplate('p2')).toBeNull()
    expect(takePendingTemplate('p1')).toBe('bao-gia')
  })

  it('đặt pending mới ghi đè pending cũ chưa dùng', () => {
    setPendingTemplate('p1', 'bao-gia')
    setPendingTemplate('p2', 'tien-do')
    expect(takePendingTemplate('p1')).toBeNull()
    expect(takePendingTemplate('p2')).toBe('tien-do')
  })
})
