import type { DieuKhienPlayer } from './Player'
import type { DoanPhuDe } from './timDuLieu'
import type { Dubtrack } from './youtubeModel'

export interface DuLieuPhatNen {
  pageId: string
  videoId: string
  giong: string
  nhanGiong: string
  dubtrack: Dubtrack
  doan: readonly DoanPhuDe[]
  batDauMs: number
}

export interface TrangThaiPlayer {
  dangChay: boolean
  thoiGianMs: number
  thoiLuongMs: number
  coLongTieng: boolean
  amBiChan: boolean
}

export interface PhatNen {
  duLieu: DuLieuPhatNen
  trangThai: TrangThaiPlayer
  phien: number
}

// `import type` keeps `Player` out of the entry bundle.
type DieuKhienNen = Pick<DieuKhienPlayer, 'layThoiGianMs' | 'tamDung' | 'tua' | 'phat'>

let hienTai: PhatNen | null = null
let phienCuoi = 0
let dieuKhien: { current: DieuKhienNen | null } | null = null
const nguoiNghe = new Set<() => void>()

function bao(): void {
  // Copy first: a listener may unsubscribe inside its callback.
  for (const fn of [...nguoiNghe]) fn()
}

export function layPhatNen(): PhatNen | null {
  return hienTai
}

export function onPhatNenDoi(fn: () => void): () => void {
  nguoiNghe.add(fn)
  return () => {
    nguoiNghe.delete(fn)
  }
}

export function giao(d: DuLieuPhatNen): void {
  phienCuoi += 1
  hienTai = {
    duLieu: d,
    trangThai: {
      dangChay: false,
      thoiGianMs: d.batDauMs,
      thoiLuongMs: 0,
      coLongTieng: false,
      amBiChan: false,
    },
    phien: phienCuoi,
  }
  bao()
}

export function phat(): void {
  dieuKhien?.current?.phat()
}

export function tamDung(): void {
  dieuKhien?.current?.tamDung()
}

export function tua(ms: number): void {
  dieuKhien?.current?.tua(ms)
}

/** Returns the position to resume at in the page and clears the bar. */
export function traVe(): number {
  if (!hienTai) return 0
  const ms = dieuKhien?.current?.layThoiGianMs() ?? hienTai.trangThai.thoiGianMs
  dong()
  return ms
}

export function dong(): void {
  if (!hienTai) return
  hienTai = null
  bao()
}

/** Host only. */
export function dangKyDieuKhien(ref: { current: DieuKhienNen | null } | null): void {
  dieuKhien = ref
}

/** Host only. Unregisters `ref` only while it is still the registered one, so a stale host cannot clear a newer one. */
export function huyDangKyDieuKhien(ref: { current: DieuKhienNen | null }): void {
  if (dieuKhien === ref) dieuKhien = null
}

/** Host only. A snapshot with identical fields is dropped so `useSyncExternalStore` stays quiet. */
export function baoTrangThai(t: TrangThaiPlayer): void {
  if (!hienTai) return
  const c = hienTai.trangThai
  if (
    c.dangChay === t.dangChay &&
    c.thoiGianMs === t.thoiGianMs &&
    c.thoiLuongMs === t.thoiLuongMs &&
    c.coLongTieng === t.coLongTieng &&
    c.amBiChan === t.amBiChan
  ) {
    return
  }
  hienTai = { ...hienTai, trangThai: { ...t } }
  bao()
}
