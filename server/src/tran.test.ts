import { describe, expect, it, vi } from 'vitest'
import * as Y from 'yjs'
import type { Db } from './db.js'
import { demTrangSong, kiemTaoDoc, kiemTran as kiemTranGoc, kiemTranLongTiengNgay, kiemTranPhanHoi } from './tran.js'

/** Các ca dưới chỉ quan tâm câu chữ; trường máy đọc được có describe riêng bên dưới. */
const kiemTran = async (...a: Parameters<typeof kiemTranGoc>): Promise<string | null> =>
  (await kiemTranGoc(...a))?.message ?? null

/**
 * Workspace doc giả: `pages` map có đúng các id truyền vào (kể cả trang trong
 * Thùng rác — xoá mềm vẫn còn key, chỉ xoá hẳn mới gỡ). `null` = chưa có
 * workspace trên server.
 */
function workspaceBytes(pageIds: string[]): Uint8Array {
  const doc = new Y.Doc()
  const pages = doc.getMap('pages')
  for (const id of pageIds) pages.set(id, new Y.Map())
  const bytes = Y.encodeStateAsUpdate(doc)
  doc.destroy()
  return bytes
}

function dbGia(o: {
  role?: 'admin' | 'user'
  bytes?: number
  trang?: string[] | null
  link?: number
  coDoc?: boolean
  tongBytes?: number
  task24h?: number
}) {
  const db: Pick<
    Db,
    | 'docNguoiDung'
    | 'sumFileBytes'
    | 'fetchDocument'
    | 'demLinkCongKhai'
    | 'fetchDocumentUpdatedAt'
    | 'sumFileBytesToanBo'
    | 'demTaskWorker24h'
  > = {
    async demTaskWorker24h() { return o.task24h ?? 0 },
    async docNguoiDung(id) {
      return o.role === undefined ? null : { id, email: '', role: o.role, taoLuc: new Date(), dangNhapCuoi: new Date() }
    },
    async sumFileBytes() { return o.bytes ?? 0 },
    async fetchDocument(name) {
      if (!name.endsWith('/workspace') || o.trang === null) return null
      return workspaceBytes(o.trang ?? [])
    },
    async demLinkCongKhai() { return o.link ?? 0 },
    async fetchDocumentUpdatedAt() { return o.coDoc === true ? new Date() : null },
    sumFileBytesToanBo: vi.fn(async () => o.tongBytes ?? 0),
  }
  return db
}
const tran = { tepMb: 1, tepMbHeThong: 1024, trang: 2, linkCongKhai: 1, phanHoiMoiForm: 1000, longTiengNgay: 3 }

describe('demTrangSong', () => {
  it('đếm số trang còn trong workspace (kể cả Thùng rác), KHÔNG phải số dòng documents', async () => {
    expect(await demTrangSong(dbGia({ trang: ['a', 'b', 'c'] }), 'u')).toBe(3)
  })
  it('chưa có workspace trên server → 0', async () => {
    expect(await demTrangSong(dbGia({ trang: null }), 'u')).toBe(0)
  })
  it('bỏ qua đúng doc đang mở (trang mới đã vào workspace trước khi doc page mở)', async () => {
    expect(await demTrangSong(dbGia({ trang: ['a', 'moi'] }), 'u', 'u/page:moi')).toBe(1)
  })
})

