import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ChonNgonNgu from './ChonNgonNgu'
import { ngonNguHienTai } from '../i18n'
import { dungNgonNgu } from '../test/ngonNgu'

const nhan = 'Language / Ngôn ngữ'

describe('ChonNgonNgu', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => {
    vi.restoreAllMocks()
    return dungNgonNgu('vi')
  })

  it('liệt kê English và Tiếng Việt, chọn sẵn ngôn ngữ đang dùng', () => {
    render(<ChonNgonNgu taiLai={() => {}} />)
    const o = screen.getByRole('combobox', { name: nhan }) as HTMLSelectElement
    expect(Array.from(o.options).map((x) => x.text)).toEqual(['English', 'Tiếng Việt'])
    expect(o.value).toBe(ngonNguHienTai())
  })

  it('đổi sang en → lưu khoá notion-test:lang và tải lại đúng một lần', async () => {
    const taiLai = vi.fn()
    render(<ChonNgonNgu taiLai={taiLai} />)
    await userEvent.selectOptions(screen.getByRole('combobox', { name: nhan }), 'en')
    expect(localStorage.getItem('notion-test:lang')).toBe('en')
    expect(taiLai).toHaveBeenCalledTimes(1)
  })

  it('có class riêng và title song ngữ, không dùng nút 28px', () => {
    render(<ChonNgonNgu taiLai={() => {}} />)
    const o = screen.getByRole('combobox', { name: nhan })
    expect(o).toHaveClass('chon-ngon-ngu')
    expect(o).not.toHaveClass('sidebar-tool-button')
    expect(o).toHaveAttribute('title', nhan)
  })

  it('storage bị chặn → không tải lại, điều hướng tới URL có ?lang= giữ tham số khác và hash', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    window.history.replaceState(null, '', '/x?a=1#h')
    const taiLai = vi.fn()
    const diToiUrl = vi.fn()
    render(<ChonNgonNgu taiLai={taiLai} diToiUrl={diToiUrl} />)
    await userEvent.selectOptions(screen.getByRole('combobox', { name: nhan }), 'en')
    expect(taiLai).not.toHaveBeenCalled()
    expect(diToiUrl).toHaveBeenCalledTimes(1)
    const u = new URL(diToiUrl.mock.calls[0][0])
    expect(u.searchParams.get('lang')).toBe('en')
    expect(u.searchParams.get('a')).toBe('1')
    expect(u.hash).toBe('#h')
    window.history.replaceState(null, '', '/')
  })

  it('chọn đúng ngôn ngữ đang dùng → không tải lại', async () => {
    const taiLai = vi.fn()
    render(<ChonNgonNgu taiLai={taiLai} />)
    await userEvent.selectOptions(screen.getByRole('combobox', { name: nhan }), ngonNguHienTai())
    expect(taiLai).not.toHaveBeenCalled()
  })
})
