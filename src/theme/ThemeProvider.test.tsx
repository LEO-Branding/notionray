import { render, screen, fireEvent } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { installDefaultMatchMedia } from '../test/blocknoteJsdomPolyfills'
import { THEME_STORAGE_KEY } from './themePreference'
import { ThemeProvider, useTheme } from './ThemeProvider'

installDefaultMatchMedia()

function DoTheme() {
  const { pref, resolved, cycle } = useTheme()
  return (
    <button type="button" onClick={cycle}>
      {pref}/{resolved}
    </button>
  )
}

afterEach(() => {
  localStorage.removeItem(THEME_STORAGE_KEY)
  document.documentElement.removeAttribute('data-theme')
})

describe('ThemeProvider', () => {
  it('mặc định system + hệ light → resolved light, KHÔNG có data-theme', () => {
    render(<ThemeProvider><DoTheme /></ThemeProvider>)
    expect(screen.getByRole('button')).toHaveTextContent('system/light')
    expect(document.documentElement.getAttribute('data-theme')).toBeNull()
  })
  it('mount với khóa đã lưu "dark" → khôi phục pref và đặt data-theme ngay', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'dark')
    render(<ThemeProvider><DoTheme /></ThemeProvider>)
    expect(screen.getByRole('button')).toHaveTextContent('dark/dark')
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
  })
  it('epToi: data-theme=dark và resolved=dark dù khóa đã lưu là light; không ghi localStorage', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'light')
    render(<ThemeProvider epToi><DoTheme /></ThemeProvider>)
    expect(screen.getByRole('button')).toHaveTextContent('light/dark')
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('light')
  })
  it('cycle: system → light → dark, mỗi bước đặt data-theme + ghi localStorage', () => {
    render(<ThemeProvider><DoTheme /></ThemeProvider>)
    fireEvent.click(screen.getByRole('button')) // system → light
    expect(document.documentElement.getAttribute('data-theme')).toBe('light')
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('light')
    fireEvent.click(screen.getByRole('button')) // light → dark
    expect(screen.getByRole('button')).toHaveTextContent('dark/dark')
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
    fireEvent.click(screen.getByRole('button')) // dark → system: GỠ attribute
    expect(document.documentElement.getAttribute('data-theme')).toBeNull()
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull()
  })
})
