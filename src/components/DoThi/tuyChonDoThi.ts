// Type-only import: keeps graphology (cumDoThi.ts) out of the eager bundle.
import type { CheDoCum } from './cumDoThi'
import type { CategoryMeta, PageMeta } from '../../collab/workspace'

export const CHIEU_HIEN_THI = ['2d', '3d'] as const
export type ChieuHienThi = (typeof CHIEU_HIEN_THI)[number]

export interface TuyChonDoThi {
  canhChaCon: boolean
  hienMoCoi: boolean
  cheDoCum: CheDoCum
  cucBo: boolean
  doSauCucBo: 1 | 2
  chieuHienThi: ChieuHienThi
}

export const TUY_CHON_MAC_DINH: TuyChonDoThi = {
  canhChaCon: false,
  hienMoCoi: false,
  cheDoCum: 'tuDong',
  cucBo: false,
  doSauCucBo: 1,
  chieuHienThi: '2d',
}

/** Contract between the eager dialog shell and the lazy graph space. */
export interface DoThiKhongGianProps {
  pages: readonly PageMeta[]
  categories: readonly CategoryMeta[]
  activePageId: string | null
  tuyChon: TuyChonDoThi
  /** Patch, not whole object: two updates in one tick must not overwrite each other. */
  setTuyChon: (patch: Partial<TuyChonDoThi>) => void
  onChonTrang: (pageId: string) => void
  /** The space registers a handler that closes its own inner layer and returns
   *  true when it consumed Esc; null clears it. */
  datXuLyEsc: (f: (() => boolean) | null) => void
  giamChuyenDong: boolean
  /** Resolved --sans family string; Canvas 2D cannot resolve `var()`. */
  fontChu: string
  /** Reloads the page; injectable so tests need not navigate. Defaults to location.reload. */
  taiLaiTrang?: () => void
  /** Injectable connectivity probe; defaults to navigator.onLine. */
  dangOnline?: () => boolean
}
