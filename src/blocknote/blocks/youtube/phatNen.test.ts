import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  baoTrangThai,
  dangKyDieuKhien,
  dong,
  giao,
  huyDangKyDieuKhien,
  layPhatNen,
  onPhatNenDoi,
  phat,
  tamDung,
  traVe,
  tua,
  type DuLieuPhatNen,
} from './phatNen'
import type { Dubtrack } from './youtubeModel'

function duLieu(batDauMs = 1500): DuLieuPhatNen {
  return {
    pageId: 'p1',
    videoId: 'v1',
    giong: 'g1',
    nhanGiong: 'Ten · loai',
    dubtrack: {} as Dubtrack,
    doan: [],
    batDauMs,
  }
}

function dieuKhienGia(thoiGianMs = 0) {
  return {
    layThoiGianMs: vi.fn(() => thoiGianMs),
    tamDung: vi.fn(),
    tua: vi.fn(),
    phat: vi.fn(),
  }
}

const TT = { dangChay: true, thoiGianMs: 10, thoiLuongMs: 100, coLongTieng: true, amBiChan: false }

describe('phatNen', () => {
  afterEach(() => {
    dong()
    dangKyDieuKhien(null)
  })

  it('giao dat du lieu va trang thai dau', () => {
    const fn = vi.fn()
    const huy = onPhatNenDoi(fn)
    const d = duLieu()
    giao(d)
    const s = layPhatNen()
    expect(s?.duLieu).toBe(d)
    expect(s?.trangThai).toEqual({
      dangChay: false,
      thoiGianMs: d.batDauMs,
      thoiLuongMs: 0,
      coLongTieng: false,
      amBiChan: false,
    })
    expect(fn).toHaveBeenCalledTimes(1)
    huy()
  })

  it('giao thay ban cu', () => {
    giao(duLieu())
    const phien1 = layPhatNen()!.phien
    const d2 = { ...duLieu(), videoId: 'v2' }
    giao(d2)
    expect(layPhatNen()!.duLieu).toBe(d2)
    expect(layPhatNen()!.phien).toBeGreaterThan(phien1)
  })

  it('snapshot on dinh', () => {
    giao(duLieu())
    expect(layPhatNen()).toBe(layPhatNen())
    baoTrangThai(TT)
    const truoc = layPhatNen()
    const fn = vi.fn()
    const huy = onPhatNenDoi(fn)
    baoTrangThai({ ...TT })
    expect(fn).not.toHaveBeenCalled()
    expect(layPhatNen()).toBe(truoc)
    baoTrangThai({ ...TT, thoiGianMs: 11 })
    expect(fn).toHaveBeenCalledTimes(1)
    expect(layPhatNen()).not.toBe(truoc)
    expect(layPhatNen()!.trangThai.thoiGianMs).toBe(11)
    huy()
  })

  it('lenh chuyen cho dieu khien', () => {
    expect(() => {
      phat()
      tamDung()
      tua(1)
    }).not.toThrow()
    giao(duLieu())
    expect(() => {
      phat()
      tamDung()
      tua(1)
    }).not.toThrow()
    const fake = dieuKhienGia()
    dangKyDieuKhien({ current: fake })
    phat()
    tamDung()
    tua(5000)
    expect(fake.phat).toHaveBeenCalledTimes(1)
    expect(fake.tamDung).toHaveBeenCalledTimes(1)
    expect(fake.tua).toHaveBeenCalledWith(5000)
  })

  it('traVe tra vi tri va xoa', () => {
    giao(duLieu())
    dangKyDieuKhien({ current: dieuKhienGia(42_000) })
    expect(traVe()).toBe(42_000)
    expect(layPhatNen()).toBeNull()

    giao(duLieu())
    baoTrangThai(TT)
    dangKyDieuKhien(null)
    expect(traVe()).toBe(10)
    expect(layPhatNen()).toBeNull()

    expect(traVe()).toBe(0)
  })

  it('dong xoa va bao', () => {
    giao(duLieu())
    const fn = vi.fn()
    const huy = onPhatNenDoi(fn)
    dong()
    expect(layPhatNen()).toBeNull()
    expect(fn).toHaveBeenCalledTimes(1)
    dong()
    expect(fn).toHaveBeenCalledTimes(1)
    huy()
  })

  it('huyDangKyDieuKhien chi go dang ky cua chinh ref do', () => {
    const cu = { current: dieuKhienGia() }
    const moi = { current: dieuKhienGia() }
    dangKyDieuKhien(cu)
    dangKyDieuKhien(moi)
    huyDangKyDieuKhien(cu)
    phat()
    expect(moi.current.phat).toHaveBeenCalledTimes(1)
    huyDangKyDieuKhien(moi)
    phat()
    expect(moi.current.phat).toHaveBeenCalledTimes(1)
  })
})
