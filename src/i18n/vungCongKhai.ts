import type { NapVung, Vung } from './kieu'

// import() viết tay, không glob: bundle /p/ chỉ được kéo đúng các vùng này. `editor` có mặt
// vì block tuỳ biến (bảng báo giá, tiến độ, form, prompt) render chữ của nó ở /p/.
export const CAC_VUNG_CONG_KHAI: Pick<Record<Vung, NapVung>, 'congKhai' | 'loiServer' | 'editor'> = {
  congKhai: (lang) => (lang === 'vi' ? import('./vi/congKhai') : import('./en/congKhai')),
  editor: (lang) => (lang === 'vi' ? import('./vi/editor') : import('./en/editor')),
  loiServer: (lang) => (lang === 'vi' ? import('./vi/loiServer') : import('./en/loiServer')),
}
