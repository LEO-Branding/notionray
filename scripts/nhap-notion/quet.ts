// Pha 1 — quét thư mục export của Notion thành cây nút trang.
//
// Notion đặt tên theo mẫu `<Tên> <hash32>.<đuôi>`, và trang có trang con thì
// đứng cạnh một thư mục CÙNG TÊN chứa chúng. File không mang hash (index.html,
// image 26.png) không phải trang.

import fs from 'node:fs'
import path from 'node:path'

/** Hash Notion: đúng 32 ký tự hex, đứng cuối tên (trước `_all` của CSV database
 *  hoặc `_` cuối tên thư mục teamspace mà Notion thêm vào). */
const MAU_TEN = /^(.+?) ([0-9a-f]{32})(?:_all)?_?$/

export function tachTenVaId(tenFile: string): { ten: string; notionId: string } | null {
  const khongDuoi = tenFile.replace(/\.(md|html|csv)$/i, '')
  const khop = MAU_TEN.exec(khongDuoi)
  if (khop === null) return null
  return { ten: khop[1], notionId: khop[2] }
}

export interface NutNotion {
  notionId: string
  ten: string
  /** Đường dẫn tuyệt đối tới file. Chuỗi rỗng với nút `vatChua`. */
  duongDan: string
  loai: 'md' | 'html' | 'csv' | 'vatChua'
  chaNotionId?: string
}

const DUOI_TRANG: Record<string, NutNotion['loai']> = { '.md': 'md', '.html': 'html', '.csv': 'csv' }

/** Thư mục có chứa (đệ quy) ít nhất một file trang? Thư mục chỉ chứa ảnh thì
 *  KHÔNG sinh nút vật chứa — nó là kho asset, không phải trang. */
function coTrangBenTrong(thuMuc: string): boolean {
  for (const muc of fs.readdirSync(thuMuc, { withFileTypes: true })) {
    const duongDan = path.join(thuMuc, muc.name)
    if (muc.isDirectory()) {
      if (coTrangBenTrong(duongDan)) return true
      continue
    }
    if (DUOI_TRANG[path.extname(muc.name).toLowerCase()] !== undefined && tachTenVaId(muc.name) !== null) {
      return true
    }
  }
  return false
}

/**
 * Duyệt theo bề rộng nên kết quả luôn CHA TRƯỚC CON — pha tạo trang dựa vào
 * đúng tính chất này vì `parentId` phải trỏ trang đang sống, nếu không API trả
 * 404.
 */
export function quetThuMuc(gocNguon: string): NutNotion[] {
  const ketQua: NutNotion[] = []
  const hangDoi: Array<{ thuMuc: string; chaNotionId?: string }> = [{ thuMuc: gocNguon }]

  while (hangDoi.length > 0) {
    const { thuMuc, chaNotionId } = hangDoi.shift()!
    const mucCon = fs.readdirSync(thuMuc, { withFileTypes: true })
    // Tên file trang (không đuôi) đứng ở thư mục này — dùng để biết một thư mục
    // con là "vật chứa trang con của trang X" hay là một nhóm không có trang.
    const tenTrangTaiDay = new Set(
      mucCon
        .filter((m) => m.isFile() && DUOI_TRANG[path.extname(m.name).toLowerCase()] !== undefined)
        .map((m) => m.name.replace(/\.(md|html|csv)$/i, '')),
    )

    for (const muc of mucCon) {
      const duongDan = path.join(thuMuc, muc.name)
      if (muc.isFile()) {
        const loai = DUOI_TRANG[path.extname(muc.name).toLowerCase()]
        if (loai === undefined) continue
        const tach = tachTenVaId(muc.name)
        if (tach === null) continue
        ketQua.push({ ...tach, duongDan, loai, chaNotionId })
        continue
      }
      if (!muc.isDirectory()) continue
      if (!coTrangBenTrong(duongDan)) continue

      const tach = tachTenVaId(muc.name)
      if (tach !== null && tenTrangTaiDay.has(muc.name)) {
        // Thư mục đi kèm một file trang cùng tên: trang con nằm dưới trang đó.
        hangDoi.push({ thuMuc: duongDan, chaNotionId: tach.notionId })
        continue
      }
      if (tach !== null) {
        // Có hash nhưng không có file trang cùng tên (teamspace của export B):
        // dựng nút vật chứa để giữ nhánh, nếu không cả cây con bị đẩy lên gốc.
        ketQua.push({ ...tach, duongDan: '', loai: 'vatChua', chaNotionId })
        hangDoi.push({ thuMuc: duongDan, chaNotionId: tach.notionId })
        continue
      }
      // Không hash (vd `Private & Shared`): dùng chính tên thư mục làm id để
      // nhánh vẫn có một trang gốc mang tên đó.
      const idThuMuc = `thu-muc:${path.relative(gocNguon, duongDan).replace(/\\/g, '/')}`
      ketQua.push({ notionId: idThuMuc, ten: muc.name, duongDan: '', loai: 'vatChua', chaNotionId })
      hangDoi.push({ thuMuc: duongDan, chaNotionId: idThuMuc })
    }
  }
  return ketQua
}
