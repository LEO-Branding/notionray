import { describe, it, expect } from 'vitest'
import path from 'node:path'
import {
  khoaTrang,
  layParentId,
  canhBaoChaThieu,
  dungTraFileTheoDuongDan,
  vaLienKetMarkdown,
  laLoiXacThuc,
  goNhayBaoNgoai,
} from './dieuPhoi'
import type { NutNotion } from './quet'

describe('khoaTrang', () => {
  it('ghép notionId và loai — hai loai khác nhau của cùng notionId phải ra hai khoá khác nhau', () => {
    expect(khoaTrang('abc', 'md')).toBe('abc:md')
    expect(khoaTrang('abc', 'csv')).not.toBe(khoaTrang('abc', 'md'))
  })
})

describe('layParentId', () => {
  it('không có chaNotionId thì không có parent', () => {
    expect(layParentId(undefined, {})).toBeUndefined()
  })

  it('tra đúng id 32-hex thông thường (nút cha là html)', () => {
    expect(layParentId('abc123', { 'abc123:html': 'page-1' })).toBe('page-1')
  })

  it('tra đúng id thu-muc: một cấp', () => {
    expect(layParentId('thu-muc:Private & Shared', {})).toBeUndefined()
    expect(layParentId('thu-muc:Private & Shared', { 'thu-muc:Private & Shared:vatChua': 'page-9' })).toBe('page-9')
  })

  it('tra đúng id thu-muc: LỒNG SÂU chứa dấu / — không bị tách hay biến dạng như đường dẫn', () => {
    const chaNotionId = 'thu-muc:Private & Shared/Dự án A'
    const ledgerTrang = {
      'thu-muc:Private & Shared:vatChua': 'page-9',
      'thu-muc:Private & Shared/Dự án A:vatChua': 'page-10',
    }
    expect(layParentId(chaNotionId, ledgerTrang)).toBe('page-10')
  })

  // I2 — Notion xuất CẢ csv LẪN html/md của một database dưới CÙNG một
  // notionId (đo thật: 5 cặp ở export B, 1 cặp ở export A). Cả 5 cặp ở
  // export B đều làm CHA của 25-35 trang con — luôn là bản html/md, KHÔNG
  // BAO GIỜ là bản csv (đã tự đo bằng quetThuMuc trên dữ liệu thật).
  it('id trùng giữa csv và html/md: ưu tiên bản TRANG (html/md) làm cha, không phải csv', () => {
    const chaNotionId = 'abcdef0123456789abcdef0123456789'
    const ledgerTrang = {
      [khoaTrang(chaNotionId, 'csv')]: 'page-csv',
      [khoaTrang(chaNotionId, 'html')]: 'page-html',
    }
    expect(layParentId(chaNotionId, ledgerTrang)).toBe('page-html')
  })

  // Không được LOẠI HẲN csv khỏi ứng viên cha, vì gây hồi
  // quy: đo được 7 thư mục ở export B mà file trang đi kèm CHỈ có
  // .csv (không hề có .html/.md cùng id) — bản csv CHÍNH LÀ trang duy nhất
  // đại diện cho id đó. Đếm trực tiếp 3/7: `AI Startup Ideas a75c0e5e…` có
  // 251 trang con, 2 thư mục "Project 1 Budget/Timeline" thêm 6 → tối thiểu
  // 257 trang tra ra `undefined` nếu loại hẳn csv. csv phải là fallback CUỐI
  // CÙNG, không phải bị loại — trường hợp CHỈ có csv (không có html/md nào
  // từng tồn tại cho id đó) không thể phân biệt được với "html chưa tạo" chỉ
  // bằng cách nhìn vào ledgerTrang tại một thời điểm, nên quy tắc phải nhất
  // quán: còn ứng viên nào tốt hơn thì dùng, hết thì mới rơi về csv.
  it('cha CHỈ tồn tại dưới dạng csv (không có html/md nào cùng id) — vẫn phải tra ra đúng pageId của nó', () => {
    const chaNotionId = 'a75c0e5e00000000000000000000000'
    const ledgerTrang = { [khoaTrang(chaNotionId, 'csv')]: 'page-ai-startup-ideas' }
    expect(layParentId(chaNotionId, ledgerTrang)).toBe('page-ai-startup-ideas')
  })

  it('không có ứng viên nào (kể cả csv) thì vẫn undefined — để canhBaoChaThieu ghi vết', () => {
    expect(layParentId('mot-id-khong-ton-tai', {})).toBeUndefined()
  })
})