describe('kiemTran', () => {
  it('tệp: đúng bằng trần được, vượt 1 byte bị chặn kèm thông điệp có số MB', async () => {
    const mb = 1024 * 1024
    expect(await kiemTran(dbGia({ role: 'user', bytes: mb - 10 }), tran, 'u', 'tep', 10)).toBeNull()
    const loi = await kiemTran(dbGia({ role: 'user', bytes: mb - 10 }), tran, 'u', 'tep', 11)
    expect(loi).toContain('1 MB')
  })
  it('trang: đã đủ trần → chặn kèm chỉ đường xoá hẳn trong Thùng rác; còn chỗ → qua', async () => {
    expect(await kiemTran(dbGia({ role: 'user', trang: ['a'] }), tran, 'u', 'trang')).toBeNull()
    const loi = await kiemTran(dbGia({ role: 'user', trang: ['a', 'b'] }), tran, 'u', 'trang')
    expect(loi).toContain('2 pages')
    expect(loi).toContain('Trash')
  })
  it('trang đã xoá HẲN (không còn trong workspace) không tính vào trần dù dòng documents còn đó', async () => {
    // documents còn dòng `u/page:cu` (orphanGc chỉ dọn sau 30 ngày) nhưng
    // workspace không còn trỏ tới → không được đếm.
    expect(await kiemTran(dbGia({ role: 'user', trang: ['a'], coDoc: true }), tran, 'u', 'trang')).toBeNull()
  })
  it('link công khai: đã đủ → chặn', async () => {
    expect(await kiemTran(dbGia({ role: 'user', link: 1 }), tran, 'u', 'linkCongKhai')).toContain('1 public links')
  })
  it('admin không bị trần nào', async () => {
    const nhieu = ['a', 'b', 'c', 'd']
    expect(await kiemTran(dbGia({ role: 'admin', trang: nhieu, link: 99, bytes: 9e9 }), tran, 'a', 'trang')).toBeNull()
    expect(await kiemTran(dbGia({ role: 'admin', trang: nhieu, link: 99, bytes: 9e9 }), tran, 'a', 'tep', 1)).toBeNull()
  })
  it('chưa có dòng nguoi_dung (key cũ) → áp trần như user', async () => {
    expect(await kiemTran(dbGia({ trang: ['a', 'b'] }), tran, 'x', 'trang')).not.toBeNull()
  })
})

describe('kiemTran — trường máy đọc được cho client dựng câu theo ngôn ngữ', () => {
  const mb = 1024 * 1024
  it('tệp theo tài khoản: loai tai_khoan + gioiHan là số MB', async () => {
    const loi = await kiemTranGoc(dbGia({ role: 'user', bytes: mb }), tran, 'u', 'tep', 1)
    expect(loi).toMatchObject({ loai: 'tai_khoan', gioiHan: 1 })
  })
  it('tệp theo hệ thống: loai he_thong + gioiHan là số MB hệ thống', async () => {
    const t2 = { ...tran, tepMbHeThong: 3 }
    const loi = await kiemTranGoc(dbGia({ role: 'user', bytes: 0, tongBytes: 3 * mb }), t2, 'u', 'tep', 1)
    expect(loi).toMatchObject({ loai: 'he_thong', gioiHan: 3 })
  })
  it('link công khai: loai link + gioiHan là số link', async () => {
    expect(await kiemTranGoc(dbGia({ role: 'user', link: 1 }), tran, 'u', 'linkCongKhai')).toMatchObject({ loai: 'link', gioiHan: 1 })
  })
  it('trang: loai trang; lồng tiếng ngày: loai long_tieng_ngay', async () => {
    expect(await kiemTranGoc(dbGia({ role: 'user', trang: ['a', 'b'] }), tran, 'u', 'trang')).toMatchObject({ loai: 'trang', gioiHan: 2 })
    expect(await kiemTranGoc(dbGia({ role: 'user', task24h: 3 }), tran, 'u', 'longTiengNgay')).toMatchObject({ loai: 'long_tieng_ngay', gioiHan: 3 })
  })
})

describe('kiemTran tep — trần hệ thống', () => {
  const tran = { tepMb: 200, tepMbHeThong: 1, trang: 500, linkCongKhai: 100, phanHoiMoiForm: 1000, longTiengNgay: 3 }
  it('admin vẫn bị chặn khi tổng toàn hệ thống vượt trần', async () => {
    const db = dbGia({ role: 'admin', bytes: 0, tongBytes: 1024 * 1024 })
    expect(await kiemTran(db, tran, 'leo', 'tep', 1)).toBe('The system file storage is full (1 MB) — clear out old audio.')
  })
  it('user thường: trần hệ thống kiểm TRƯỚC trần owner', async () => {
    const db = dbGia({ role: 'user', bytes: 0, tongBytes: 1024 * 1024 })
    expect(await kiemTran(db, tran, 'leo', 'tep', 1)).toContain('system')
  })
  it('dưới trần hệ thống → admin qua, user thường kiểm trần owner như cũ', async () => {
    expect(await kiemTran(dbGia({ role: 'admin', bytes: 0, tongBytes: 0 }), tran, 'leo', 'tep', 1)).toBeNull()
    expect(
      await kiemTran(dbGia({ role: 'user', bytes: 200 * 1024 * 1024, tongBytes: 0 }), tran, 'leo', 'tep', 1),
    ).toContain('per account')
  })
  it('loại khác (trang/linkCongKhai) không gọi sumFileBytesToanBo', async () => {
    const db = dbGia({ role: 'user', bytes: 0, tongBytes: 0 })
    await kiemTran(db, tran, 'leo', 'linkCongKhai')
    expect(db.sumFileBytesToanBo).not.toHaveBeenCalled()
  })
})

