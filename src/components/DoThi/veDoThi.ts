import type { KetQuaCum } from './cumDoThi'
import type { TrangThaiNhin } from './rendererDoThi'
import { NGUONG_VE_NHAN } from './hinhHocDoThi'

export const ALPHA_MO = 0.18
export const ALPHA_MO_CO_LAP = 0.1

/** null = everything lit. Hover wins over focus. With a cluster isolated, the hover/focus
 *  set narrows it only when the centre is a member: a centre elsewhere (focus kept from
 *  before the legend click, local mode's root) would otherwise dim the whole graph. */
export function tapSang(
  tt: TrangThaiNhin,
  keCan: ReadonlyMap<string, ReadonlySet<string>>,
  kq: KetQuaCum,
): ReadonlySet<string> | null {
  const tam = tt.hoverId ?? tt.tapTrungId
  const quanh = (id: string) => new Set([id, ...(keCan.get(id) ?? [])])
  if (tt.cumCoLap === null) return tam === null ? null : quanh(tam)
  const thanhVien = new Set<string>()
  for (const [id, i] of kq.cumCua) if (i === tt.cumCoLap) thanhVien.add(id)
  if (tam === null || !thanhVien.has(tam)) return thanhVien
  return new Set([...quanh(tam)].filter((id) => thanhVien.has(id)))
}

/** Target alpha; hover/focus dims harder than isolate alone. */
export function alphaNode(id: string, sang: ReadonlySet<string> | null, tt: TrangThaiNhin): number {
  if (sang === null || sang.has(id)) return 1
  return tt.hoverId !== null || tt.tapTrungId !== null ? ALPHA_MO : ALPHA_MO_CO_LAP
}

export const THOI_GIAN_MO_MS = 150

/** `truoc`/`t0` are set only when this state was itself replaced mid-fade: they let the
 *  next fade start from the alpha actually on screen, not from this state's target. */
export interface TrangThaiSang {
  sang: ReadonlySet<string> | null
  tt: TrangThaiNhin
  truoc?: TrangThaiSang | null
  t0?: number
}

/** Older links of a chain are nearly complete (each lasts <= 150 ms), so only this many
 *  previous levels are kept: a long sweep must not grow memory or per-frame recursion. */
export const TRAN_CHUOI_MO = 2

function catChuoi(s: TrangThaiSang, con: number): TrangThaiSang {
  if (!s.truoc) return s
  return con === 0 ? { ...s, truoc: null } : { ...s, truoc: catChuoi(s.truoc, con - 1) }
}

/** Fade origin after a state change at nowMs: the replaced state, chained to its own
 *  predecessor while that fade is still running, capped at TRAN_CHUOI_MO levels. */
export function noiChuoiMo(
  cu: { truoc: TrangThaiSang | null; t0: number },
  daThay: TrangThaiSang,
  nowMs: number,
): TrangThaiSang {
  const dangMo = cu.truoc !== null && nowMs - cu.t0 < THOI_GIAN_MO_MS
  return catChuoi({ sang: daThay.sang, tt: daThay.tt, truoc: dangMo ? cu.truoc : null, t0: cu.t0 }, TRAN_CHUOI_MO)
}

/** alphaNode eased from the previous state's alpha to the current one over THOI_GIAN_MO_MS
 *  starting at t0Ms. Reduced motion, no previous state or a non-finite clock jump straight
 *  to the target, so a bad timestamp can never leave a node stuck mid-fade. */
export function alphaMuot(
  id: string,
  hienTai: TrangThaiSang,
  truoc: TrangThaiSang | null,
  nowMs: number,
  t0Ms: number,
  giam: boolean,
): number {
  const dich = alphaNode(id, hienTai.sang, hienTai.tt)
  if (giam || truoc === null) return dich
  const k = (nowMs - t0Ms) / THOI_GIAN_MO_MS
  if (!(k < 1)) return dich
  const dau = truoc.truoc
    ? alphaMuot(id, truoc, truoc.truoc, t0Ms, truoc.t0 ?? t0Ms, false)
    : alphaNode(id, truoc.sang, truoc.tt)
  return dau + (dich - dau) * Math.max(0, k)
}

/** 0 below NGUONG_VE_NHAN, linear to 1 at NGUONG_VE_NHAN * 1.5. */
export function alphaNhanTheoZoom(globalScale: number): number {
  const t = (globalScale - NGUONG_VE_NHAN) / (NGUONG_VE_NHAN * 0.5)
  return Math.min(1, Math.max(0, t))
}

export interface UngVienNhan { id: string; x: number; y: number; rong: number; cao: number; uuTien: number }

/** Greedy by descending priority: keep a label unless its box intersects a kept one. */
export function chonNhan(ungVien: readonly UngVienNhan[]): Set<string> {
  // Uniform grid sized to the widest/tallest box: a box spans at most 2 cells per axis,
  // so each candidate is tested only against kept labels in nearby cells (not all k).
  let cw = 0
  let ch = 0
  for (const u of ungVien) {
    if (u.rong > cw) cw = u.rong
    if (u.cao > ch) ch = u.cao
  }
  cw ||= 1
  ch ||= 1
  const luoi = new Map<string, UngVienNhan[]>()
  const giu = new Set<string>()
  for (const u of [...ungVien].sort((a, b) => b.uuTien - a.uuTien)) {
    const x0 = Math.floor(u.x / cw)
    const x1 = Math.floor((u.x + u.rong) / cw)
    const y0 = Math.floor(u.y / ch)
    const y1 = Math.floor((u.y + u.cao) / ch)
    // A non-finite box never intersects anything under strict `<`; indexing it would not terminate.
    if (!Number.isFinite(x0 + x1 + y0 + y1)) {
      giu.add(u.id)
      continue
    }
    let chong = false
    for (let i = x0; i <= x1 && !chong; i++) {
      for (let j = y0; j <= y1 && !chong; j++) {
        chong = luoi.get(`${i},${j}`)?.some(
          (k) => u.x < k.x + k.rong && k.x < u.x + u.rong && u.y < k.y + k.cao && k.y < u.y + u.cao,
        ) === true
      }
    }
    if (chong) continue
    giu.add(u.id)
    for (let i = x0; i <= x1; i++) {
      for (let j = y0; j <= y1; j++) {
        const o = luoi.get(`${i},${j}`)
        if (o) o.push(u)
        else luoi.set(`${i},${j}`, [u])
      }
    }
  }
  return giu
}

/** `chonNhan` for projected 3D labels: a box leaving [0, rong]×[0, cao] is dropped first,
 *  so a label clipped by the frame never claims space from a readable one. A box with a
 *  non-finite coordinate fails the containment test and is dropped too. */
export function chonNhan3D(ungVien: readonly UngVienNhan[], rong: number, cao: number): Set<string> {
  return chonNhan(ungVien.filter((u) => u.x >= 0 && u.y >= 0 && u.x + u.rong <= rong && u.y + u.cao <= cao))
}

/** Breathing radius factor, 1 ± 0.08 over a 3800 ms period; 1 when reduced motion. */
export function heSoTho(tMs: number, phase: number, giamChuyenDong: boolean): number {
  if (giamChuyenDong) return 1
  return 1 + 0.08 * Math.sin((2 * Math.PI * tMs) / 3800 + phase)
}

/** Twinkle alpha in [0.78, 1]; 1 when reduced motion. */
export function alphaLapLanh(tMs: number, phase: number, giamChuyenDong: boolean): number {
  if (giamChuyenDong) return 1
  return 0.89 + 0.11 * Math.sin((2 * Math.PI * tMs) / 1700 + phase)
}
