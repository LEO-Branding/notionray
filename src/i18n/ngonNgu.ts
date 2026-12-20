import type { NgonNgu } from './kieu'

/** Khoá RIÊNG ngoài app state: ngôn ngữ là sở thích thiết bị như theme. */
export const LANG_STORAGE_KEY = 'notion-test:lang'

function hopLe(v: string | null | undefined): NgonNgu | null {
  return v === 'en' || v === 'vi' ? v : null
}

function docLuu(): string | null {
  // Safari private / storage bị chặn làm getItem ném — không được chặn app mở.
  try {
    return localStorage.getItem(LANG_STORAGE_KEY)
  } catch {
    return null
  }
}

export interface NguonNgonNgu {
  luu?: string | null
  search?: string
  languages?: readonly string[]
}

/** Thứ tự: localStorage → ?lang= → navigator.languages (mục nào bắt đầu bằng
 * `vi` cũng tính) → en. Giá trị lạ ở nguồn nào cũng bị bỏ qua, rơi xuống nguồn kế. */
export function chonNgonNgu(nguon: NguonNgonNgu = {}): NgonNgu {
  const daLuu = hopLe(nguon.luu !== undefined ? nguon.luu : docLuu())
  if (daLuu) return daLuu
  const search = nguon.search ?? (typeof location === 'undefined' ? '' : location.search)
  const tuUrl = hopLe(new URLSearchParams(search).get('lang'))
  if (tuUrl) return tuUrl
  const languages = nguon.languages ?? (typeof navigator === 'undefined' ? [] : navigator.languages ?? [])
  return languages.some((l) => l.toLowerCase().startsWith('vi')) ? 'vi' : 'en'
}

/** true = đã ghi được. false (storage bị chặn) để caller đưa lựa chọn qua `?lang=`,
 * bước kế của thứ tự chọn ngôn ngữ, thay vì để nút đổi ngôn ngữ như chết. */
export function luuNgonNgu(lang: NgonNgu): boolean {
  try {
    localStorage.setItem(LANG_STORAGE_KEY, lang)
    return true
  } catch {
    // Storage đầy thì setItem ném mà getItem vẫn đọc được giá trị cũ, và giá trị đó
    // đứng trước `?lang=` trong thứ tự chọn: phải gỡ nó để URL quyết định.
    try {
      localStorage.removeItem(LANG_STORAGE_KEY)
    } catch {
      // Storage chặn hẳn (Safari private): getItem cũng ném nên URL vẫn thắng.
    }
    return false
  }
}

/** Giữ nguyên các tham số khác và hash; chỉ đặt `lang`. */
export function urlVoiNgonNgu(href: string, lang: NgonNgu): string {
  const u = new URL(href)
  u.searchParams.set('lang', lang)
  return u.toString()
}