describe('canhBaoChaThieu', () => {
  const nut = (chaNotionId?: string): Pick<NutNotion, 'ten' | 'duongDan' | 'chaNotionId'> => ({
    ten: 'Trang X', duongDan: 'C:/x/Trang X abc.md', chaNotionId,
  })

  it('không có chaNotionId thì không cảnh báo', () => {
    expect(canhBaoChaThieu(nut(undefined), undefined)).toBeNull()
  })

  it('có chaNotionId và đã tra ra parentId thì không cảnh báo', () => {
    expect(canhBaoChaThieu(nut('cha-1'), 'page-cha')).toBeNull()
  })

  it('có chaNotionId nhưng KHÔNG tra ra parentId — cảnh báo kèm notionId của cha và đường dẫn nút', () => {
    const cb = canhBaoChaThieu(nut('cha-1'), undefined)
    expect(cb).not.toBeNull()
    expect(cb!.nut).toBe('C:/x/Trang X abc.md')
    expect(cb!.loi).toContain('cha-1')
    expect(cb!.loi).toContain('GỐC')
  })

  it('nút vatChua (duongDan rỗng) thì dùng ten làm nhãn thay vì đường dẫn', () => {
    const cb = canhBaoChaThieu({ ten: 'Nhóm Y', duongDan: '', chaNotionId: 'cha-2' }, undefined)
    expect(cb!.nut).toBe('Nhóm Y')
  })
})

describe('dungTraFileTheoDuongDan', () => {
  const goc = 'C:/export'
  const vatChuaGoc: NutNotion = {
    notionId: 'thu-muc:Private & Shared', ten: 'Private & Shared', duongDan: '', loai: 'vatChua',
  }
  const trangHtml: NutNotion = {
    notionId: 'deadbeefdeadbeefdeadbeefdeadbeef',
    ten: 'Trang X',
    duongDan: path.join(goc, 'Private & Shared', 'Dự án A', 'Trang X deadbeefdeadbeefdeadbeefdeadbeef.html'),
    loai: 'html',
    chaNotionId: 'thu-muc:Private & Shared/Dự án A',
  }
  // Cặp trùng id — csv và html của cùng một database, khác file khác loai.
  const trangCsv: NutNotion = {
    notionId: 'abcdef0123456789abcdef0123456789',
    ten: 'Bang Mau',
    duongDan: path.join(goc, 'Bang Mau abcdef0123456789abcdef0123456789_all.csv'),
    loai: 'csv',
  }
  const trangHtmlCungId: NutNotion = {
    notionId: 'abcdef0123456789abcdef0123456789',
    ten: 'Bang Mau',
    duongDan: path.join(goc, 'Bang Mau abcdef0123456789abcdef0123456789.html'),
    loai: 'html',
  }

  it('loại nút vatChua ra khỏi bảng — chúng không có file thật', () => {
    const bang = dungTraFileTheoDuongDan([vatChuaGoc, trangHtml])
    expect(bang.has(path.resolve(vatChuaGoc.duongDan))).toBe(false)
    expect(bang.size).toBe(1)
  })

  it('đưa nút file thật vào bảng, khoá GỘP notionId:loai (không phải notionId trần)', () => {
    const bang = dungTraFileTheoDuongDan([vatChuaGoc, trangHtml])
    expect(bang.get(path.resolve(trangHtml.duongDan))).toBe(khoaTrang(trangHtml.notionId, 'html'))
  })

  it('cặp trùng notionId (csv + html khác file) tra ra HAI khoá khác nhau theo ĐÚNG đường dẫn của từng file', () => {
    const bang = dungTraFileTheoDuongDan([trangCsv, trangHtmlCungId])
    expect(bang.get(path.resolve(trangCsv.duongDan))).toBe(khoaTrang(trangCsv.notionId, 'csv'))
    expect(bang.get(path.resolve(trangHtmlCungId.duongDan))).toBe(khoaTrang(trangHtmlCungId.notionId, 'html'))
  })
})

