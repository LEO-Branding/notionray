import { t, tSo } from '../../../i18n/dich'
import type { ChuCauTraLoi, ChuTongHopForm } from '../../chuXuat'

// Hàm chứ không hằng: t() phải chạy lúc render, sau khi catalog nạp xong.
export function chuCauTraLoiUi(): ChuCauTraLoi {
  return {
    co: t('editor.form.co'),
    cauHoiChuaDatTen: t('editor.form.cauHoiChuaDatTen'),
    chuaTraLoi: t('editor.form.chuaTraLoi'),
  }
}

export function chuTongHopFormUi(): ChuTongHopForm {
  return {
    cauTraLoi: chuCauTraLoiUi(),
    tieuDeMacDinh: t('editor.form.tongHop.tieuDeMacDinh'),
    chuaCoCauHoi: t('editor.form.tongHop.chuaCoCauHoi'),
    daTraLoi: (da, tong) => tSo('editor.form.tongHop.daTraLoi', tong, { da }),
    conTrong: (soCau) => tSo('editor.form.tongHop.conTrong', soCau),
    canhBao: (ds) => t('editor.form.tongHop.canhBao', { ds }),
  }
}