describe('kiemTran longTiengNgay', () => {
  const cau = "You have used up today's dubbing quota — try again in 24 hours."
  it('dưới trần → qua; chạm trần → câu het_luot_ngay', async () => {
    expect(await kiemTran(dbGia({ role: 'user', task24h: 2 }), tran, 'u', 'longTiengNgay')).toBeNull()
    expect(await kiemTran(dbGia({ role: 'user', task24h: 3 }), tran, 'u', 'longTiengNgay')).toBe(cau)
  })
  it('admin không bị trần', async () => {
    expect(await kiemTran(dbGia({ role: 'admin', task24h: 99 }), tran, 'a', 'longTiengNgay')).toBeNull()
  })
  it('chưa có dòng nguoi_dung → áp trần như user', async () => {
    expect(await kiemTran(dbGia({ task24h: 3 }), tran, 'x', 'longTiengNgay')).toBe(cau)
  })
  it('kiemTranLongTiengNgay chạy được với db chỉ có docNguoiDung + demTaskWorker24h', async () => {
    const db = dbGia({ role: 'user', task24h: 3 })
    expect(await kiemTranLongTiengNgay({ docNguoiDung: db.docNguoiDung, demTaskWorker24h: db.demTaskWorker24h }, tran, 'u')).toBe(cau)
  })
})

describe('kiemTaoDoc', () => {
  it('workspace và doc page đã tồn tại → không chặn dù đã đủ trần', async () => {
    expect(await kiemTaoDoc(dbGia({ role: 'user', trang: ['a', 'b'], coDoc: true }), tran, 'u', 'u/page:a')).toBeNull()
    expect(await kiemTaoDoc(dbGia({ role: 'user', trang: ['a', 'b'] }), tran, 'u', 'u/workspace')).toBeNull()
  })
  it('doc page MỚI khi đã đủ trần → thông điệp', async () => {
    expect(await kiemTaoDoc(dbGia({ role: 'user', trang: ['a', 'b'] }), tran, 'u', 'u/page:moi')).toContain('2 pages')
  })
  it('trang mới đã được ghi vào workspace TRƯỚC khi doc page mở → không tự đếm chính nó (tránh lệch một)', async () => {
    // Có 1 trang cũ + trang mới vừa vào workspace (debounce persist kịp ghi):
    // đếm trừ chính doc đang mở = 1 < 2 → được tạo.
    expect(await kiemTaoDoc(dbGia({ role: 'user', trang: ['a', 'moi'] }), tran, 'u', 'u/page:moi')).toBeNull()
  })
})

describe('kiemTranPhanHoi', () => {
  const tranPhanHoi = { tepMb: 200, tepMbHeThong: 1024, trang: 500, linkCongKhai: 100, phanHoiMoiForm: 2, longTiengNgay: 3 }
  // `role` không còn được `kiemTranPhanHoi` tra tới (hàm không nhận `owner`
  // nữa) — giữ tham số này chỉ để MỖI test dưới tự nói rõ nó đang giả lập
  // tình huống chủ nào, và `docNguoiDung` ở đây là mã chết có chủ đích.
  function dbPhanHoi(role: 'admin' | 'user' | null, dem: number) {
    return {
      async docNguoiDung() { return role === null ? null : { id: 'u', email: 'u@x', role, taoLuc: new Date(), dangNhapCuoi: new Date() } },
      async demPhanHoi() { return dem },
    }
  }
  it('dưới trần → null', async () => {
    expect(await kiemTranPhanHoi(dbPhanHoi('user', 1), tranPhanHoi, 'u/page:p')).toBeNull()
  })
  it('chạm trần → chuỗi từ chối nêu giới hạn', async () => {
    expect(await kiemTranPhanHoi(dbPhanHoi('user', 2), tranPhanHoi, 'u/page:p')).toContain('maximum number of responses')
  })
  it('admin CŨNG bị trần: nó chặn ghi của khách vãng lai, không phải của chủ tài khoản', async () => {
    expect(await kiemTranPhanHoi(dbPhanHoi('admin', 99), tranPhanHoi, 'u/page:p')).toContain('maximum number of responses')
  })
  it('không có dòng nguoi_dung → áp trần như user thường', async () => {
    expect(await kiemTranPhanHoi(dbPhanHoi(null, 2), tranPhanHoi, 'u/page:p')).not.toBeNull()
  })
})