describe('vaLienKetMarkdown', () => {
  const thuMuc = 'C:/export/Private & Shared/Dự án A'
  const khoaY = khoaTrang('notion-id-y', 'html')
  const khoaZ = khoaTrang('notion-id-z', 'html')
  const traFile = new Map<string, string>([
    [path.resolve(thuMuc, 'Trang Y deadbeefdeadbeefdeadbeefdeadbee2.html'), khoaY],
    [path.resolve(thuMuc, 'Trang Z deadbeefdeadbeefdeadbeefdeadbee3.html'), khoaZ],
  ])

  it('thay đúng token bằng ?page=<pageId> khi tra được cả file lẫn ledger, hoanTat=true khi chỉ có 1 link', () => {
    const lienKet = [{ token: 'Trang%20Y%20deadbeefdeadbeefdeadbeefdeadbee2.html', dich: 'Trang Y deadbeefdeadbeefdeadbeefdeadbee2.html' }]
    const markdown = '[Xem thêm](Trang%20Y%20deadbeefdeadbeefdeadbeefdeadbee2.html)'
    const { markdown: moi, doi, hoanTat } = vaLienKetMarkdown(markdown, lienKet, thuMuc, traFile, { [khoaY]: 'page-77' })
    expect(doi).toBe(true)
    expect(hoanTat).toBe(true)
    expect(moi).toBe('[Xem thêm](?page=page-77)')
  })

  // Đích KHÔNG có trong bảng tra nghĩa là file đó không
  // tồn tại trong bản export (đã bị xoá khỏi Notion, hoặc chưa bao giờ có) —
  // VĨNH VIỄN không vá được, không giống trường hợp "đích có thật nhưng
  // chưa tới lượt tạo" (test bên dưới). Nếu cả hai lý do đều bị
  // gộp vào `thieu` như nhau thì trang có 1 link hỏng vĩnh viễn + phần
  // còn lại đã vá xong hết cũng KHÔNG BAO GIỜ vào `vaLienKet` — bị
  // `thayNoiDung` PUT lại vô ích ở MỌI lượt chạy sau.
  it('giữ nguyên token khi file đích không nằm trong bảng tra (không có trong export) — hoanTat=true vì đây là VĨNH VIỄN không vá được, không phải "còn thiếu"', () => {
    const lienKet = [{ token: 'khong-ton-tai.html', dich: 'khong-ton-tai.html' }]
    const markdown = '[Đi đâu đó](khong-ton-tai.html)'
    const { markdown: moi, doi, hoanTat } = vaLienKetMarkdown(markdown, lienKet, thuMuc, traFile, {})
    expect(doi).toBe(false)
    expect(hoanTat).toBe(true)
    expect(moi).toBe(markdown)
  })

  // Link trỏ tới file không có trong ánh xạ (trang đã xoá
  // khỏi export) giữ nguyên làm chữ và phải GHI VÀO BÁO CÁO. Nếu ca
  // "không có trong traFile" chỉ `continue` lặng lẽ thì link chéo chết không
  // lưới nào bắt được trong khi báo cáo vẫn ghi "Lỗi: 0".
  it('trả về đúng link không tra ra được (không có trong traFile) trong khongTraDuoc để caller ghi báo cáo', () => {
    const lienKet = [{ token: 'khong-ton-tai.html', dich: 'khong-ton-tai.html' }]
    const markdown = '[Đi đâu đó](khong-ton-tai.html)'
    const { khongTraDuoc } = vaLienKetMarkdown(markdown, lienKet, thuMuc, traFile, {})
    expect(khongTraDuoc).toEqual([{ token: 'khong-ton-tai.html', dich: 'khong-ton-tai.html' }])
  })

  it('khongTraDuoc CHỈ gồm link không có trong traFile — link có trong traFile nhưng chưa có pageId (còn "thiếu") KHÔNG được tính vào đây', () => {
    const lienKet = [
      { token: 'khong-ton-tai.html', dich: 'khong-ton-tai.html' },
      { token: 'Trang%20Y%20deadbeefdeadbeefdeadbeefdeadbee2.html', dich: 'Trang Y deadbeefdeadbeefdeadbeefdeadbee2.html' },
    ]
    const markdown = '[Mất](khong-ton-tai.html) và [Y](Trang%20Y%20deadbeefdeadbeefdeadbeefdeadbee2.html)'
    // Y có trong traFile nhưng CHƯA có pageId trong ledger — "thiếu", không
    // phải "không tra ra được".
    const { khongTraDuoc } = vaLienKetMarkdown(markdown, lienKet, thuMuc, traFile, {})
    expect(khongTraDuoc).toEqual([{ token: 'khong-ton-tai.html', dich: 'khong-ton-tai.html' }])
  })

  it('không có link nào không tra ra được thì khongTraDuoc là mảng rỗng', () => {
    const lienKet = [{ token: 'Trang%20Y%20deadbeefdeadbeefdeadbeefdeadbee2.html', dich: 'Trang Y deadbeefdeadbeefdeadbeefdeadbee2.html' }]
    const markdown = '[Xem thêm](Trang%20Y%20deadbeefdeadbeefdeadbeefdeadbee2.html)'
    const { khongTraDuoc } = vaLienKetMarkdown(markdown, lienKet, thuMuc, traFile, { [khoaY]: 'page-77' })
    expect(khongTraDuoc).toEqual([])
  })

  it('1 link tới file không tồn tại trong export + 1 link tra ra được — hoanTat=true (phần không tồn tại không tính là thiếu)', () => {
    const lienKet = [
      { token: 'khong-ton-tai.html', dich: 'khong-ton-tai.html' },
      { token: 'Trang%20Y%20deadbeefdeadbeefdeadbeefdeadbee2.html', dich: 'Trang Y deadbeefdeadbeefdeadbeefdeadbee2.html' },
    ]
    const markdown = '[Mất](khong-ton-tai.html) và [Y](Trang%20Y%20deadbeefdeadbeefdeadbeefdeadbee2.html)'
    const { markdown: moi, doi, hoanTat } = vaLienKetMarkdown(markdown, lienKet, thuMuc, traFile, { [khoaY]: 'page-77' })
    expect(doi).toBe(true)
    expect(hoanTat).toBe(true)
    expect(moi).toBe('[Mất](khong-ton-tai.html) và [Y](?page=page-77)')
  })

  it('giữ nguyên token khi có trong bảng tra nhưng trang đích CHƯA có pageId trong ledger, hoanTat=false', () => {
    const lienKet = [{ token: 'Trang%20Y%20deadbeefdeadbeefdeadbeefdeadbee2.html', dich: 'Trang Y deadbeefdeadbeefdeadbeefdeadbee2.html' }]
    const markdown = '[Xem thêm](Trang%20Y%20deadbeefdeadbeefdeadbeefdeadbee2.html)'
    const { doi, hoanTat } = vaLienKetMarkdown(markdown, lienKet, thuMuc, traFile, {})
    expect(doi).toBe(false)
    expect(hoanTat).toBe(false)
  })

  // I1 — trang có NHIỀU link, chỉ một phần tra được (trang đích còn lại nằm
  // ngoài --gioi-han hoặc chưa tới lượt tạo). Trước bản vá: `doi === true` là
  // đủ để đánh dấu "đã vá xong" trong ledger, làm phần link còn thiếu bị bỏ
  // sót VĨNH VIỄN dù trang đích được tạo ở lượt chạy sau. Nay `hoanTat` phải
  // tách riêng khỏi `doi` để caller (nhap-notion.ts) chỉ đánh dấu xong khi
  // hoanTat=true.
  it('2 link, chỉ 1 tra được — doi=true (đã vá phần tra được) NHƯNG hoanTat=false (còn thiếu)', () => {
    const lienKet = [
      { token: 'Trang%20Y%20deadbeefdeadbeefdeadbeefdeadbee2.html', dich: 'Trang Y deadbeefdeadbeefdeadbeefdeadbee2.html' },
      { token: 'Trang%20Z%20deadbeefdeadbeefdeadbeefdeadbee3.html', dich: 'Trang Z deadbeefdeadbeefdeadbeefdeadbee3.html' },
    ]
    const markdown = '[Y](Trang%20Y%20deadbeefdeadbeefdeadbeefdeadbee2.html) và [Z](Trang%20Z%20deadbeefdeadbeefdeadbeefdeadbee3.html)'
    // Chỉ Y đã có pageId trong ledger, Z thì chưa (trang đích ngoài --gioi-han).
    const { markdown: moi, doi, hoanTat } = vaLienKetMarkdown(markdown, lienKet, thuMuc, traFile, { [khoaY]: 'page-77' })
    expect(doi).toBe(true)
    expect(hoanTat).toBe(false)
    expect(moi).toBe('[Y](?page=page-77) và [Z](Trang%20Z%20deadbeefdeadbeefdeadbeefdeadbee3.html)')
  })

  it('không có link nào — hoanTat=true (không có gì thiếu)', () => {
    const { doi, hoanTat } = vaLienKetMarkdown('không có link', [], thuMuc, traFile, {})
    expect(doi).toBe(false)
    expect(hoanTat).toBe(true)
  })
})

