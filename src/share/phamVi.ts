/**
 * Phạm vi của một link chia sẻ. Khai ở MỘT file lá (union
 * chép tay ở nhiều nơi trôi im lặng vì tham số hàm contravariant). Server có bản
 * riêng trong `server/src/db.ts` — hai tsconfig khác nhau, không import chéo.
 */
export type PhamVi = 'cong_khai' | 'dich_danh'

export function laPhamVi(v: unknown): v is PhamVi {
  return v === 'cong_khai' || v === 'dich_danh'
}

/** Server cũ không trả field → `cong_khai`; giá trị lạ → `dich_danh` (fail-closed, cùng phía server). */
export function docPhamVi(v: unknown): PhamVi {
  return v === undefined || v === 'cong_khai' ? 'cong_khai' : 'dich_danh'
}
