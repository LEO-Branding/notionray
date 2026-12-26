import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { KHOA_AM_LUONG_GOC, KHOA_CHE_DO, KHOA_GOC_NOI, KHOA_PHU_DE, KHOA_RONG_NOI, docAmLuongGoc, docCheDo, docGocNoi, docPhuDeNoi, docRongNoi, ghiAmLuongGoc, ghiCheDo, ghiGocNoi, ghiPhuDeNoi, ghiRongNoi, onCheDoDoi } from './tuyChonNoi'
import { RONG_NOI } from './KhungVideo'
import { RONG_TOI_THIEU } from './youtubeModel'

beforeEach(() => localStorage.clear())
afterEach(() => vi.restoreAllMocks())

describe('tuyChonNoi — bề rộng khung nổi', () => {
  it('chưa lưu → RONG_NOI; ghi rồi đọc lại → số nguyên đã ghi', () => {
    expect(docRongNoi()).toBe(RONG_NOI)
    ghiRongNoi(512)
    expect(docRongNoi()).toBe(512)
    expect(localStorage.getItem(KHOA_RONG_NOI)).toBe('512')
  })

  it('giá trị hỏng (chữ, NaN, dưới tối thiểu) → RONG_NOI, không ném', () => {
    localStorage.setItem(KHOA_RONG_NOI, 'abc')
    expect(docRongNoi()).toBe(RONG_NOI)
    localStorage.setItem(KHOA_RONG_NOI, String(RONG_TOI_THIEU - 1))
    expect(docRongNoi()).toBe(RONG_NOI)
    localStorage.setItem(KHOA_RONG_NOI, 'Infinity')
    expect(docRongNoi()).toBe(RONG_NOI)
  })

  it('storage bị chặn (ném) → đọc trả mặc định, ghi không ném', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked') })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked') })
    expect(docRongNoi()).toBe(RONG_NOI)
    expect(() => ghiRongNoi(400)).not.toThrow()
    expect(docPhuDeNoi()).toEqual({ goc: true, viet: true })
    expect(() => ghiPhuDeNoi({ goc: false, viet: true })).not.toThrow()
  })
})

describe('tuyChonNoi — phụ đề hiện trên khung nổi', () => {
  it('chưa lưu → cả hai bật; ghi rồi đọc lại đúng từng cờ', () => {
    expect(docPhuDeNoi()).toEqual({ goc: true, viet: true })
    ghiPhuDeNoi({ goc: false, viet: true })
    expect(docPhuDeNoi()).toEqual({ goc: false, viet: true })
    ghiPhuDeNoi({ goc: false, viet: false })
    expect(docPhuDeNoi()).toEqual({ goc: false, viet: false })
  })

  it('JSON hỏng hoặc thiếu cờ → cờ thiếu mặc định bật', () => {
    localStorage.setItem(KHOA_PHU_DE, '{')
    expect(docPhuDeNoi()).toEqual({ goc: true, viet: true })
    localStorage.setItem(KHOA_PHU_DE, JSON.stringify({ goc: false }))
    expect(docPhuDeNoi()).toEqual({ goc: false, viet: true })
    localStorage.setItem(KHOA_PHU_DE, JSON.stringify({ goc: 'no', viet: 0 }))
    expect(docPhuDeNoi()).toEqual({ goc: true, viet: true })
  })
})

