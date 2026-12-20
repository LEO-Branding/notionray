import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import {
  nextPreference,
  readThemePreference,
  resolveTheme,
  writeThemePreference,
  type ResolvedTheme,
  type ThemePreference,
} from './themePreference'

const DARK_MEDIA_QUERY = '(prefers-color-scheme: dark)'

interface ThemeContextValue {
  pref: ThemePreference
  resolved: ResolvedTheme
  cycle: () => void
}

const ThemeContext = createContext<ThemeContextValue | null>(null)

// epToi: /dubbing luôn tối bất kể theme đã lưu. Chỉ ép thuộc tính trên <html> và
// giá trị `resolved`; `pref` và localStorage giữ nguyên để rời chế độ là trả đúng theme của người dùng.
export function ThemeProvider({ children, epToi = false }: { children: ReactNode; epToi?: boolean }) {
  const [pref, setPref] = useState<ThemePreference>(readThemePreference)
  const [systemDark, setSystemDark] = useState(() => window.matchMedia(DARK_MEDIA_QUERY).matches)

  // Khi pref = 'system' vẫn nghe OS đổi theme — hành vi cũ của Editor giữ nguyên.
  useEffect(() => {
    const mql = window.matchMedia(DARK_MEDIA_QUERY)
    const handleChange = (event: MediaQueryListEvent) => setSystemDark(event.matches)
    mql.addEventListener('change', handleChange)
    return () => mql.removeEventListener('change', handleChange)
  }, [])

  // data-theme trên <html> để CSS attribute selector thắng media query;
  // 'system' = GỠ attribute — hai khối gốc (:root + @media) quyết định.
  useEffect(() => {
    if (epToi) document.documentElement.setAttribute('data-theme', 'dark')
    else if (pref === 'system') document.documentElement.removeAttribute('data-theme')
    else document.documentElement.setAttribute('data-theme', pref)
    // Cleanup khi unmount: <html> là DOM CHUNG NGOÀI cây React của component
    // này, nên nếu không tự gỡ, attribute sẽ rò sang bất kỳ thứ gì render sau đó
    // trong cùng document (test khác trong cùng file, hoặc app thật nếu
    // ThemeProvider bị unmount/remount).
    return () => document.documentElement.removeAttribute('data-theme')
  }, [pref, epToi])

  function cycle() {
    setPref((current) => {
      const next = nextPreference(current)
      writeThemePreference(next)
      return next
    })
  }

  return (
    <ThemeContext.Provider value={{ pref, resolved: epToi ? 'dark' : resolveTheme(pref, systemDark), cycle }}>
      {children}
    </ThemeContext.Provider>
  )
}

// Cho block có thể render ngoài ThemeProvider (test riêng lẻ): trả null thay vì ném.
export function useResolvedThemeOrNull(): ResolvedTheme | null {
  return useContext(ThemeContext)?.resolved ?? null
}

export function useTheme(): ThemeContextValue {
  const value = useContext(ThemeContext)
  if (value === null) throw new Error('useTheme must be used inside <ThemeProvider>')
  return value
}
