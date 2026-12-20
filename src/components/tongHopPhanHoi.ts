import { isAnswered, kiemTraDuKieu, type FormQuestionModel, type QuestionKind } from '../blocknote/blocks/form/formModel'
import type { CauHoiSnapshot, PhanHoiChiTiet } from '../share/formPhanHoiApi'
import { t } from '../i18n/dich'

/**
 * Tổng hợp phản hồi THEO CÂU HỎI cho tab "Tổng hợp". Thuần: không React,
 * không fetch. Mỗi phản hồi được diễn giải theo SNAPSHOT của chính nó (cùng
 * nguyên tắc panel chi tiết); định nghĩa câu (nhãn option, scaleMax, kind…)
 * lấy từ snapshot MỚI NHẤT có blockId đó — `ds` phải sắp `nopLuc DESC`.
 */
export interface DinhNghiaCau {
  blockId: string
  key: string
  prompt: string
  kind: QuestionKind
  options: { id: string; label: string }[]
  unit: string
  scaleMax: number
  batBuoc: boolean
}
interface CoBan {
  dinhNghia: DinhNghiaCau
  nhan: string
  daTraLoi: number
  chuaTraLoi: number
  /** Phản hồi mà snapshot của nó có kind KHÁC định nghĩa mới nhất — không ép. */
  khacKieu: number
}
export type CauTongHop =
  | (CoBan & { loai: 'lua-chon'; muc: { id: string; label: string; daXoa: boolean; dem: number }[] })
  | (CoBan & { loai: 'thang'; phanBo: number[]; trungBinh: number | null; ngoaiThang: number })
  | (CoBan & { loai: 'so'; n: number; min: number | null; max: number | null; trungBinh: number | null })
  | (CoBan & { loai: 'tick'; co: number })
  | (CoBan & { loai: 'ngay'; n: number; somNhat: string | null; muonNhat: string | null })
  | (CoBan & { loai: 'van-ban'; dong: { giaTri: string; ten: string | null; nopLuc: string }[] })

const NHAN_TOI_DA = 40
function nhanCua(d: DinhNghiaCau): string {
  if (d.key.trim() !== '') return d.key
  const p = d.prompt.trim()
  if (p === '') return t('khung.form.phanHoi.cauHoi')
  return p.length > NHAN_TOI_DA ? `${p.slice(0, NHAN_TOI_DA)}…` : p
}
const lam1 = (x: number) => Math.round(x * 10) / 10
const dinhNghiaTu = (c: CauHoiSnapshot): DinhNghiaCau => ({ blockId: c.blockId, key: c.key, prompt: c.prompt, kind: c.kind, options: c.options, unit: c.unit, scaleMax: c.scaleMax, batBuoc: c.batBuoc === true })
/** "Đã trả lời" theo snapshot của CHÍNH phản hồi — tái dùng `isAnswered`, không chép. */
function daTraLoi(c: CauHoiSnapshot, gia: string[]): boolean {
  const m: FormQuestionModel = { key: c.key, prompt: c.prompt, kind: c.kind, options: c.options, answer: gia, note: '', unit: c.unit, scaleMax: c.scaleMax, batBuoc: c.batBuoc === true }
  return isAnswered(m)
}

export function tongHop(ds: readonly PhanHoiChiTiet[]): CauTongHop[] {
  // Thứ tự: snapshot của phản hồi mới nhất trước, blockId chỉ có ở snapshot cũ nối sau theo thứ tự gặp.
  const dinhNghia = new Map<string, DinhNghiaCau>()
  for (const p of ds) for (const c of p.cauHoi) if (!dinhNghia.has(c.blockId)) dinhNghia.set(c.blockId, dinhNghiaTu(c))

  return [...dinhNghia.values()].map((d) => {
    // Mẫu (snapshot có câu này, cùng kind), câu trả lời đã diễn giải theo snapshot riêng.
    const mau: { p: PhanHoiChiTiet; c: CauHoiSnapshot; gia: string[] }[] = []
    let khacKieu = 0
    for (const p of ds) {
      const c = p.cauHoi.find((x) => x.blockId === d.blockId)
      if (c === undefined) continue
      if (c.kind !== d.kind) { khacKieu += 1; continue }
      mau.push({ p, c, gia: p.traLoi[d.blockId] ?? [] })
    }
    const da = mau.filter((m) => daTraLoi(m.c, m.gia))
    const coBan: CoBan = { dinhNghia: d, nhan: nhanCua(d), daTraLoi: da.length, chuaTraLoi: mau.length - da.length, khacKieu }

    switch (d.kind) {
      case 'single':
      case 'multi':
      case 'select': {
        const dem = new Map<string, number>()
        const nhanCu = new Map<string, string>()
        for (const m of da) for (const id of m.gia) {
          dem.set(id, (dem.get(id) ?? 0) + 1)
          const o = m.c.options.find((x) => x.id === id)
          if (o !== undefined && !nhanCu.has(id)) nhanCu.set(id, o.label)
        }
        const muc = d.options.map((o) => ({ id: o.id, label: o.label, daXoa: false, dem: dem.get(o.id) ?? 0 }))
        for (const [id, n] of dem) if (!d.options.some((o) => o.id === id)) muc.push({ id, label: nhanCu.get(id) ?? id, daXoa: true, dem: n })
        return { ...coBan, loai: 'lua-chon', muc }
      }
      case 'scale': {
        const phanBo = Array.from({ length: d.scaleMax }, () => 0)
        let ngoaiThang = 0
        let tong = 0
        let dem = 0
        // Trung bình CHỈ trên giá trị nằm trong thang mới nhất: một điểm 9/10
        // cũ trộn vào thang 5 làm trung bình vô nghĩa — nó được đếm riêng.
        for (const m of da) {
          const n = Number(m.gia[0])
          if (n >= 1 && n <= d.scaleMax) { phanBo[n - 1] += 1; tong += n; dem += 1 }
          else ngoaiThang += 1
        }
        return { ...coBan, loai: 'thang', phanBo, trungBinh: dem === 0 ? null : lam1(tong / dem), ngoaiThang }
      }
      case 'number': {
        const so = da.map((m) => Number(m.gia[0])).filter((n) => Number.isFinite(n))
        return { ...coBan, loai: 'so', n: so.length, min: so.length === 0 ? null : Math.min(...so), max: so.length === 0 ? null : Math.max(...so), trungBinh: so.length === 0 ? null : lam1(so.reduce((a, b) => a + b, 0) / so.length) }
      }
      case 'check':
        return { ...coBan, loai: 'tick', co: da.length }
      case 'date': {
        const ngay = da.map((m) => m.gia[0]).sort()
        return { ...coBan, loai: 'ngay', n: ngay.length, somNhat: ngay[0] ?? null, muonNhat: ngay[ngay.length - 1] ?? null }
      }
      case 'text':
        return { ...coBan, loai: 'van-ban', dong: da.map((m) => ({ giaTri: m.gia.join('\n'), ten: m.p.ten, nopLuc: m.p.nopLuc })) }
      default:
        return kiemTraDuKieu(d.kind, { ...coBan, loai: 'van-ban', dong: [] })
    }
  })
}