describe('cheDo', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    localStorage.clear()
    ghiCheDo('xem')
  })

  it('chua luu thi xem; ghi nghe roi doc lai nghe', () => {
    expect(docCheDo()).toBe('xem')
    ghiCheDo('nghe')
    expect(docCheDo()).toBe('nghe')
    expect(localStorage.getItem(KHOA_CHE_DO)).toBe('nghe')
    expect(KHOA_CHE_DO).toBe('youtube.cheDo')
  })

  it('gia tri hong thi xem', () => {
    for (const xau of ['', 'NGHE', 'listen', '{"x":1}']) {
      localStorage.setItem(KHOA_CHE_DO, xau)
      expect(docCheDo(), xau).toBe('xem')
    }
  })

  it('storage bi chan', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked') })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked') })
    expect(docCheDo()).toBe('xem')
    expect(() => ghiCheDo('nghe')).not.toThrow()
    expect(docCheDo()).toBe('nghe')
    vi.restoreAllMocks()
    ghiCheDo('xem')
    expect(docCheDo()).toBe('xem')
    expect(localStorage.getItem(KHOA_CHE_DO)).toBe('xem')
  })

  it('bao nguoi nghe khi doi', () => {
    const fn = vi.fn()
    const huy = onCheDoDoi(fn)
    ghiCheDo('nghe')
    expect(fn).toHaveBeenCalledTimes(1)
    ghiCheDo('nghe')
    expect(fn).toHaveBeenCalledTimes(1)
    huy()
    ghiCheDo('xem')
    expect(fn).toHaveBeenCalledTimes(1)
  })
})

describe('tuyChonNoi — Xem/Nghe changed in another tab', () => {
  const tuTabKhac = (key: string | null) => window.dispatchEvent(new StorageEvent('storage', { key }))

  it('notifies while subscribed, for this key and for a full clear only', () => {
    const fn = vi.fn()
    const huy = onCheDoDoi(fn)
    tuTabKhac(KHOA_CHE_DO)
    expect(fn).toHaveBeenCalledTimes(1)
    tuTabKhac(KHOA_PHU_DE)
    expect(fn).toHaveBeenCalledTimes(1)
    tuTabKhac(null)
    expect(fn).toHaveBeenCalledTimes(2)
    huy()
    tuTabKhac(KHOA_CHE_DO)
    expect(fn).toHaveBeenCalledTimes(2)
  })

  it('one event reaches each subscriber once, and unsubscribing one keeps the other', () => {
    const a = vi.fn()
    const b = vi.fn()
    const huyA = onCheDoDoi(a)
    const huyB = onCheDoDoi(b)
    tuTabKhac(KHOA_CHE_DO)
    expect([a.mock.calls.length, b.mock.calls.length]).toEqual([1, 1])
    huyA()
    tuTabKhac(KHOA_CHE_DO)
    expect([a.mock.calls.length, b.mock.calls.length]).toEqual([1, 2])
    huyB()
  })
})

describe('tuyChonNoi — original-track level while the dub speaks', () => {
  it('absent → 0 (original muted); written value reads back as an integer', () => {
    expect(docAmLuongGoc()).toBe(0)
    ghiAmLuongGoc(40)
    expect(docAmLuongGoc()).toBe(40)
    expect(localStorage.getItem(KHOA_AM_LUONG_GOC)).toBe('40')
  })

  it('invalid value (text, out of 0–100, Infinity) → 0', () => {
    for (const xau of ['abc', '150', '-3', 'Infinity', '']) {
      localStorage.setItem(KHOA_AM_LUONG_GOC, xau)
      expect(docAmLuongGoc(), xau).toBe(0)
    }
  })

  it('storage blocked → 0 on read, no throw on write', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked') })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked') })
    expect(docAmLuongGoc()).toBe(0)
    expect(() => ghiAmLuongGoc(30)).not.toThrow()
  })
})

describe('tuyChonNoi — góc neo khung nổi', () => {
  it('absent → bottom-right; written corner reads back', () => {
    expect(docGocNoi()).toBe('duoi-phai')
    ghiGocNoi('duoi-trai')
    expect(docGocNoi()).toBe('duoi-trai')
    expect(localStorage.getItem(KHOA_GOC_NOI)).toBe('duoi-trai')
  })

  it('unknown value → bottom-right', () => {
    localStorage.setItem(KHOA_GOC_NOI, 'tren-trai')
    expect(docGocNoi()).toBe('duoi-phai')
  })

  it('storage blocked → bottom-right on read, no throw on write', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    expect(docGocNoi()).toBe('duoi-phai')
    expect(() => ghiGocNoi('duoi-trai')).not.toThrow()
  })
})
