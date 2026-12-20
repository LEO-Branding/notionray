// src/lichSuPhienBan/gomMoc.ts
//
// Thuần: gộp các mốc liên tiếp có cùng hash (trang không đổi giữa hai lần
// chụp) thành một dòng để danh sách không lặp 20 dòng giống hệt nhau.
import type { MocSnapshot } from './lichSuApi'

export interface NhomMoc {
  /** Mốc MỚI nhất — dùng làm nhãn và làm bản để tải/khôi phục. */
  moiNhat: MocSnapshot
  /** Mốc CŨ nhất cùng hash — hiện phụ đề "không đổi từ …" khi soMoc > 1. */
  cuNhat: MocSnapshot
  soMoc: number
}

/** `moc` phải đã sắp mới nhất trước (server đảm bảo). Gộp theo thời gian, không theo kind. */
export function gomMoc(moc: readonly MocSnapshot[]): NhomMoc[] {
  const ra: NhomMoc[] = []
  for (const m of moc) {
    const cuoi = ra[ra.length - 1]
    if (cuoi !== undefined && cuoi.cuNhat.hash === m.hash) {
      cuoi.cuNhat = m
      cuoi.soMoc += 1
    } else {
      ra.push({ moiNhat: m, cuNhat: m, soMoc: 1 })
    }
  }
  return ra
}

/** Hai nhóm tiêu đề của dialog: "24 giờ gần đây" (hourly) và "30 ngày" (daily), theo kind của mốc mới nhất. */
export function chiaNhom(nhom: readonly NhomMoc[]): { gio: NhomMoc[]; ngay: NhomMoc[] } {
  return {
    gio: nhom.filter((n) => n.moiNhat.kind === 'hourly'),
    ngay: nhom.filter((n) => n.moiNhat.kind === 'daily'),
  }
}
