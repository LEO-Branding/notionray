import type { NapVung, NgonNgu, Vung } from './kieu'

const modules = import.meta.glob<{ default: unknown }>('./{en,vi}/{chung,congKhai,dongBo,editor,khung,loiServer}.ts')

function napTheoVung(vung: Vung): NapVung {
  return (lang: NgonNgu) => {
    const nap = modules[`./${lang}/${vung}.ts`]
    // Glob khớp rỗng (đổi tên file) phải ồn ào, không được im lặng trả khoá.
    if (!nap) return Promise.reject(new Error(`Missing catalog ${lang}/${vung}`))
    return nap()
  }
}

export const CAC_VUNG_APP: Record<Vung, NapVung> = {
  chung: napTheoVung('chung'),
  congKhai: napTheoVung('congKhai'),
  dongBo: napTheoVung('dongBo'),
  editor: napTheoVung('editor'),
  khung: napTheoVung('khung'),
  loiServer: napTheoVung('loiServer'),
}
