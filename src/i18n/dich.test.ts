import { describe, expect, it, vi } from 'vitest'
import type { DichVung, KhoaDich, NapVung } from './index'
import { CAC_VUNG_APP, localeHienTai, napNgonNgu, ngonNguHienTai, t, tSo } from './index'
import type en from './en/chung'

describe('t / tSo', () => {
  it('chưa nạp thì trả chính khoá', async () => {
    await napNgonNgu('en', {})
    expect(t('chung.thuNoiSuy')).toBe('chung.thuNoiSuy')
  })

  it('nạp en: đặt lang và locale', async () => {
    await napNgonNgu('en', { chung: CAC_VUNG_APP.chung })
    expect(document.documentElement.lang).toBe('en')
    expect(ngonNguHienTai()).toBe('en')
    expect(localeHienTai()).toBe('en-US')
  })

  it('nội suy và giữ {ten} khi thiếu tham số', async () => {
    await napNgonNgu('en', { chung: CAC_VUNG_APP.chung })
    expect(t('chung.thuNoiSuy', { ten: 'An' })).toBe('Hello An')
    expect(t('chung.thuNoiSuy')).toBe('Hello {ten}')
    expect(t('chung.thuNoiSuy', { khac: 'x' })).toBe('Hello {ten}')
  })

  it('số nhiều: en có one/other, vi chỉ other', async () => {
    await napNgonNgu('en', { chung: CAC_VUNG_APP.chung })
    expect(tSo('chung.soTrang', 1)).toBe('1 page')
    expect(tSo('chung.soTrang', 3)).toBe('3 pages')
    await napNgonNgu('vi', { chung: CAC_VUNG_APP.chung })
    expect(tSo('chung.soTrang', 1)).toBe('1 trang')
    expect(tSo('chung.soTrang', 3)).toBe('3 trang')
    expect(localeHienTai()).toBe('vi-VN')
    expect(t('chung.homNay', { gio: '09:00' })).toBe('Hôm nay 09:00')
  })

  it('khoá không có trả chính khoá', async () => {
    await napNgonNgu('en', { chung: CAC_VUNG_APP.chung })
    expect(t('chung.khongCo' as KhoaDich)).toBe('chung.khongCo')
  })
})

describe('napNgonNgu', () => {
  it('loader reject một lần thì thử lại và thành công', async () => {
    const nap = vi
      .fn<NapVung>()
      .mockRejectedValueOnce(new Error('mạng'))
      .mockResolvedValueOnce({ default: { thuNoiSuy: 'Hi {ten}' } })
    await napNgonNgu('en', { chung: nap })
    expect(nap).toHaveBeenCalledTimes(2)
    expect(t('chung.thuNoiSuy', { ten: 'B' })).toBe('Hi B')
  })

  it('reject hai lần thì napNgonNgu reject và giữ ngôn ngữ cũ', async () => {
    await napNgonNgu('en', {})
    const nap = vi.fn<NapVung>().mockRejectedValue(new Error('404'))
    await expect(napNgonNgu('vi', { chung: nap })).rejects.toThrow('404')
    expect(nap).toHaveBeenCalledTimes(2)
    expect(ngonNguHienTai()).toBe('en')
  })

  it('không có vùng nào vẫn đặt lang', async () => {
    await napNgonNgu('vi', {})
    expect(document.documentElement.lang).toBe('vi')
  })

  it('glob CAC_VUNG_APP khớp đủ sáu vùng cho cả hai ngôn ngữ', async () => {
    expect(Object.keys(CAC_VUNG_APP).sort()).toEqual(['chung', 'congKhai', 'dongBo', 'editor', 'khung', 'loiServer'])
    for (const lang of ['en', 'vi'] as const) {
      for (const nap of Object.values(CAC_VUNG_APP)) {
        expect((await nap(lang)).default).toBeTypeOf('object')
      }
    }
  })
})

describe('kiểu', () => {
  it('khoá sai và catalog thiếu khoá bị typecheck chặn', () => {
    // @ts-expect-error khoá không có trong CatalogEn
    t('chung.khongCo')
    // @ts-expect-error nhánh số nhiều phải đi qua tSo
    t('chung.soTrang.other')
    // @ts-expect-error thiếu homQua
    const thieu: DichVung<typeof en> = { thuNoiSuy: 'a', soTrang: { other: 'b' }, homNay: 'c' }
    expect(thieu).toBeDefined()
  })
})
