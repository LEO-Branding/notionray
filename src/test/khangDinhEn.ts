import { expect } from 'vitest'
import type { Vung } from '../i18n/kieu'

/** Lớp ký tự chính xác của bánh cóc chuoiCung.test.ts. Không dùng dải À-ỹ: dải đó chứa "×". */
export const KY_TU_VIET =
  /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i

// Record<Vung, …> làm typecheck đỏ khi thêm một Vung mà quên đưa vào regex.
const TEN_VUNG: Record<Vung, true> = { chung: true, congKhai: true, dongBo: true, editor: true, khung: true, loiServer: true }

/** Tên khoá dịch bị lộ ra UI, ví dụ `khung.sidebar.moi`. */
export const REGEX_TEN_KHOA = new RegExp(`\\b(?:${Object.keys(TEN_VUNG).join('|')})\\.[A-Za-z]\\w*(?:\\.\\w+)*`)

const THUOC_TINH_CHU = ['aria-label', 'title', 'placeholder', 'alt']

function kiemTra(chu: string, noi: string): void {
  expect(chu.match(KY_TU_VIET)?.[0], `ký tự Việt còn sót ở ${noi}`).toBeUndefined()
  expect(chu.match(REGEX_TEN_KHOA)?.[0], `tên khoá bị lộ ở ${noi}`).toBeUndefined()
}

/** Màn hình ở tiếng Anh không được còn chữ Việt hay tên khoá, kể cả trong aria-label, title,
 * placeholder, alt. Nhãn không dấu kiểm bằng giá trị cụ thể. */
export function khangDinhKhongConViet(container: HTMLElement | string): void {
  if (typeof container === 'string') return kiemTra(container, 'văn bản')
  kiemTra(container.textContent ?? '', 'văn bản')
  for (const el of [container, ...container.querySelectorAll<HTMLElement>('*')]) {
    for (const a of THUOC_TINH_CHU) {
      const v = el.getAttribute(a)
      if (v) kiemTra(v, `<${el.tagName.toLowerCase()} ${a}>`)
    }
  }
}
