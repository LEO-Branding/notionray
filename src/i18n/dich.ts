import type { KhoaDich, KhoaSo, NapVung, NgonNgu, ThamSo, Vung } from './kieu'

let hienTai: NgonNgu = 'en'
let kho: Partial<Record<Vung, unknown>> = {}

// Thử lại một lần: chunk catalog có thể 404 sau deploy hoặc rớt mạng thoáng qua.
async function napMotVung(nap: NapVung, lang: NgonNgu): Promise<unknown> {
  try {
    return (await nap(lang)).default
  } catch {
    return (await nap(lang)).default
  }
}

/** Nạp các vùng được truyền vào rồi mới đổi ngôn ngữ hiện hành: một vùng hỏng cả
 * hai lần thì reject và trạng thái cũ còn nguyên. Vùng không truyền thì bỏ qua. */
export async function napNgonNgu(
  lang: NgonNgu,
  cacVung: Partial<Record<Vung, NapVung>>,
): Promise<void> {
  const muc = Object.entries(cacVung) as [Vung, NapVung][]
  const daNap = await Promise.all(muc.map(([, nap]) => napMotVung(nap, lang)))
  kho = Object.fromEntries(muc.map(([vung], i) => [vung, daNap[i]]))
  hienTai = lang
  document.documentElement.lang = lang
}

export function ngonNguHienTai(): NgonNgu {
  return hienTai
}

export function localeHienTai(): 'en-US' | 'vi-VN' {
  return hienTai === 'vi' ? 'vi-VN' : 'en-US'
}

function tra(khoa: string): string | undefined {
  let nut: unknown = kho
  for (const doan of khoa.split('.')) {
    if (typeof nut !== 'object' || nut === null) return undefined
    nut = (nut as Record<string, unknown>)[doan]
  }
  return typeof nut === 'string' ? nut : undefined
}

// Thiếu tham số thì giữ nguyên {ten} để lỗi lộ ra thay vì in "undefined".
function noiSuy(chuoi: string, thamSo?: ThamSo): string {
  if (!thamSo) return chuoi
  return chuoi.replace(/\{(\w+)\}/g, (goc, ten: string) =>
    Object.hasOwn(thamSo, ten) ? String(thamSo[ten]) : goc,
  )
}

export function t(khoa: KhoaDich, thamSo?: ThamSo): string {
  return noiSuy(tra(khoa) ?? khoa, thamSo)
}

export function tSo(khoa: KhoaSo, n: number, thamSo?: ThamSo): string {
  const chuoi = (n === 1 ? tra(`${khoa}.one`) : undefined) ?? tra(`${khoa}.other`) ?? khoa
  return noiSuy(chuoi, { ...thamSo, n })
}
