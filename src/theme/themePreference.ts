export type ThemePreference = 'light' | 'dark' | 'system'
export type ResolvedTheme = 'light' | 'dark'

/** Khóa RIÊNG ngoài app state: theme là sở thích thiết bị, không phải dữ liệu
 * tài liệu — không đi theo export/import, không đụng src/persistence. */
export const THEME_STORAGE_KEY = 'notion-test:theme'

export function readThemePreference(): ThemePreference {
  // try/catch cùng lý do với loadState: localStorage có thể ném (Safari chặn
  // storage bên thứ ba) — theme hỏng không được phép chặn app mở.
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY)
    return raw === 'light' || raw === 'dark' ? raw : 'system'
  } catch {
    return 'system'
  }
}

export function writeThemePreference(pref: ThemePreference): void {
  try {
    if (pref === 'system') localStorage.removeItem(THEME_STORAGE_KEY)
    else localStorage.setItem(THEME_STORAGE_KEY, pref)
  } catch {
    // Mất persist thì theme chỉ sống trong phiên — không đáng chặn thao tác.
  }
}

export function resolveTheme(pref: ThemePreference, systemDark: boolean): ResolvedTheme {
  return pref === 'system' ? (systemDark ? 'dark' : 'light') : pref
}

export function nextPreference(pref: ThemePreference): ThemePreference {
  return pref === 'light' ? 'dark' : pref === 'dark' ? 'system' : 'light'
}
