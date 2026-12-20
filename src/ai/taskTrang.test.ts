import { describe, expect, it } from 'vitest'
import { docTaskTrang, tomTatTask, type TaskTrang } from './taskTrang'

const t = (id: string, trangThai: TaskTrang['trangThai'], loi: string | null = null): TaskTrang =>
  ({ id, loai: 'viet_bai', trangThai, loi, createdAt: '2026-09-07T00:00:00.000Z' })

describe('tomTatTask', () => {
  it('có task cho/dang_chay → dang_chay, kể cả khi task mới nhất là loi', () => {
    expect(tomTatTask([t('a', 'loi', 'x'), t('b', 'cho')], new Set())).toEqual({ loai: 'dang_chay' })
    expect(tomTatTask([t('b', 'dang_chay')], new Set())).toEqual({ loai: 'dang_chay' })
  })
  it('không task sống, task mới nhất (đầu mảng) là loi và chưa ẩn → loi kèm thông báo', () => {
    expect(tomTatTask([t('a', 'loi', 'Worker không phản hồi'), t('b', 'xong')], new Set()))
      .toEqual({ loai: 'loi', id: 'a', thongBao: 'Worker không phản hồi' })
    expect(tomTatTask([t('a', 'loi', null)], new Set())?.loai).toBe('loi')
  })
})

describe('docTaskTrang', () => {
  const tho = (loi: unknown) => ({ id: 'a', trangThai: 'loi', loi, createdAt: '2026-09-07T00:00:00.000Z' })
  it('legacy sweeper text "Flywheel không phản hồi" → current "Worker không phản hồi"', () => {
    expect(docTaskTrang(tho('Flywheel không phản hồi'))?.loi).toBe('Worker không phản hồi')
  })
  it('other messages and codes pass through unchanged', () => {
    expect(docTaskTrang(tho('store_failed'))?.loi).toBe('store_failed')
    expect(docTaskTrang(tho('constructor'))?.loi).toBe('constructor')
    expect(docTaskTrang(tho(''))?.loi).toBeNull()
  })
  it('keeps a known loai and maps a missing or unknown one to null', () => {
    const base = { id: 'a', trangThai: 'xong', loi: null, createdAt: '2026-09-07T00:00:00.000Z' }
    expect(docTaskTrang({ ...base, loai: 'long_tieng' })?.loai).toBe('long_tieng')
    expect(docTaskTrang({ ...base, loai: 'phu_de' })?.loai).toBe('phu_de')
    expect(docTaskTrang(base)?.loai).toBeNull()
    expect(docTaskTrang({ ...base, loai: 'constructor' })?.loai).toBeNull()
  })
  it('task loi đã ẩn, hoặc mới nhất là xong, hoặc rỗng → null', () => {
    expect(tomTatTask([t('a', 'loi', 'x')], new Set(['a']))).toBeNull()
    expect(tomTatTask([t('b', 'xong'), t('a', 'loi', 'x')], new Set())).toBeNull()
    expect(tomTatTask([], new Set())).toBeNull()
  })
})
