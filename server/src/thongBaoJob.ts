import { parseDocumentName } from './collab.js'
import { SO_NGUOI_TRONG_TIN, type Db, type ThongBaoCho } from './db.js'
import { CHU_TIN } from './chuTin.js'
import type { NgonNguHttp } from './ngonNguHttp.js'
import type { Telegram } from './telegram.js'

/**
 * Job nền gửi Telegram khi form có phản hồi mới (F4).
 *
 * Đọc DB mỗi cửa sổ thay vì hook sau INSERT ở route nộp: nguồn sự thật là
 * hàng ĐÃ COMMIT; route công khai không thêm mã, không thêm thời gian, không
 * thể 503 vì Telegram; "gom", "sống qua restart", "gửi lỗi thì dồn sang cửa
 * sổ kế" đều là hệ quả của một mốc `thong_bao_gui_luc` chỉ nhích khi gửi OK.
 */
export const CUA_SO_THONG_BAO_MS = 60_000
const MAX_TIEU_DE = 120

export function soanTin(t: ThongBaoCho, baseUrl: string, lang: NgonNguHttp): string {
  const chu = CHU_TIN[lang]
  const parsed = parseDocumentName(t.docName)
  const pageId = parsed === null ? '' : parsed.doc.replace(/^page:/, '')
  const tieuDeTho = t.title.trim()
  // `.slice()` đếm UTF-16 code unit — cắt ngay giữa một cặp surrogate (emoji)
  // để lại lone surrogate, Telegram trả 400 lặp lại mỗi lượt quét (mốc không
  // nhích). `Array.from` tách theo CODE POINT nên luôn cắt trọn ký tự.
  const tieuDe = Array.from(tieuDeTho === '' ? chu.khongTen : tieuDeTho).slice(0, MAX_TIEU_DE).join('')
  const dong = [chu.dauTin(tieuDe, t.so)]
  // Cắt LẠI ở đây dù `layThongBaoCho` đã cắt: độ dài tin là luật của người soạn,
  // không phải hợp đồng ngầm với tầng DB.
  const nguoi = t.nguoi.slice(0, SO_NGUOI_TRONG_TIN)
  for (const n of nguoi) {
    const ten = n.ten?.trim() ?? ''
    const email = n.email?.trim() ?? ''
    if (ten === '' && email === '') dong.push(`– ${chu.anDanh}`)
    else if (ten === '') dong.push(`– ${email}`)
    else dong.push(email === '' ? `– ${ten}` : `– ${ten} (${email})`)
  }
  if (t.so > nguoi.length) dong.push(`… ${chu.them(t.so - nguoi.length)}`)
  dong.push(chu.xem(`${baseUrl}/?page=${encodeURIComponent(pageId)}&phanHoi=1`))
  return dong.join('\n')
}

export async function chayMotLuot(deps: { db: Db; telegram: Telegram; baseUrl: string; lang: NgonNguHttp }): Promise<void> {
  const ds = await deps.db.layThongBaoCho()
  for (const t of ds) {
    try {
      const kq = await deps.telegram.guiTin(t.chatId, soanTin(t, deps.baseUrl, deps.lang))
      // Không OK → mốc đứng yên, lượt sau gộp thêm phản hồi mới (chủ ý).
      // Chỉ log docName + mã, không tên/email (kỷ luật formPhanHoi.ts).
      if (kq.ok) await deps.db.datMocThongBao(t.docName, t.mocMoiTho)
      else console.error('[thong-bao] gửi thất bại', { docName: t.docName, ma: kq.ma })
    } catch (err) {
      console.error('[thong-bao] lỗi khi ghi mốc', { docName: t.docName }, err)
    }
  }
}

/**
 * Cùng khuôn `startSnapshotJob`: setInterval không unref, trả hàm dừng cho `shutdown()`.
 *
 * Giao hàng AT-LEAST-ONCE: `guiTin` OK rồi `datMocThongBao` ném (DB blip,
 * crash giữa hai bước) → lượt sau gửi lại cùng tin. Chấp nhận, vì chiều
 * ngược lại (nhích mốc trước, gửi sau) là mất tin im lặng — tệ hơn một tin
 * trùng cho chủ form.
 */
export function startThongBaoJob(deps: { db: Db; telegram: Telegram; baseUrl: string; lang: NgonNguHttp; cuaSoMs?: number }): () => void {
  let dangChay = false
  const tick = (): void => {
    // Telegram chậm hơn một cửa sổ thì bỏ tick, không xếp chồng hai lượt gửi cùng form.
    if (dangChay) return
    dangChay = true
    chayMotLuot(deps)
      .catch((err: unknown) => console.error('[thong-bao] lượt quét lỗi', err))
      .finally(() => { dangChay = false })
  }
  // Lượt đầu NGAY lúc boot: phản hồi tới trong lúc server restart không phải
  // chờ thêm trọn một cửa sổ nữa.
  tick()
  const timer = setInterval(tick, deps.cuaSoMs ?? CUA_SO_THONG_BAO_MS)
  return () => clearInterval(timer)
}
