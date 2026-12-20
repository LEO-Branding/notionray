// Grouping of prompt cards into the tab strip of `promptluoi`.
//
// The labels live HERE, not in the prompt importer script where they
// started, because two callers must name a group the same way: the importer
// (child page titles, `--gop` reporting) and the tab strip. Pure module — it
// sits on the public-bundle schema graph through PromptLuoiUI, so no
// collab/sync/store import may ever appear here.
import { t } from '../../../i18n/dich'
import type { KhoaDich } from '../../../i18n/kieu'
import { TEN_NHOM_XUAT } from '../../chuXuat'
import type { PromptModel } from './promptModel'

/** Group key for a card with no tag; not a leo-studio feature slug. */
export const KHOA_KHAC = 'khac'

// Dữ liệu của script nhập prompt (script đó re-export tên này), nên
// KHÔNG qua t(): project vitest `nhap` không nạp catalog. Chữ cho dải tab là `tenNhomHienThi`.
export const TEN_NHOM: Record<string, string> = TEN_NHOM_XUAT

/** Unmapped key → the key itself: a hand-made tag is still a usable tab label. */
export function tenNhom(khoa: string): string {
  return TEN_NHOM[khoa] ?? khoa
}

/**
 * `the[0]` is the importer's feature slug; every other tag is a ratio or a
 * format. A card typed by hand usually has no tag at all, and a tag of only
 * spaces would otherwise open a tab with an invisible label.
 */
export function nhomCua(m: PromptModel): string {
  const dau = m.the[0]?.trim() ?? ''
  return dau === '' ? KHOA_KHAC : dau
}

const KHOA_CATALOG_NHOM: ReadonlyMap<string, KhoaDich> = new Map<string, KhoaDich>([
  [KHOA_KHAC, 'editor.prompt.nhom.khac'],
  ['generate', 'editor.prompt.nhom.generate'],
  ['grounded-generate', 'editor.prompt.nhom.groundedGenerate'],
  ['swap-style', 'editor.prompt.nhom.swapStyle'],
  ['baby-photo', 'editor.prompt.nhom.babyPhoto'],
  ['patriotic-photo', 'editor.prompt.nhom.patrioticPhoto'],
  ['beauty-photo', 'editor.prompt.nhom.beautyPhoto'],
  ['entrepreneur-photo', 'editor.prompt.nhom.entrepreneurPhoto'],
  ['mid-autumn-photo', 'editor.prompt.nhom.midAutumnPhoto'],
  ['greeting-card', 'editor.prompt.nhom.greetingCard'],
  ['restore', 'editor.prompt.nhom.restore'],
  ['architecture-ideator', 'editor.prompt.nhom.architectureIdeator'],
  ['dress-model', 'editor.prompt.nhom.dressModel'],
  ['batch-logo', 'editor.prompt.nhom.batchLogo'],
  ['batch-banner', 'editor.prompt.nhom.batchBanner'],
  ['batch-poster', 'editor.prompt.nhom.batchPoster'],
  ['batch-thumbnail', 'editor.prompt.nhom.batchThumbnail'],
])

/** Nhãn tab theo ngôn ngữ giao diện; khoá chưa ai dịch (thẻ tự đặt) rơi về chính khoá. */
export function tenNhomHienThi(khoa: string): string {
  const khoaDich = KHOA_CATALOG_NHOM.get(khoa)
  return khoaDich === undefined ? tenNhom(khoa) : t(khoaDich)
}

export interface Nhom {
  khoa: string
  ten: string
  so: number
}

/** Groups in first-appearance order — the document's own order, so the tab
 *  strip does not reshuffle when a card is added. */
export function gomNhom(models: readonly PromptModel[]): Nhom[] {
  const dem = new Map<string, number>()
  for (const m of models) {
    const k = nhomCua(m)
    dem.set(k, (dem.get(k) ?? 0) + 1)
  }
  return [...dem].map(([khoa, so]) => ({ khoa, ten: tenNhomHienThi(khoa), so }))
}
