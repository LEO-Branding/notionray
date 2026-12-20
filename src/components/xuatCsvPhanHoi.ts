import type { CauHoiSnapshot, PhanHoiChiTiet } from '../share/formPhanHoiApi'
import { t } from '../i18n/dich'

/** Diễn giải câu trả lời theo SNAPSHOT câu hỏi của chính phản hồi đó. */
export function dienGiaiTraLoi(cauHoi: CauHoiSnapshot, gia: readonly string[]): string {
  switch (cauHoi.kind) {
    case 'single':
    case 'multi':
    case 'select':
      return gia.map((v) => cauHoi.options.find((o) => o.id === v)?.label ?? v).join('; ')
    case 'scale':
      return gia.length === 0 ? '' : `${gia[0]}/${cauHoi.scaleMax}`
    case 'check':
      return gia[0] === '1' ? t('khung.form.csv.co') : ''
    case 'number':
      return gia.length === 0 ? '' : `${gia[0]} ${cauHoi.unit}`.trim()
    case 'text':
    case 'date':
      return gia.join('\n')
    default: {
      const _x: never = cauHoi.kind
      return _x
    }
  }
}

/**
 * RFC 4180 + chống CSV injection (Excel thực thi ô bắt đầu bằng = + - @, kể cả
 * khi ký tự đó đứng sau tab/CR dẫn đầu — Excel vẫn coi ô là công thức).
 */
function oCsv(v: string): string {
  const antoan = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v
  return /[",\r\n]/.test(antoan) ? `"${antoan.replace(/"/g, '""')}"` : antoan
}

export function taoCsvPhanHoi(ds: readonly PhanHoiChiTiet[]): string {
  // Cột = hợp câu hỏi theo blockId, thứ tự gặp lần đầu; tiêu đề ưu tiên `key`.
  const cot = new Map<string, string>()
  for (const ph of ds) for (const c of ph.cauHoi) if (!cot.has(c.blockId)) cot.set(c.blockId, c.key.trim() !== '' ? c.key : c.prompt)
  const dong: string[] = [[t('khung.form.csv.thoiDiem'), t('khung.form.csv.ten'), t('khung.form.csv.email'), t('khung.form.csv.xacMinh'), ...cot.values()].map(oCsv).join(',')]
  for (const ph of ds) {
    const theoId = new Map(ph.cauHoi.map((c) => [c.blockId, c]))
    const gia = [...cot.keys()].map((id) => {
      const c = theoId.get(id)
      return c === undefined ? '' : dienGiaiTraLoi(c, ph.traLoi[id] ?? [])
    })
    // "có" chỉ khi nộp lúc dich_danh — cùng điều kiện với NhanDanhTinh (PanelPhanHoi.tsx).
    const xacMinh = ph.nguoiDungId != null && ph.phamViLucNop === 'dich_danh' ? t('khung.form.csv.xacMinhCo') : ''
    dong.push([ph.nopLuc, ph.ten ?? '', ph.email ?? '', xacMinh, ...gia].map(oCsv).join(','))
  }
  return `﻿${dong.join('\r\n')}`
}
