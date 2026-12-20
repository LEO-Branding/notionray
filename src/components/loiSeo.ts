import type { LoiDich, LoiSeo } from '../collab/baiBlog'
import { t } from '../i18n/dich'

/** `baiBlog.ts` giữ 0 import nên chỉ trả mã lỗi; câu chữ tra ở đây. Tách khỏi
 *  `PanelSeo` để `App` (đường AI điền SEO) dùng chung mà không import component. */
export function thongDiepLoiSeo(loi: LoiSeo): string {
  if (loi.ma === 'title' || loi.ma === 'description') return t(`khung.seo.loi.${loi.ma}`, { tran: loi.tran })
  if (loi.ma === 'mucRong') return t(`khung.seo.loi.${loi.truong}.mucRong`)
  return t(`khung.seo.loi.${loi.truong}.${loi.ma}`, { tran: loi.tran })
}

export function thongDiepLoiDich(loi: LoiDich): string {
  return loi.ma === 'quaTranMang' || loi.ma === 'quaTranMuc'
    ? t(`khung.seo.loi.dich.${loi.ma}`, { tran: loi.tran })
    : t(`khung.seo.loi.dich.${loi.ma}`)
}