describe('laLoiXacThuc', () => {
  it('nhận diện lỗi unauthorized từ taoTrang/thayNoiDung (field error của bearer-auth middleware)', () => {
    expect(laLoiXacThuc(new Error('unauthorized'))).toBe(true)
  })

  it('nhận diện lỗi HTTP 401 từ taiMediaVaThay', () => {
    expect(laLoiXacThuc(new Error('Tải ảnh lên thất bại: HTTP 401 — khoá API không hợp lệ hoặc đã hết hạn, dừng nhập.'))).toBe(true)
  })

  it('không nhận nhầm lỗi khác (400, 404, 503,…)', () => {
    expect(laLoiXacThuc(new Error('invalid_body'))).toBe(false)
    expect(laLoiXacThuc(new Error('HTTP 404'))).toBe(false)
  })
})

describe('goNhayBaoNgoai', () => {
  it('gỡ nháy kép bao ngoài', () => {
    expect(goNhayBaoNgoai('"nk:test:0000"')).toBe('nk:test:0000')
  })

  it('gỡ nháy đơn bao ngoài', () => {
    expect(goNhayBaoNgoai("'nk:test:0000'")).toBe('nk:test:0000')
  })

  it('không có nháy thì giữ nguyên (chỉ trim khoảng trắng thừa)', () => {
    expect(goNhayBaoNgoai('  nk:test:0000  ')).toBe('nk:test:0000')
  })

  it('nháy chỉ ở một đầu thì KHÔNG gỡ — tránh cắt nhầm khoá thật có ký tự nháy hợp lệ', () => {
    expect(goNhayBaoNgoai('"nk:test:0000')).toBe('"nk:test:0000')
  })
})
