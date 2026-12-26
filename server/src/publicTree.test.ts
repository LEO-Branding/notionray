import { describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import {
  conTrucTiep,
  docCayTrang,
  pageIdDuocMention,
  quyetDinhDocTrang,
  coToTienDaXoa,
  trongCayCongKhai,
  type PageNode,
} from './publicTree.js'

/** Dựng workspace doc đúng hình dạng app ghi: map 'pages', mỗi trang một Y.Map. */
function workspace(
  pages: { id: string; title?: string; icon?: string; parentId?: string; order?: number; deletedAt?: string }[],
): Uint8Array {
  const doc = new Y.Doc()
  const map = doc.getMap('pages')
  for (const p of pages) {
    const entry = new Y.Map<unknown>()
    entry.set('title', p.title ?? `Trang ${p.id}`)
    entry.set('order', p.order ?? 0)
    entry.set('createdAt', '2026-08-08T00:00:00.000Z')
    if (p.icon !== undefined) entry.set('icon', p.icon)
    if (p.parentId !== undefined) entry.set('parentId', p.parentId)
    if (p.deletedAt !== undefined) entry.set('deletedAt', p.deletedAt)
    map.set(p.id, entry)
  }
  return Y.encodeStateAsUpdate(doc)
}

const cayTu = (pages: Parameters<typeof workspace>[0]): ReadonlyMap<string, PageNode> =>
  docCayTrang(workspace(pages))

describe('docCayTrang', () => {
  it('đọc đủ field, parentId vắng mặt thành null, deletedAt thành cờ deleted', () => {
    const cay = cayTu([
      { id: 'goc', title: 'Gốc', icon: '📗' },
      { id: 'con', parentId: 'goc' },
      { id: 'rac', parentId: 'goc', deletedAt: '2026-08-08T00:00:00.000Z' },
    ])
    expect(cay.get('goc')).toMatchObject({ title: 'Gốc', icon: '📗', parentId: null, deleted: false })
    expect(cay.get('con')).toMatchObject({ parentId: 'goc', icon: null, deleted: false })
    expect(cay.get('rac')?.deleted).toBe(true)
  })

  it('workspace rỗng → map rỗng, không ném', () => {
    expect(docCayTrang(Y.encodeStateAsUpdate(new Y.Doc())).size).toBe(0)
  })
})

describe('trongCayCongKhai', () => {
  const cay = cayTu([
    { id: 'goc' },
    { id: 'con', parentId: 'goc' },
    { id: 'chau', parentId: 'con' },
    { id: 'chat', parentId: 'chau' },
    { id: 'ngoai' },
    { id: 'conNgoai', parentId: 'ngoai' },
  ])

  it('chính trang gốc → true', () => {
    expect(trongCayCongKhai(cay, 'goc', 'goc')).toBe(true)
  })
  it('cháu 3 đời → true', () => {
    expect(trongCayCongKhai(cay, 'goc', 'chat')).toBe(true)
  })
  it('nhánh khác → false', () => {
    expect(trongCayCongKhai(cay, 'goc', 'conNgoai')).toBe(false)
  })
  it('pageId không tồn tại → false', () => {
    expect(trongCayCongKhai(cay, 'goc', 'khong-co')).toBe(false)
  })
  it('rootId không tồn tại → false', () => {
    expect(trongCayCongKhai(cay, 'khong-co', 'con')).toBe(false)
  })

  it('trang nào trên đường đi bị xoá mềm → false (thùng rác chặn giữa chuỗi)', () => {
    const c = cayTu([
      { id: 'goc' },
      { id: 'con', parentId: 'goc', deletedAt: '2026-08-08T00:00:00.000Z' },
      { id: 'chau', parentId: 'con' },
    ])
    expect(trongCayCongKhai(c, 'goc', 'chau')).toBe(false)
    expect(trongCayCongKhai(c, 'goc', 'con')).toBe(false)
    expect(trongCayCongKhai(c, 'goc', 'goc')).toBe(true)
  })

  it('trang gốc bị xoá mềm → cả cây đóng lại', () => {
    const c = cayTu([
      { id: 'goc', deletedAt: '2026-08-08T00:00:00.000Z' },
      { id: 'con', parentId: 'goc' },
    ])
    expect(trongCayCongKhai(c, 'goc', 'con')).toBe(false)
  })

  // WHY: movePageMeta chặn chu trình ở CLIENT; hai thiết bị kéo đồng thời rồi
  // CRDT merge vẫn sinh được A→B→A. Route công khai KHÔNG auth, nên vòng lặp
  // treo request là DoS bấm được từ internet bằng một URL.
  it('chu trình A→B→A không treo, trả false', () => {
    const c = cayTu([
      { id: 'goc' },
      { id: 'a', parentId: 'b' },
      { id: 'b', parentId: 'a' },
    ])
    expect(trongCayCongKhai(c, 'goc', 'a')).toBe(false)
  })

  it('trang tự làm cha của chính nó không treo', () => {
    const c = cayTu([{ id: 'goc' }, { id: 'x', parentId: 'x' }])
    expect(trongCayCongKhai(c, 'goc', 'x')).toBe(false)
  })

  it('parentId mồ côi (trỏ trang không có mặt) → false, không treo', () => {
    const c = cayTu([{ id: 'goc' }, { id: 'x', parentId: 'bay-hoi' }])
    expect(trongCayCongKhai(c, 'goc', 'x')).toBe(false)
  })
})

describe('coToTienDaXoa', () => {
  it('một tổ tiên đã xoá là đủ, kể cả khi chính trang còn sống', () => {
    const cay = cayTu([{ id: 'ong', deletedAt: '2026-01-01' }, { id: 'cha', parentId: 'ong' }, { id: 'con', parentId: 'cha' }])
    expect(coToTienDaXoa(cay, 'con')).toBe(true)
  })

  it('chính trang đã xoá cũng tính', () => {
    expect(coToTienDaXoa(cayTu([{ id: 'a', deletedAt: '2026-01-01' }]), 'a')).toBe(true)
  })

  it('cả chuỗi còn sống, cha mồ côi hay chu trình → false, không treo', () => {
    expect(coToTienDaXoa(cayTu([{ id: 'cha' }, { id: 'con', parentId: 'cha' }]), 'con')).toBe(false)
    expect(coToTienDaXoa(cayTu([{ id: 'con', parentId: 'khong-co' }]), 'con')).toBe(false)
    expect(coToTienDaXoa(cayTu([{ id: 'a', parentId: 'b' }, { id: 'b', parentId: 'a' }]), 'a')).toBe(false)
  })
})

describe('conTrucTiep', () => {
  it('chỉ con trực tiếp còn sống, sắp theo order rồi createdAt', () => {
    const cay = cayTu([
      { id: 'goc' },
      { id: 'b', parentId: 'goc', order: 2 },
      { id: 'a', parentId: 'goc', order: 1 },
      { id: 'xoa', parentId: 'goc', order: 0, deletedAt: '2026-08-08T00:00:00.000Z' },
      { id: 'chau', parentId: 'a' },
    ])
    expect(conTrucTiep(cay, 'goc').map((n) => n.id)).toEqual(['a', 'b'])
  })
  it('không con → mảng rỗng', () => {
    expect(conTrucTiep(cayTu([{ id: 'goc' }]), 'goc')).toEqual([])
  })
})

/** Dựng doc nội dung: fragment 'document-store' với các đoạn văn cho trước. */
function noiDung(doan: { text: string; mention?: string[] }[]): Uint8Array {
  const doc = new Y.Doc()
  const fragment = doc.getXmlFragment('document-store')
  for (const d of doan) {
    const p = new Y.XmlElement('paragraph')
    p.insert(0, [new Y.XmlText(d.text)])
    for (const id of d.mention ?? []) {
      // Hình dạng ĐÃ ĐO của BlockNote: element nodeName 'pageLink', attribute
      // 'pageId'. Khoá lại bằng src/pageLinkWireFormat.test.ts.
      const link = new Y.XmlElement('pageLink')
      link.setAttribute('pageId', id)
      p.insert(p.length, [link])
    }
    fragment.insert(fragment.length, [p])
  }
  return Y.encodeStateAsUpdate(doc)
}

describe('pageIdDuocMention', () => {
  it('gom pageId của mọi @trang, khử trùng lặp', () => {
    const ids = pageIdDuocMention(noiDung([
      { text: 'Xem thêm ', mention: ['p1', 'p2'] },
      { text: 'Nhắc lại ', mention: ['p1'] },
    ]))
    expect(ids.sort()).toEqual(['p1', 'p2'])
  })

  it('không có mention → mảng rỗng', () => {
    expect(pageIdDuocMention(noiDung([{ text: 'chỉ chữ' }]))).toEqual([])
  })

  it('doc rỗng → mảng rỗng, không ném', () => {
    expect(pageIdDuocMention(Y.encodeStateAsUpdate(new Y.Doc()))).toEqual([])
  })

  it('duyệt vào cả node lồng nhau (mention trong block con)', () => {
    const doc = new Y.Doc()
    const fragment = doc.getXmlFragment('document-store')
    const ngoai = new Y.XmlElement('blockContainer')
    const trong = new Y.XmlElement('paragraph')
    const link = new Y.XmlElement('pageLink')
    link.setAttribute('pageId', 'sau-trong-cay')
    trong.insert(0, [link])
    ngoai.insert(0, [trong])
    fragment.insert(0, [ngoai])
    expect(pageIdDuocMention(Y.encodeStateAsUpdate(doc))).toEqual(['sau-trong-cay'])
  })

  it('pageId rỗng bị bỏ qua (default của propSchema)', () => {
    const doc = new Y.Doc()
    const link = new Y.XmlElement('pageLink')
    link.setAttribute('pageId', '')
    doc.getXmlFragment('document-store').insert(0, [link])
    expect(pageIdDuocMention(Y.encodeStateAsUpdate(doc))).toEqual([])
  })
})

describe('quyetDinhDocTrang — quyết định dùng chung của hai route công khai', () => {
  it('chính trang gốc → goc', () => {
    const cay = docCayTrang(workspace([{ id: 'goc' }]))
    expect(quyetDinhDocTrang(cay, 'goc', 'goc')).toBe('goc')
  })

  it('hậu duệ còn sống → trong-cay', () => {
    const cay = docCayTrang(
      workspace([{ id: 'goc' }, { id: 'con', parentId: 'goc' }, { id: 'chau', parentId: 'con' }]),
    )
    expect(quyetDinhDocTrang(cay, 'goc', 'chau')).toBe('trong-cay')
  })

  it('trang ngoài cây → tu-choi', () => {
    const cay = docCayTrang(workspace([{ id: 'goc' }, { id: 'ngoai' }]))
    expect(quyetDinhDocTrang(cay, 'goc', 'ngoai')).toBe('tu-choi')
  })

  it('gốc đã xoá mềm → tu-choi cho CẢ chính gốc lẫn con của nó', () => {
    const cay = docCayTrang(
      workspace([
        { id: 'goc', deletedAt: '2026-08-08T00:00:00.000Z' },
        { id: 'con', parentId: 'goc' },
      ]),
    )
    expect(quyetDinhDocTrang(cay, 'goc', 'goc')).toBe('tu-choi')
    expect(quyetDinhDocTrang(cay, 'goc', 'con')).toBe('tu-choi')
  })

  // Cạnh đối: "không tra được" KHÁC "đã xoá". Workspace doc chưa đồng bộ lên
  // server ⇒ cây rỗng ⇒ gốc phải VẪN đọc được, nếu không thì chủ trang vừa bấm
  // chia sẻ đã thấy link của mình 404.
  it('cây rỗng (chưa đồng bộ) → gốc vẫn goc, trang khác vẫn tu-choi', () => {
    const cay = new Map<string, PageNode>()
    expect(quyetDinhDocTrang(cay, 'goc', 'goc')).toBe('goc')
    expect(quyetDinhDocTrang(cay, 'goc', 'con')).toBe('tu-choi')
  })

  it('mắt xích GIỮA bị xoá mềm → cháu tu-choi dù cả gốc lẫn cháu còn sống', () => {
    const cay = docCayTrang(
      workspace([
        { id: 'goc' },
        { id: 'con', parentId: 'goc', deletedAt: '2026-08-08T00:00:00.000Z' },
        { id: 'chau', parentId: 'con' },
      ]),
    )
    expect(quyetDinhDocTrang(cay, 'goc', 'chau')).toBe('tu-choi')
  })
})

describe('docCayTrang đọc kiểu trình bày', () => {
  function docVoiTrang(fields: Record<string, unknown>): Uint8Array {
    const doc = new Y.Doc()
    const entry = new Y.Map<unknown>()
    for (const [k, v] of Object.entries(fields)) entry.set(k, v)
    doc.getMap('pages').set('goc', entry)
    return Y.encodeStateAsUpdate(doc)
  }

  it('đọc layout "doc" và accent hợp lệ', () => {
    const cay = docCayTrang(docVoiTrang({ title: 'A', layout: 'doc', accent: '#112233' }))
    expect(cay.get('goc')?.layout).toBe('doc')
    expect(cay.get('goc')?.accent).toBe('#112233')
  })

  it('trang không đặt gì → note + accent null (mọi trang cũ)', () => {
    const cay = docCayTrang(docVoiTrang({ title: 'A' }))
    expect(cay.get('goc')?.layout).toBe('note')
    expect(cay.get('goc')?.accent).toBeNull()
  })

  it('accent rác bị chặn NGAY Ở SERVER, không đợi client lọc', () => {
    // Giá trị này đi ra một route không auth rồi vào thuộc tính style của
    // trình duyệt người xem. Lọc ở cả hai đầu là cố ý, không phải thừa.
    const cay = docCayTrang(docVoiTrang({ title: 'A', layout: 'doc', accent: 'red;x:url(y)' }))
    expect(cay.get('goc')?.accent).toBeNull()
  })

  it('layout lạ → note', () => {
    const cay = docCayTrang(docVoiTrang({ title: 'A', layout: 'bao-cao' }))
    expect(cay.get('goc')?.layout).toBe('note')
  })
})

// HỒI QUY. Dòng nối `cauHinhCot: docCauHinhCot(entry.get('cauHinhCot'))`
// trong `docCayTrang` là chỗ DUY NHẤT đưa luật tô màu vào `PageNode`; nếu thiếu
// cụm này, không test nào ở file đọc `PageNode.cauHinhCot`, nên xoá hẳn dòng đó
// (field luôn `undefined`) vẫn để mọi test khác trong file xanh nguyên.
describe('docCayTrang đọc cauHinhCot', () => {
  function docVoiTrang(fields: Record<string, unknown>): Uint8Array {
    const doc = new Y.Doc()
    const entry = new Y.Map<unknown>()
    for (const [k, v] of Object.entries(fields)) entry.set(k, v)
    doc.getMap('pages').set('goc', entry)
    return Y.encodeStateAsUpdate(doc)
  }

  it('cauHinhCot hợp lệ → PageNode mang đúng chuỗi đã lọc', () => {
    const chuoi = JSON.stringify({
      luat: [{ cot: 'Hạn', phep: 'truocHomNay', giaTri: '', giaTri2: '', mau: '#d92d20', to: 'nen' }],
      luaChon: [],
    })
    const cay = docCayTrang(docVoiTrang({ title: 'A', cauHinhCot: chuoi }))
    expect(cay.get('goc')?.cauHinhCot).toBe(chuoi)
  })

  it('trang không đặt cauHinhCot → null', () => {
    const cay = docCayTrang(docVoiTrang({ title: 'A' }))
    expect(cay.get('goc')?.cauHinhCot).toBeNull()
  })
})
