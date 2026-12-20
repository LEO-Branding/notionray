import { napNgonNgu } from '../i18n/dich'
import type { NgonNgu } from '../i18n/kieu'
import { CAC_VUNG_APP } from '../i18n/vungApp'

/** Đủ mọi vùng: napNgonNgu thay cả kho nên thiếu vùng là mất chuỗi của vùng đó. */
export function dungNgonNgu(lang: NgonNgu): Promise<void> {
  return napNgonNgu(lang, CAC_VUNG_APP)
}
