// src/agent/chuyenDoiHeadless.test.ts
import { describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import {
  markdownToBlocks, suaNoiDungUpdate, docMarkdownTuUpdate, docLoaiMatMat,
  docDanhSachTrang, taoTrangUpdate, suaMetaUpdate, createId, docDanhSachNhom,
  docTextTuUpdate, normalizeForSearch, thayDubtrackUpdate, docThamChieuFile, docDuLieuLongTieng,
  docBangUpdate, suaHangBangUpdate,
} from './chuyenDoiHeadless'
import { createCategory } from '../collab/workspace'
import { KHOA_BANG_CONG_THUC } from './matMatMarkdown'
import { normalizeForSearch as normalizeApp } from '../utils/searchPages'
import { EMPTY_QUESTION, serializeQuestion } from '../blocknote/blocks/form/formModel'

function timXmlTextDau(node: Y.XmlFragment | Y.XmlElement): Y.XmlText | null {
  for (let i = 0; i < node.length; i++) {
    const con = node.get(i)
    if (con instanceof Y.XmlText) return con
    if (con instanceof Y.XmlElement) {
      const sau = timXmlTextDau(con)
      if (sau !== null) return sau
    }
  }
  return null
}

describe('nội dung: markdown <-> Y update', () => {
  it('round-trip heading + đậm + danh sách', () => {
    const md = '# Tiêu đề\n\nChữ **đậm**.\n\n- một\n- hai\n'
    const update = suaNoiDungUpdate(null, markdownToBlocks(md), 'replace')
    const ra = docMarkdownTuUpdate(update)
    expect(ra).toContain('# Tiêu đề')
    expect(ra).toContain('**đậm**')
    // Quy ước xuất markdown sẵn có của repo dùng '*' cho danh sách không thứ
    // tự (xem src/blocknote/markdownExport.test.ts) — không phải '-'.
    expect(ra).toContain('* một')
  })

  it('round-trip fence tuỳ chỉnh mermaid và chart', () => {
    const md = '```mermaid\ngraph TD;\nA-->B;\n```\n\n```chart\n{"type":"bar"}\n```\n'
    const ra = docMarkdownTuUpdate(suaNoiDungUpdate(null, markdownToBlocks(md), 'replace'))
    expect(ra).toContain('```mermaid')
    expect(ra).toContain('A-->B;')
    expect(ra).toContain('```chart')
  })

  it('round-trip callout, toggle và hai cột qua directive ::: — chuỗi ra là hợp đồng, so tuyệt đối', () => {
    const md = ':::callout{tone=warn}\nCẩn thận **nhé**\n:::\n\n:::toggle[Xem thêm]\ncon 1\n\n* con 2\n:::\n\n::::columns\n:::column\nTrái\n:::\n:::column\n## Phải\n:::\n::::\n'
    const ra = docMarkdownTuUpdate(suaNoiDungUpdate(null, markdownToBlocks(md), 'replace'))
    expect(ra).toBe(
      ':::callout{tone=warn}\n\nCẩn thận **nhé**\n\n:::\n\n' +
      ':::toggle[Xem thêm]\n\ncon 1\n\n* con 2\n\n:::\n\n' +
      '::::columns\n\n:::column\n\nTrái\n\n:::\n\n:::column\n\n## Phải\n\n:::\n\n::::\n',
    )
    // Vòng hai: nhập lại chính chuỗi xuất ra vẫn về đúng ba loại — điều kiện để GET→PUT không trôi
    const lai = markdownToBlocks(ra) as { type: string }[]
    expect(lai.map((b) => b.type)).toEqual(['callout', 'toggleListItem', 'columnList'])
  })

  it('append không đụng node cũ — sửa song song của user sống sót', () => {
    const goc = suaNoiDungUpdate(null, markdownToBlocks('Đoạn một'), 'replace')
    // User sửa song song trên bản sao của mình
    const docUser = new Y.Doc()
    Y.applyUpdate(docUser, goc)
    const vecGoc = Y.encodeStateVector(docUser)
    const text = timXmlTextDau(docUser.getXmlFragment('document-store'))
    expect(text).not.toBeNull()
    text!.insert(text!.length, ' — user chèn')
    const diffUser = Y.encodeStateAsUpdate(docUser, vecGoc)
    // Agent append trên SNAPSHOT gốc (chưa thấy sửa đổi của user)
    const diffAgent = suaNoiDungUpdate(goc, markdownToBlocks('Đoạn hai'), 'append')
    // Merge cả hai vào một doc — cả hai phía phải cùng sống
    const gop = new Y.Doc()
    Y.applyUpdate(gop, goc)
    Y.applyUpdate(gop, diffUser)
    Y.applyUpdate(gop, diffAgent)
    const ra = docMarkdownTuUpdate(Y.encodeStateAsUpdate(gop))
    expect(ra).toContain('user chèn')
    expect(ra).toContain('Đoạn hai')
  })

  it('append vào doc đã có block — không bị ProseMirror âm thầm loại bỏ blockGroup thứ hai', () => {
    // Chống tái phát: chèn thẳng blockGroup mới làm ANH EM
    // ở gốc fragment. Gốc fragment chỉ được phép có đúng 1 blockGroup — schema
    // `doc` của ProseMirror chỉ nhận 1 blockGroup con nên blockGroup thứ hai
    // (toàn bộ nội dung agent vừa append) bị loại bỏ ÂM THẦM, không ném lỗi,
    // khi đọc lại qua yXmlFragmentToProseMirrorRootNode.
    //
    // Áp diffAgent ĐƠN LẺ lên goc — KHÔNG có diff của user chen vào — để tách
    // hẳn khỏi khả năng CRDT merge với side khác che giấu lỗi.
    const goc = suaNoiDungUpdate(null, markdownToBlocks('Đoạn một'), 'replace')
    const diffAgent = suaNoiDungUpdate(goc, markdownToBlocks('Đoạn hai'), 'append')
    const doc = new Y.Doc()
    Y.applyUpdate(doc, goc)
    Y.applyUpdate(doc, diffAgent)
    const ra = docMarkdownTuUpdate(Y.encodeStateAsUpdate(doc))
    expect(ra).toContain('Đoạn một')
    expect(ra).toContain('Đoạn hai')
  })

  // Nhánh `append` vào fragment RỖNG là luồng phổ biến nhất của agent (tạo
  // trang không kèm markdown rồi append), nhưng MỌI test append đều
  // append vào doc đã có nội dung — xoá `|| frag.length === 0` khỏi
  // `suaNoiDungUpdate` mà cả hai file test vẫn xanh. Hai ca dưới khoá nhánh đó.
  it('append vào doc CHƯA có nội dung — chèn được thay vì ném', () => {
    const u = suaNoiDungUpdate(null, markdownToBlocks('Đoạn một'), 'append')
    expect(docMarkdownTuUpdate(u)).toContain('Đoạn một')
  })

  it('append vào doc vừa bị replace xoá sạch — vẫn chèn được', () => {
    const goc = suaNoiDungUpdate(null, markdownToBlocks('Cũ'), 'replace')
    const xoaSach = suaNoiDungUpdate(goc, [], 'replace')
    const doc = new Y.Doc()
    Y.applyUpdate(doc, goc)
    Y.applyUpdate(doc, xoaSach)
    Y.applyUpdate(doc, suaNoiDungUpdate(Y.encodeStateAsUpdate(doc), markdownToBlocks('Mới'), 'append'))
    const ra = docMarkdownTuUpdate(Y.encodeStateAsUpdate(doc))
    expect(ra).toContain('Mới')
    expect(ra).not.toContain('Cũ')
  })

  it('append khi phần tử gốc KHÔNG phải blockGroup → NÉM, không nuốt nội dung', () => {
    // Fragment có XmlText ở gốc (doc lạ/hỏng): ép kiểu thẳng thì hoặc
    // ném TypeError khó lần, hoặc chèn vào sai cha rồi mất chữ ÂM THẦM trong
    // khi route vẫn trả 200.
    const doc = new Y.Doc()
    const frag = doc.getXmlFragment('document-store')
    frag.insert(0, [new Y.XmlText('rác')])
    const hienTai = Y.encodeStateAsUpdate(doc)
    expect(() => suaNoiDungUpdate(hienTai, markdownToBlocks('Đoạn hai'), 'append'))
      .toThrow(/blockGroup/)
  })

  it('replace vẫn chạy được trên fragment gốc hỏng — đè sạch là đường thoát', () => {
    const doc = new Y.Doc()
    doc.getXmlFragment('document-store').insert(0, [new Y.XmlText('rác')])
    const u = suaNoiDungUpdate(Y.encodeStateAsUpdate(doc), markdownToBlocks('Sạch'), 'replace')
    Y.applyUpdate(doc, u)
    expect(docMarkdownTuUpdate(Y.encodeStateAsUpdate(doc))).toContain('Sạch')
  })

  it('replace chỉ còn nội dung mới', () => {
    const goc = suaNoiDungUpdate(null, markdownToBlocks('Nội dung cũ'), 'replace')
    const diff = suaNoiDungUpdate(goc, markdownToBlocks('Nội dung mới'), 'replace')
    const doc = new Y.Doc()
    Y.applyUpdate(doc, goc)
    Y.applyUpdate(doc, diff)
    const ra = docMarkdownTuUpdate(Y.encodeStateAsUpdate(doc))
    expect(ra).toContain('Nội dung mới')
    expect(ra).not.toContain('Nội dung cũ')
  })
})

describe('docMarkdownTuUpdate: @trang ra markdown [Tên](?page=<id>)', () => {
  // Vì sao có tham số workspace: bundle chạy headless ở server, KHÔNG có bridge
  // App, nên muốn ghi tên trang vào markdown phải đưa workspace doc vào. Thiếu
  // workspace doc thì đường này xuất nguyên văn chữ "Trang đã xoá".
  const ws = taoTrangUpdate(null, {
    id: 'dich', title: 'Trang Đích', order: 0, createdAt: '2026-08-23T00:00:00.000Z',
  })
  const noiDung = suaNoiDungUpdate(null, markdownToBlocks('Xem [x](?page=dich) nhé.'), 'replace')

  it('có workspace: tra được tên trang đích', () => {
    expect(docMarkdownTuUpdate(noiDung, ws)).toBe('Xem [Trang Đích](?page=dich) nhé.\n')
  })

  it('không có workspace: rơi về id, KHÔNG BAO GIỜ "Trang đã xoá"', () => {
    const ra = docMarkdownTuUpdate(noiDung)
    expect(ra).toBe('Xem [dich](?page=dich) nhé.\n')
    expect(ra).not.toContain('Trang đã xoá')
  })

  it('workspace không có trang đích (đã xoá hẳn): vẫn giữ link theo id', () => {
    const wsKhac = taoTrangUpdate(null, {
      id: 'khac', title: 'Khác', order: 0, createdAt: '2026-08-23T00:00:00.000Z',
    })
    expect(docMarkdownTuUpdate(noiDung, wsKhac)).toBe('Xem [dich](?page=dich) nhé.\n')
  })

  it('vòng markdown → update → markdown giữ nguyên pageId', () => {
    const ra = docMarkdownTuUpdate(noiDung, ws)
    const lai = docMarkdownTuUpdate(suaNoiDungUpdate(null, markdownToBlocks(ra), 'replace'), ws)
    expect(lai).toBe(ra)
  })

  it('docLoaiMatMat KHÔNG coi @trang là mất mát — nó round-trip được', () => {
    expect(docLoaiMatMat(noiDung)).toEqual([])
  })
})

describe('docLoaiMatMat: cảnh báo thứ không sống sót vòng đọc-ghi', () => {
  it('trang toàn block markdown giữ được → rỗng', () => {
    const u = suaNoiDungUpdate(null, markdownToBlocks('# Tiêu đề\n\n- một\n\n```mermaid\ngraph TD;\n```\n'), 'replace')
    expect(docLoaiMatMat(u)).toEqual([])
  })

  it('trang chưa từng ghi nội dung → rỗng, không ném', () => {
    expect(docLoaiMatMat(Y.encodeStateAsUpdate(new Y.Doc()))).toEqual([])
  })

  it('bảng có công thức bị báo — đây là ca mất dữ liệu im lặng của vòng GET→PUT', () => {
    const md = '| Khoản | Tiền |\n| --- | --- |\n| A | 100 |\n| Tổng | =SUM(B1:B2) |\n'
    expect(docLoaiMatMat(suaNoiDungUpdate(null, markdownToBlocks(md), 'replace')))
      .toEqual([KHOA_BANG_CONG_THUC])
  })

  it('markdown xuất ra của bảng công thức KHÔNG còn dấu = — vì sao gate này cần tồn tại', () => {
    const md = '| Khoản | Tiền |\n| --- | --- |\n| A | 100 |\n| Tổng | =SUM(B1:B2) |\n'
    const u = suaNoiDungUpdate(null, markdownToBlocks(md), 'replace')
    expect(docMarkdownTuUpdate(u)).not.toContain('=SUM')
  })

  it('trang có callout + hai cột qua directive → rỗng (PUT không còn 409 oan)', () => {
    const md = ':::callout{tone=ok}\nx\n:::\n\n::::columns\n:::column\na\n:::\n:::column\nb\n:::\n::::\n'
    expect(docLoaiMatMat(suaNoiDungUpdate(null, markdownToBlocks(md), 'replace'))).toEqual([])
  })
})

describe('workspace: meta trang qua update-bridge', () => {
  const meta = { id: 'a', title: 'Trang A', order: 0, createdAt: '2026-08-23T00:00:00.000Z' }

  it('tạo trang rồi đọc lại danh sách', () => {
    const u = taoTrangUpdate(null, { ...meta, icon: '📄', categoryId: 'nhom1' })
    const ds = docDanhSachTrang(u)
    expect(ds).toHaveLength(1)
    expect(ds[0]).toMatchObject({ id: 'a', title: 'Trang A', icon: '📄', categoryId: 'nhom1' })
  })

  it('suaMetaUpdate đổi title, KHÔNG suy suyển field khác (kể cả cauHinhCot)', () => {
    const u1 = taoTrangUpdate(null, {
      ...meta, icon: '📄', categoryId: 'nhom1',
      // Chuỗi hợp lệ tối thiểu của cauHinhCot — patch title không được đụng nó.
      cauHinhCot: '{"phienBan":1,"luat":[],"luaChon":[]}',
    })
    const u2 = suaMetaUpdate(u1, 'a', { title: 'Đổi tên' })
    const doc = new Y.Doc()
    Y.applyUpdate(doc, u1)
    Y.applyUpdate(doc, u2)
    const ds = docDanhSachTrang(Y.encodeStateAsUpdate(doc))
    expect(ds[0].title).toBe('Đổi tên')
    expect(ds[0].icon).toBe('📄')
    expect(ds[0].categoryId).toBe('nhom1')
    expect(ds[0].createdAt).toBe(meta.createdAt)
    expect(ds[0].cauHinhCot).toBe('{"phienBan":1,"luat":[],"luaChon":[]}')
  })

  it('suaMetaUpdate icon: đặt rồi gỡ bằng null', () => {
    const u1 = taoTrangUpdate(null, meta)
    const u2 = suaMetaUpdate(u1, 'a', { icon: '🔥' })
    const doc = new Y.Doc()
    Y.applyUpdate(doc, u1)
    Y.applyUpdate(doc, u2)
    Y.applyUpdate(doc, suaMetaUpdate(Y.encodeStateAsUpdate(doc), 'a', { icon: null }))
    expect(docDanhSachTrang(Y.encodeStateAsUpdate(doc))[0].icon).toBeUndefined()
  })

  it('createId sinh id khớp quy ước tên doc của server', () => {
    expect(createId()).toMatch(/^[A-Za-z0-9_-]{1,64}$/)
  })

  it('taoTrangUpdate + suaMetaUpdate mang trangThaiBai và seo, gỡ được bằng null', () => {
    const id = createId()
    const ws = taoTrangUpdate(null, {
      id, title: 'Bài blog', order: 0, createdAt: '2026-08-31T00:00:00.000Z',
      trangThaiBai: 'y_tuong', seo: { title: 'SEO đầu', tuKhoa: ['notion'] },
    })
    const truoc = docDanhSachTrang(ws)[0]
    expect(truoc.trangThaiBai).toBe('y_tuong')
    expect(truoc.seo).toEqual({ title: 'SEO đầu', tuKhoa: ['notion'] })

    const doc = new Y.Doc()
    Y.applyUpdate(doc, ws)
    Y.applyUpdate(doc, suaMetaUpdate(ws, id, { trangThaiBai: 'san_sang', seo: null }))
    const sau = docDanhSachTrang(Y.encodeStateAsUpdate(doc))[0]
    expect(sau.trangThaiBai).toBe('san_sang')
    expect(sau.seo).toBeUndefined()
  })

  it('taoTrangUpdate + suaMetaUpdate mang dichPhatHanh và ghiChuPhatHanh; null/[] gỡ; dang_dang hợp lệ', () => {
    const id = createId()
    const ws = taoTrangUpdate(null, {
      id, title: 'Bài blog', order: 0, createdAt: '2026-09-02T00:00:00.000Z',
      trangThaiBai: 'san_sang', dichPhatHanh: ['blog-a'],
    })
    expect(docDanhSachTrang(ws)[0].dichPhatHanh).toEqual(['blog-a'])
    expect(docDanhSachTrang(ws)[0].ghiChuPhatHanh).toBeUndefined()

    const doc = new Y.Doc()
    Y.applyUpdate(doc, ws)
    // Đúng request của dispatcher lúc nhận việc: trạng thái + ghi chú CÙNG lượt.
    Y.applyUpdate(doc, suaMetaUpdate(ws, id, {
      trangThaiBai: 'dang_dang', ghiChuPhatHanh: 'blog-a ⏳ lượt 1/3', dichPhatHanh: ['blog-a', 'blog-b'],
    }))
    const sau = docDanhSachTrang(Y.encodeStateAsUpdate(doc))[0]
    expect(sau.trangThaiBai).toBe('dang_dang')
    expect(sau.ghiChuPhatHanh).toBe('blog-a ⏳ lượt 1/3')
    expect(sau.dichPhatHanh).toEqual(['blog-a', 'blog-b'])

    Y.applyUpdate(doc, suaMetaUpdate(Y.encodeStateAsUpdate(doc), id, { dichPhatHanh: [], ghiChuPhatHanh: null }))
    const go = docDanhSachTrang(Y.encodeStateAsUpdate(doc))[0]
    expect(go.dichPhatHanh).toBeUndefined()
    expect(go.ghiChuPhatHanh).toBeUndefined()
  })

  it('suaMetaUpdate carries henDang and ngonNguGoc; null clears', () => {
    const id = createId()
    const ws = taoTrangUpdate(null, { id, title: 'Post', order: 0, createdAt: '2026-11-11T00:00:00.000Z' })
    const doc = new Y.Doc()
    Y.applyUpdate(doc, ws)
    Y.applyUpdate(doc, suaMetaUpdate(ws, id, { henDang: '2026-11-17T13:00:00Z', ngonNguGoc: 'en' }))
    const sau = docDanhSachTrang(Y.encodeStateAsUpdate(doc))[0]
    expect(sau.henDang).toBe('2026-11-17T13:00:00Z')
    expect(sau.ngonNguGoc).toBe('en')

    Y.applyUpdate(doc, suaMetaUpdate(Y.encodeStateAsUpdate(doc), id, { henDang: null, ngonNguGoc: null }))
    const go = docDanhSachTrang(Y.encodeStateAsUpdate(doc))[0]
    expect(go.henDang).toBeUndefined()
    expect(go.ngonNguGoc).toBeUndefined()
  })

  it('taoTrangUpdate mang tomTat; suaMetaUpdate ghi/gỡ tomTat (null và "" đều gỡ); không đụng field khác', () => {
    const id = createId()
    const ws = taoTrangUpdate(null, {
      id, title: 'Hàng rào sở hữu', order: 0, createdAt: '2026-09-09T00:00:00.000Z',
      nhan: ['wiki'], tomTat: 'Vì sao PUT chỉ được lên trang nhãn wiki.',
    })
    expect(docDanhSachTrang(ws)[0].tomTat).toBe('Vì sao PUT chỉ được lên trang nhãn wiki.')

    const doc = new Y.Doc()
    Y.applyUpdate(doc, ws)
    Y.applyUpdate(doc, suaMetaUpdate(ws, id, { tomTat: 'Câu mới.' }))
    let sau = docDanhSachTrang(Y.encodeStateAsUpdate(doc))[0]
    expect(sau.tomTat).toBe('Câu mới.')
    expect(sau.nhan).toEqual(['wiki'])

    Y.applyUpdate(doc, suaMetaUpdate(Y.encodeStateAsUpdate(doc), id, { tomTat: null }))
    sau = docDanhSachTrang(Y.encodeStateAsUpdate(doc))[0]
    expect(sau.tomTat).toBeUndefined()

    Y.applyUpdate(doc, suaMetaUpdate(Y.encodeStateAsUpdate(doc), id, { tomTat: 'Lại có.' }))
    Y.applyUpdate(doc, suaMetaUpdate(Y.encodeStateAsUpdate(doc), id, { tomTat: '' }))
    expect(docDanhSachTrang(Y.encodeStateAsUpdate(doc))[0].tomTat).toBeUndefined()

    // Thiếu trường = giữ nguyên (chống bài học "rỗng = xoá" nhầm sang "vắng = xoá").
    Y.applyUpdate(doc, suaMetaUpdate(Y.encodeStateAsUpdate(doc), id, { tomTat: 'Giữ.' }))
    Y.applyUpdate(doc, suaMetaUpdate(Y.encodeStateAsUpdate(doc), id, { title: 'Đổi tên' }))
    sau = docDanhSachTrang(Y.encodeStateAsUpdate(doc))[0]
    expect(sau.title).toBe('Đổi tên')
    expect(sau.tomTat).toBe('Giữ.')
  })

  it('suaMetaUpdate ghi lienKet; [] gỡ; docDanhSachTrang đọc lại', () => {
    const u = taoTrangUpdate(null, meta)
    const u2 = suaMetaUpdate(u, 'a', { lienKet: ['x', 'y'] })
    const doc = new Y.Doc(); Y.applyUpdate(doc, u); Y.applyUpdate(doc, u2)
    expect(docDanhSachTrang(Y.encodeStateAsUpdate(doc))[0].lienKet).toEqual(['x', 'y'])
    Y.applyUpdate(doc, suaMetaUpdate(Y.encodeStateAsUpdate(doc), 'a', { lienKet: [] }))
    expect(docDanhSachTrang(Y.encodeStateAsUpdate(doc))[0].lienKet).toBeUndefined()
  })

  it('taoTrangUpdate + suaMetaUpdate mang nhan; suaMetaUpdate chuẩn hoá; null/[] gỡ; vượt trần NÉM', () => {
    const id = createId()
    const ws = taoTrangUpdate(null, {
      id, title: 'Trang', order: 0, createdAt: '2026-09-06T00:00:00.000Z', nhan: ['Kế hoạch'],
    })
    expect(docDanhSachTrang(ws)[0].nhan).toEqual(['Kế hoạch'])

    const doc = new Y.Doc()
    Y.applyUpdate(doc, ws)
    Y.applyUpdate(doc, suaMetaUpdate(ws, id, { nhan: [' blog ', 'Blog', 'Ý tưởng'] }))
    expect(docDanhSachTrang(Y.encodeStateAsUpdate(doc))[0].nhan).toEqual(['blog', 'Ý tưởng'])

    Y.applyUpdate(doc, suaMetaUpdate(Y.encodeStateAsUpdate(doc), id, { nhan: null }))
    expect(docDanhSachTrang(Y.encodeStateAsUpdate(doc))[0].nhan).toBeUndefined()

    expect(() => suaMetaUpdate(Y.encodeStateAsUpdate(doc), id, { nhan: ['x'.repeat(41)] }))
      .toThrow('Each tag can be at most 40 characters.')
  })
})

/** Seed thẳng `Y.Map('categories')` thay vì gọi `createCategory`.
 *
 *  Vì sao cần: `Y.Map.forEach` lặp theo thứ tự CHÈN, còn `createCategory` luôn
 *  gán `order = maxOrder + 1` — nên mọi doc do nó dựng có thứ tự chèn trùng
 *  khít thứ tự `order`, và một ca test dựng bằng nó KHÔNG phân biệt được
 *  `listCategories` có sort thật hay chỉ trả nguyên thứ tự chèn. Muốn ca sort
 *  có răng thì phải tự dựng doc mà hai thứ tự đó lệch nhau. */
function seedNhomTho(doc: Y.Doc, ds: { id: string; name: string; order: number }[]): void {
  doc.transact(() => {
    for (const nhom of ds) {
      const entry = new Y.Map<unknown>()
      entry.set('name', nhom.name)
      entry.set('order', nhom.order)
      doc.getMap<Y.Map<unknown>>('categories').set(nhom.id, entry)
    }
  })
}

describe('docDanhSachNhom', () => {
  it('trả nhóm kèm tên, sort theo order', () => {
    const doc = new Y.Doc()
    const idB = createCategory(doc, 'Blog')
    const idG = createCategory(doc, 'Ghi chú')
    const nhom = docDanhSachNhom(Y.encodeStateAsUpdate(doc))
    expect(nhom.map((n) => n.name)).toEqual(['Blog', 'Ghi chú'])
    expect(nhom.map((n) => n.id)).toEqual([idB, idG])
    expect(nhom.map((n) => n.order)).toEqual([0, 1])
  })

  it('sort theo order kể cả khi thứ tự chèn ngược hẳn lại', () => {
    const doc = new Y.Doc()
    seedNhomTho(doc, [
      { id: 'c-cuoi', name: 'Cuối', order: 5 },
      { id: 'c-dau', name: 'Đầu', order: 1 },
      { id: 'c-giua', name: 'Giữa', order: 3 },
    ])
    const nhom = docDanhSachNhom(Y.encodeStateAsUpdate(doc))
    expect(nhom.map((n) => n.name)).toEqual(['Đầu', 'Giữa', 'Cuối'])
    expect(nhom.map((n) => n.order)).toEqual([1, 3, 5])
  })

  // Hợp đồng đã công bố ra ngoài trong tài liệu API agent — hai máy tạo
  // nhóm đồng thời trước khi merge sẽ có `order` trùng, và agent gọi API phải
  // thấy CÙNG một thứ tự ở mọi lượt gọi, mọi máy.
  it('order trùng nhau → tie-break theo id, không theo thứ tự chèn', () => {
    const doc = new Y.Doc()
    seedNhomTho(doc, [
      { id: 'zz-ghi-truoc', name: 'Ghi trước', order: 2 },
      { id: 'aa-ghi-sau', name: 'Ghi sau', order: 2 },
    ])
    expect(docDanhSachNhom(Y.encodeStateAsUpdate(doc)).map((n) => n.id))
      .toEqual(['aa-ghi-sau', 'zz-ghi-truoc'])
  })

  it('workspace chưa có nhóm nào → mảng rỗng, không ném', () => {
    expect(docDanhSachNhom(Y.encodeStateAsUpdate(new Y.Doc()))).toEqual([])
  })
})

describe('docTextTuUpdate — text thuần theo block cho tìm toàn văn', () => {
  it('mỗi block một phần tử; inline đậm/link nối liền; children được duyệt', () => {
    const md = '# Tiêu đề\n\nChữ **đậm** và [liên kết](https://x.vn).\n\n- một\n  - một-a\n- hai\n'
    const update = suaNoiDungUpdate(null, markdownToBlocks(md), 'replace')
    expect(docTextTuUpdate(update)).toEqual(['Tiêu đề', 'Chữ đậm và liên kết.', 'một', 'một-a', 'hai'])
  })

  it('ô bảng là block riêng; ô công thức (bắt đầu bằng =) bị bỏ', () => {
    const md = '| Tên | Giá |\n| --- | --- |\n| Bún bò | 45000 |\n| Tổng | =SUM(B2:B2) |\n'
    const update = suaNoiDungUpdate(null, markdownToBlocks(md), 'replace')
    const ra = docTextTuUpdate(update)
    expect(ra).toContain('Bún bò')
    expect(ra).toContain('45000')
    expect(ra).toContain('Tổng')
    expect(ra.some((t) => t.startsWith('='))).toBe(false)
    // Ô riêng, KHÔNG gộp cả hàng thành một chuỗi.
    expect(ra.some((t) => t.includes('Bún bò') && t.includes('45000'))).toBe(false)
  })

  it('callout qua directive vẫn ra chữ; mermaid (props.source) không ra chữ; trang rỗng → []', () => {
    const md = ':::callout{tone=warn}\nCẩn thận\n:::\n\n```mermaid\ngraph TD;\nA-->B;\n```\n'
    const update = suaNoiDungUpdate(null, markdownToBlocks(md), 'replace')
    const ra = docTextTuUpdate(update)
    expect(ra).toContain('Cẩn thận')
    expect(ra.some((t) => t.includes('graph TD'))).toBe(false)
    expect(docTextTuUpdate(suaNoiDungUpdate(null, [], 'replace'))).toEqual([])
  })

  it('bỏ block rỗng (đoạn trống không thành phần tử)', () => {
    const update = suaNoiDungUpdate(null, markdownToBlocks('a\n\n\n\nb\n'), 'replace')
    expect(docTextTuUpdate(update)).toEqual(['a', 'b'])
  })

  // `formQuestion` không có inline content: câu hỏi và đáp án nằm trong
  // `props.data` (JSON). Mirror `blocksPlainText` (exportImport.ts): prompt +
  // đáp án hiển thị qua `answerText`, mỗi thứ một phần tử.
  it('formQuestion: prompt và đáp án trong props.data được tìm; data hỏng → bỏ qua', () => {
    const cauHoi = serializeQuestion({
      ...EMPTY_QUESTION, prompt: 'Ngân sách dự kiến?', kind: 'single',
      options: [{ id: 'o1', label: 'Dưới 50 triệu' }, { id: 'o2', label: 'Trên 50 triệu' }], answer: ['o2'],
    })
    const blocks = [
      { type: 'paragraph', content: 'Mở đầu' },
      { type: 'formQuestion', props: { data: cauHoi } },
      { type: 'formQuestion', props: { data: '{không phải json' } },
      { type: 'formQuestion', props: { data: '' } },
    ]
    const update = suaNoiDungUpdate(null, blocks, 'replace')
    expect(docTextTuUpdate(update)).toEqual(['Mở đầu', 'Ngân sách dự kiến?', 'Trên 50 triệu'])
  })
})

describe('normalizeForSearch — bundle re-export, KHÔNG chép tay', () => {
  it('là CÙNG MỘT đối tượng hàm với src/utils/searchPages.ts', () => {
    expect(normalizeForSearch).toBe(normalizeApp)
    expect(normalizeForSearch('Kế Hoạch Đầu Tư')).toBe('ke hoach dau tu')
  })
})

const manifest = (giong: string, id: string) => JSON.stringify({
  videoId: 'dQw4w9WgXcQ', giong, taoLuc: '2026-09-21T00:00:00.000Z',
  files: [{ id, url: `/api/files/${id}`, ms: 1000 }],
  segments: [{ i: 0, file: 0, offset: 0, dur: 1000, playStart: 0, playDur: 1000 }],
})
const fence = (giong: string, id: string) => '## Lồng tiếng\n\n```dubtrack\n' + manifest(giong, id) + '\n```\n'
const KHOA = { videoId: 'dQw4w9WgXcQ', giong: 'alloy' }
function apDung(goc: Uint8Array, delta: Uint8Array): Uint8Array {
  const d = new Y.Doc()
  Y.applyUpdate(d, goc)
  Y.applyUpdate(d, delta)
  return Y.encodeStateAsUpdate(d)
}

describe('thayDubtrackUpdate', () => {
  it('không có khối trùng → append như cũ', () => {
    const goc = suaNoiDungUpdate(null, markdownToBlocks('# T\n\nmở đầu\n'), 'replace')
    const md = docMarkdownTuUpdate(apDung(goc, thayDubtrackUpdate(goc, markdownToBlocks(fence('alloy', 'f1')), KHOA)))
    expect(md.indexOf('mở đầu')).toBeLessThan(md.indexOf('dubtrack'))
    expect(md.match(/```dubtrack/g)).toHaveLength(1)
  })

  it('có khối cùng giọng → thay tại chỗ (giữ nội dung sau nó), giọng khác giữ nguyên', () => {
    const goc = suaNoiDungUpdate(null, markdownToBlocks('# T\n\n' + fence('alloy', 'cu') + '\nkết\n\n' + fence('nova', 'khac')), 'replace')
    const md = docMarkdownTuUpdate(apDung(goc, thayDubtrackUpdate(goc, markdownToBlocks(fence('alloy', 'moi')), KHOA)))
    expect(md).not.toContain('/api/files/cu')
    expect(md).toContain('/api/files/moi')
    expect(md).toContain('/api/files/khac')
    expect(md.indexOf('/api/files/moi')).toBeLessThan(md.indexOf('kết'))
    expect(md.match(/## Lồng tiếng/g)).toHaveLength(2)
  })

  it('hai khối trùng có sẵn → xoá cả hai, chèn MỘT tại vị trí khối cuối', () => {
    const goc = suaNoiDungUpdate(null, markdownToBlocks(fence('alloy', 'a') + '\ngiữa\n\n' + fence('alloy', 'b') + '\ncuối\n'), 'replace')
    const md = docMarkdownTuUpdate(apDung(goc, thayDubtrackUpdate(goc, markdownToBlocks(fence('alloy', 'c')), KHOA)))
    expect(md.match(/```dubtrack/g)).toHaveLength(1)
    expect(md.match(/## Lồng tiếng/g)).toHaveLength(1)
    expect(md.indexOf('giữa')).toBeLessThan(md.indexOf('/api/files/c'))
    expect(md.indexOf('/api/files/c')).toBeLessThan(md.indexOf('cuối'))
  })

  it('manifest hỏng không bị coi là khối trùng', () => {
    const goc = suaNoiDungUpdate(null, markdownToBlocks('```dubtrack\n{\n```\n'), 'replace')
    const md = docMarkdownTuUpdate(apDung(goc, thayDubtrackUpdate(goc, markdownToBlocks(fence('alloy', 'x')), KHOA)))
    expect(md.match(/```dubtrack/g)).toHaveLength(2)
  })

  // Chống tái phát BUG NGHIÊM TRỌNG: `fragmentToBlocks` chạy trực tiếp trên
  // fragment của doc THẬT — y-prosemirror xoá NGAY TRÊN fragment đó mọi item
  // nó không dựng được thành node ProseMirror (khối lạ/hỏng), và
  // `Y.encodeStateAsUpdate` LUÔN mang theo TOÀN BỘ delete set của doc bất kể
  // state vector nền truyền vào — nên việc xoá đó rò vào delta trả về và xoá
  // luôn nội dung thật của người dùng khi `/xong` áp delta. Trang có MỘT khối
  // với nodeName KHÔNG có trong schema hiện tại (mô phỏng một loại khối cũ đã
  // gỡ, hoặc doc hỏng) chèn ở đầu blockGroup gốc: sau `thayDubtrackUpdate`,
  // khối lạ đó phải còn NGUYÊN.
  it('khối không dựng được trong trang KHÔNG bị conversion xoá khỏi doc thật', () => {
    const goc = suaNoiDungUpdate(null, markdownToBlocks(fence('alloy', 'cu') + '\nsau\n'), 'replace')
    const doc = new Y.Doc()
    Y.applyUpdate(doc, goc)
    const nhomGoc = doc.getXmlFragment('document-store').get(0) as Y.XmlElement
    doc.transact(() => {
      // Hình dạng cây khớp `blocksIntoFragment`: blockGroup > blockContainer >
      // <blockType>. `khoiLaKhongTonTai` không nằm trong schema nào cả (không
      // giống `quoteTable`/`progressTable` — hai loại đó vẫn còn ĐĂNG KÝ trong
      // schema, chỉ không còn được template sinh ra) nên `schema.node()` ném
      // lỗi khi y-prosemirror dựng nó → xoá item ngay trên doc nếu conversion
      // chạy trên chính doc thay vì trên bản clone.
      const conLa = new Y.XmlElement('khoiLaKhongTonTai')
      const container = new Y.XmlElement('blockContainer')
      container.insert(0, [conLa])
      nhomGoc.insert(0, [container])
    })
    const hienTai = Y.encodeStateAsUpdate(doc)

    const delta = thayDubtrackUpdate(hienTai, markdownToBlocks(fence('alloy', 'moi')), KHOA)
    const sau = new Y.Doc()
    Y.applyUpdate(sau, hienTai)
    Y.applyUpdate(sau, delta)

    const gocSau = sau.getXmlFragment('document-store').get(0) as Y.XmlElement
    const dauSau = gocSau.get(0) as Y.XmlElement
    expect(dauSau).toBeInstanceOf(Y.XmlElement)
    expect(dauSau.nodeName).toBe('blockContainer')
    expect((dauSau.get(0) as Y.XmlElement).nodeName).toBe('khoiLaKhongTonTai')

    // Dubtrack mới vẫn phải có mặt — fallback về append khi không tin được chỉ số.
    const md = docMarkdownTuUpdate(Y.encodeStateAsUpdate(sau))
    expect(md).toContain('/api/files/moi')
  })

  // Chỉ số của `blocks` chỉ dùng được khi nó ăn khớp 1-1 với
  // con của blockGroup gốc SỐNG. Một `Y.XmlText` lạc vào giữa các
  // `blockContainer` (merge CRDT hỏng) phá bất biến đó — phải rơi về append
  // chứ không được xoá theo chỉ số lệch, nếu không `goc.delete(i, 1)` cắt
  // nhầm khối của người dùng.
  it('gốc sống có con Y.XmlText lạc → rơi về append, dubtrack cũ còn nguyên', () => {
    const goc = suaNoiDungUpdate(null, markdownToBlocks(fence('alloy', 'cu') + '\nsau\n'), 'replace')
    const doc = new Y.Doc()
    Y.applyUpdate(doc, goc)
    const nhomGoc = doc.getXmlFragment('document-store').get(0) as Y.XmlElement
    doc.transact(() => { nhomGoc.insert(0, [new Y.XmlText('lạc')]) })
    const hienTai = Y.encodeStateAsUpdate(doc)

    const sau = new Y.Doc()
    Y.applyUpdate(sau, hienTai)
    Y.applyUpdate(sau, thayDubtrackUpdate(hienTai, markdownToBlocks(fence('alloy', 'moi')), KHOA))
    const gocSau = sau.getXmlFragment('document-store').get(0) as Y.XmlElement
    // Khối cũ không bị xoá theo chỉ số lệch, khối mới được nối vào cuối.
    expect(gocSau.length).toBe(nhomGoc.length + 2)
  })

  // Đường không có khối lạ vẫn phải thay TẠI CHỖ như trước — chỉ đảm bảo
  // nhánh dùng bản clone không đổi hành vi khi không có gì bị rớt.
  it('trang KHÔNG có khối lạ → vẫn thay tại chỗ (nhánh clone không đổi hành vi)', () => {
    const goc = suaNoiDungUpdate(null, markdownToBlocks('# T\n\n' + fence('alloy', 'cu') + '\nkết\n'), 'replace')
    const md = docMarkdownTuUpdate(apDung(goc, thayDubtrackUpdate(goc, markdownToBlocks(fence('alloy', 'moi')), KHOA)))
    expect(md).not.toContain('/api/files/cu')
    expect(md).toContain('/api/files/moi')
    expect(md.indexOf('/api/files/moi')).toBeLessThan(md.indexOf('kết'))
  })
})

describe('docThamChieuFile', () => {
  it('lấy url của image/audio/video/file ở mọi độ sâu và files[].url của dubtrack kèm videoId/giong', () => {
    const blocks = [
      { type: 'image', props: { url: '/api/files/anh' } },
      { type: 'toggleListItem', content: [{ type: 'text', text: 'x', styles: {} }], children: [{ type: 'audio', props: { url: '/api/files/am' } }] },
      { type: 'dubtrack', props: { source: manifest('alloy', 'sprite') } },
      { type: 'file', props: { url: 'https://ngoai/x.pdf' } },
    ]
    const update = suaNoiDungUpdate(null, blocks, 'replace')
    expect(docThamChieuFile(update)).toEqual([
      { url: '/api/files/anh', videoId: null, giong: null },
      { url: '/api/files/am', videoId: null, giong: null },
      { url: '/api/files/sprite', videoId: 'dQw4w9WgXcQ', giong: 'alloy' },
      { url: 'https://ngoai/x.pdf', videoId: null, giong: null },
    ])
  })
  it('cùng url ở block thường và dubtrack → một mục, dubtrack thắng; url rỗng bỏ qua', () => {
    const blocks = [
      { type: 'audio', props: { url: '/api/files/sprite' } },
      { type: 'image', props: { url: '' } },
      { type: 'dubtrack', props: { source: manifest('alloy', 'sprite') } },
    ]
    expect(docThamChieuFile(suaNoiDungUpdate(null, blocks, 'replace'))).toEqual([{ url: '/api/files/sprite', videoId: 'dQw4w9WgXcQ', giong: 'alloy' }])
  })
  it('trang rỗng → []', () => {
    expect(docThamChieuFile(suaNoiDungUpdate(null, [], 'replace'))).toEqual([])
  })

  // `[]` và "không đọc được" phải là HAI kết quả
  // khác nhau. Người gọi (`fileGc`, backfill, `/xong`) đưa thẳng danh sách này
  // vào `dongBoFileRefsCuaTrang`, và một danh sách RỖNG ở đó nghĩa là "xoá mọi
  // ref của trang" — nên một trang không đọc được mà trả `[]` sẽ cắt sạch ref
  // của audio đang sống. Bundle server có thể cũ hơn client (deploy-main không
  // đẩy agent-bundle), nên "khối lạ bị conversion loại" là ca THẬT.
  it('gốc fragment không phải blockGroup → null (không phải [])', () => {
    const doc = new Y.Doc()
    doc.getXmlFragment('document-store').insert(0, [new Y.XmlText('hỏng')])
    expect(docThamChieuFile(Y.encodeStateAsUpdate(doc))).toBeNull()
  })

  // `duyet` đi đệ quy vào `children`, nên phép đếm cũng phải
  // đệ quy. Một khối LỒNG không dựng được bị y-prosemirror xoá ở đúng tầng của
  // nó, số con của GỐC không đổi — chỉ so ở gốc thì hàm trả về một danh sách
  // THIẾU, và `dongBoFileRefsCuaTrang` xoá ref của audio nằm trong cột/danh
  // sách. Đây là hình dạng thật: audio trong layout cột.
  it('khối LỒNG bị conversion loại (gốc vẫn đủ con) → null, không phải danh sách thiếu', () => {
    const goc = suaNoiDungUpdate(null, [
      { type: 'audio', props: { url: '/api/files/am' } },
      { type: 'paragraph', content: [{ type: 'text', text: 'cha', styles: {} }] },
    ], 'replace')
    const doc = new Y.Doc()
    Y.applyUpdate(doc, goc)
    const nhomGoc = doc.getXmlFragment('document-store').get(0) as Y.XmlElement
    const chaCon = nhomGoc.get(1) as Y.XmlElement
    doc.transact(() => {
      const nhomCon = new Y.XmlElement('blockGroup')
      const conLa = new Y.XmlElement('blockContainer')
      conLa.insert(0, [new Y.XmlElement('khoiLaKhongTonTai')])
      nhomCon.insert(0, [conLa])
      chaCon.insert(chaCon.length, [nhomCon])
    })
    const truocGoc = nhomGoc.length
    expect(docThamChieuFile(Y.encodeStateAsUpdate(doc))).toBeNull()
    // Bẫy chính xác là ở đây: số con của GỐC không hề đổi.
    expect(nhomGoc.length).toBe(truocGoc)
  })

  it('khối con của gốc bị conversion loại (nodeName ngoài schema) → null, KHÔNG phải danh sách thiếu', () => {
    const goc = suaNoiDungUpdate(null, [
      { type: 'audio', props: { url: '/api/files/am' } },
    ], 'replace')
    const doc = new Y.Doc()
    Y.applyUpdate(doc, goc)
    const nhomGoc = doc.getXmlFragment('document-store').get(0) as Y.XmlElement
    doc.transact(() => {
      // Cùng khuôn `khoiLaKhongTonTai` của test thayDubtrackUpdate ở trên:
      // y-prosemirror xoá item nó không dựng được, ngay trên fragment đang
      // chuyển đổi — số con của gốc giảm đi.
      const conLa = new Y.XmlElement('khoiLaKhongTonTai')
      const container = new Y.XmlElement('blockContainer')
      container.insert(0, [conLa])
      nhomGoc.insert(0, [container])
    })
    expect(docThamChieuFile(Y.encodeStateAsUpdate(doc))).toBeNull()
  })
})

describe('docDuLieuLongTieng', () => {
  const VID = 'dQw4w9WgXcQ'
  const trang = (viet: string) => [
    '```youtube', JSON.stringify({ url: `https://youtu.be/${VID}`, videoId: VID }), '```', '',
    '| Thời gian | Gốc | Tiếng Việt |', '| --- | --- | --- |',
    `| 00:00.0–00:04.2 | Hello | ${viet} |`, '| 00:04.2–00:06.0 | Bye | Tạm biệt |', '',
    fence('alloy', 'sprite'),
  ].join('\n')

  it('reads the subtitle rows and the dubtracks of the video from a page update', () => {
    const update = suaNoiDungUpdate(null, markdownToBlocks(trang('Xin chào')), 'replace')
    const kq = docDuLieuLongTieng(update, VID)
    expect(kq?.bang).toEqual([
      { batDauMs: 0, ketThucMs: 4200, goc: 'Hello', viet: 'Xin chào' },
      { batDauMs: 4200, ketThucMs: 6000, goc: 'Bye', viet: 'Tạm biệt' },
    ])
    expect(kq?.dubtracks.map((d) => [d.giong, d.source])).toEqual([['alloy', manifest('alloy', 'sprite')]])
  })

  it('other video → bang null, no dubtracks', () => {
    const update = suaNoiDungUpdate(null, markdownToBlocks(trang('Xin chào')), 'replace')
    expect(docDuLieuLongTieng(update, 'AAAAAAAAAAA')).toEqual({ bang: null, dubtracks: [] })
  })

  it('root is not a blockGroup → null (unreadable, not "no table")', () => {
    const doc = new Y.Doc()
    doc.getXmlFragment('document-store').insert(0, [new Y.XmlText('hỏng')])
    expect(docDuLieuLongTieng(Y.encodeStateAsUpdate(doc), VID)).toBeNull()
  })

  it('a block dropped by conversion → null', () => {
    const doc = new Y.Doc()
    Y.applyUpdate(doc, suaNoiDungUpdate(null, markdownToBlocks(trang('Xin chào')), 'replace'))
    const nhomGoc = doc.getXmlFragment('document-store').get(0) as Y.XmlElement
    doc.transact(() => {
      const container = new Y.XmlElement('blockContainer')
      container.insert(0, [new Y.XmlElement('khoiLaKhongTonTai')])
      nhomGoc.insert(0, [container])
    })
    expect(docDuLieuLongTieng(Y.encodeStateAsUpdate(doc), VID)).toBeNull()
  })
})

describe('bảng theo hàng: docBangUpdate / suaHangBangUpdate', () => {
  const md = '## Mẫu\n\n| Mã | Tên |\n| --- | --- |\n| a | Một |\n| b | Hai |\n'
  const trang = () => suaNoiDungUpdate(null, markdownToBlocks(md), 'replace')

  it('docBangUpdate returns the rows', () => {
    const kq = docBangUpdate(trang(), 'Mẫu')
    if ('loi' in kq) throw new Error('expected rows')
    expect(kq.cot).toEqual(['Mã', 'Tên'])
    expect(kq.hang.map((h) => [h.khoa, h.o['Tên']])).toEqual([['a', 'Một'], ['b', 'Hai']])
  })

  it('suaHangBangUpdate round-trips one upsert', () => {
    const goc = trang()
    const kq = suaHangBangUpdate(goc, { tieuDe: 'Mẫu', khoa: 'c', o: { Tên: 'Ba' } })
    if (!('ketQua' in kq) || kq.update === null) throw new Error('expected a write')
    expect(kq.ketQua).toMatchObject({ khoa: 'c', taoMoi: true })
    const doc = new Y.Doc()
    Y.applyUpdate(doc, goc)
    Y.applyUpdate(doc, kq.update)
    const sau = docBangUpdate(Y.encodeStateAsUpdate(doc), 'Mẫu')
    if ('loi' in sau) throw new Error('expected rows')
    expect(sau.hang.map((h) => h.khoa)).toEqual(['a', 'b', 'c'])
  })

  it('an unreadable page → bang_khong_chuan', () => {
    const doc = new Y.Doc()
    doc.getXmlFragment('document-store').insert(0, [new Y.XmlText('hỏng')])
    const update = Y.encodeStateAsUpdate(doc)
    expect(docBangUpdate(update, 'Mẫu')).toEqual({ loi: 'bang_khong_chuan' })
    expect(suaHangBangUpdate(update, { tieuDe: 'Mẫu', khoa: 'a', o: {} })).toEqual({ loi: 'bang_khong_chuan' })
  })
})
