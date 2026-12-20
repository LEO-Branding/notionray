import type { Db } from '../db.js'
import type { taoKeyDauTien } from '../taoKeyDauTien.js'
import { phanTichThamSo } from './phanTichThamSoTaoKey.js'

export interface PhuThuocTaoKey {
  taoDb: (url: string) => Promise<Db>
  taoKey: typeof taoKeyDauTien
  ghiKey: (s: string) => void
  ghiLoi: (s: string) => void
}

/** Trả mã thoát: 2 sai cú pháp, 1 thiếu DATABASE_URL hoặc tạo key lỗi. Chỉ key được ghi ra stdout để script lấy bằng $(...). */
export async function chayTaoKey(argv: string[], env: Record<string, string | undefined>, d: PhuThuocTaoKey): Promise<number> {
  const tham = phanTichThamSo(argv)
  if ('loi' in tham) {
    d.ghiLoi(tham.loi)
    return 2
  }
  const url = env.DATABASE_URL
  if (!url) {
    d.ghiLoi('Thiếu DATABASE_URL')
    return 1
  }
  const db = await d.taoDb(url)
  try {
    d.ghiKey(`${await d.taoKey(db, tham)}\n`)
    return 0
  } catch (err) {
    d.ghiLoi(err instanceof Error ? err.message : String(err))
    return 1
  } finally {
    await db.end()
  }
}
