import { describe, it, expect, vi } from 'vitest'
import * as Y from 'yjs'
import {
  listPages,
  upsertPageMeta,
  renamePageMeta,
  observePages,
  isWorkspaceEmpty,
  getMigratedFrom,
  setMigratedFrom,
  softDeletePageTree,
  restorePageTree,
  hardDeletePageTree,
  purgeExpiredTrash,
  movePageMeta,
  setPageIcon,
  setPageLayout,
  setCauHinhCot,
  ghiDeCauHinhCot,
  listCategories,
  createCategory,
  renameCategory,
  deleteCategory,
  reorderCategories,
  setPageCategory,
  setTrangThaiBai,
  setSeoBai,
  patchSeoBai,
  patchNhieuTruongSeo,
  setDichPhatHanh,
  setHenDang,
  laHenDang,
  setNgonNguGoc,
  setGhiChuPhatHanh,
  setTomTat,
  setNhan,
  setLienKet,
  backlinksCua,
  observeCategories,
  TRASH_GRACE_MS,
  type PageMeta,
} from './workspace'
import { parseCauHinhCot } from '../blocknote/cot/cotModel'

const meta = (id: string, order: number) => ({ id, title: `Trang ${id}`, order, createdAt: '2026-08-01T00:00:00Z' })

describe('workspace', () => {
  it('upsert + list sort theo order', () => {
    const doc = new Y.Doc()
    expect(isWorkspaceEmpty(doc)).toBe(true)
    upsertPageMeta(doc, meta('b', 1))
    upsertPageMeta(doc, meta('a', 0))
    expect(listPages(doc).map((p) => p.id)).toEqual(['a', 'b'])
    expect(isWorkspaceEmpty(doc)).toBe(false)
  })
  it('rename + delete trả meta cũ', () => {
    const doc = new Y.Doc()
    upsertPageMeta(doc, meta('a', 0))
    upsertPageMeta(doc, meta('b', 1))
    renamePageMeta(doc, 'a', 'Tên mới')
    expect(listPages(doc)[0].title).toBe('Tên mới')
    const deleted = hardDeletePageTree(doc, 'b')
    expect(deleted).toEqual(['b'])
    expect(hardDeletePageTree(doc, 'khong-co')).toEqual([])
    expect(listPages(doc).map((p) => p.id)).toEqual(['a'])
  })
  it('observePages bắn khi map đổi, unsubscribe ngừng bắn', () => {
    const doc = new Y.Doc()
    let count = 0
    const off = observePages(doc, () => {
      count += 1
    })
    upsertPageMeta(doc, meta('a', 0))
    expect(count).toBe(1)
    off()
    upsertPageMeta(doc, meta('b', 1))
    expect(count).toBe(1)
  })
  it('2 doc merge qua update: thay đổi 2 bên hội tụ', () => {
    const d1 = new Y.Doc()
    const d2 = new Y.Doc()
    upsertPageMeta(d1, meta('a', 0))
    upsertPageMeta(d2, meta('b', 1))
    Y.applyUpdate(d2, Y.encodeStateAsUpdate(d1))
    Y.applyUpdate(d1, Y.encodeStateAsUpdate(d2))
    expect(listPages(d1).map((p) => p.id)).toEqual(listPages(d2).map((p) => p.id))
  })
  it('migratedFrom set/get', () => {
    const doc = new Y.Doc()
    expect(getMigratedFrom(doc)).toBeNull()
    setMigratedFrom(doc, 'server-legacy')
    expect(getMigratedFrom(doc)).toBe('server-legacy')
  })
})

describe('cây trang + thùng rác', () => {
  function docWithTree(): Y.Doc {
    const doc = new Y.Doc()
    upsertPageMeta(doc, { id: 'a', title: 'A', order: 0, createdAt: '2026-08-01T00:00:00.000Z' })
    upsertPageMeta(doc, { id: 'a1', title: 'A1', order: 0, createdAt: '2026-08-01T00:00:01.000Z', parentId: 'a' })
    upsertPageMeta(doc, { id: 'a1x', title: 'A1X', order: 0, createdAt: '2026-08-01T00:00:02.000Z', parentId: 'a1' })
    upsertPageMeta(doc, { id: 'b', title: 'B', order: 1, createdAt: '2026-08-01T00:00:03.000Z' })
    return doc
  }

  it('upsert + listPages đọc/ghi được parentId, icon, deletedAt; thiếu trường = undefined', () => {
    const doc = new Y.Doc()
    upsertPageMeta(doc, { id: 'p', title: 'P', order: 0, createdAt: 'x', parentId: 'q', icon: '📚' })
    const [meta] = listPages(doc)
    expect(meta.parentId).toBe('q')
    expect(meta.icon).toBe('📚')
    expect(meta.deletedAt).toBeUndefined()
  })

  it('softDeletePageTree đánh dấu cả nhánh trong một transaction, trả đúng các id', () => {
    const doc = docWithTree()
    const ids = softDeletePageTree(doc, 'a', '2026-08-02T00:00:00.000Z')
    expect(ids.sort()).toEqual(['a', 'a1', 'a1x'])
    const byId = new Map(listPages(doc).map((p) => [p.id, p]))
    expect(byId.get('a')?.deletedAt).toBe('2026-08-02T00:00:00.000Z')
    expect(byId.get('a1x')?.deletedAt).toBe('2026-08-02T00:00:00.000Z')
    expect(byId.get('b')?.deletedAt).toBeUndefined()
  })

  it('restorePageTree gỡ deletedAt cả nhánh; cha còn sống thì giữ nguyên parentId', () => {
    const doc = docWithTree()
    softDeletePageTree(doc, 'a1', '2026-08-02T00:00:00.000Z')
    restorePageTree(doc, 'a1')
    const byId = new Map(listPages(doc).map((p) => [p.id, p]))
    expect(byId.get('a1')?.deletedAt).toBeUndefined()
    expect(byId.get('a1x')?.deletedAt).toBeUndefined()
    expect(byId.get('a1')?.parentId).toBe('a')
  })

  it('restorePageTree nâng nhánh lên gốc khi cha vẫn nằm trong thùng rác', () => {
    const doc = docWithTree()
    softDeletePageTree(doc, 'a', '2026-08-02T00:00:00.000Z')
    restorePageTree(doc, 'a1') // khôi phục nhánh con trong khi cha 'a' vẫn xoá
    const byId = new Map(listPages(doc).map((p) => [p.id, p]))
    expect(byId.get('a1')?.deletedAt).toBeUndefined()
    expect(byId.get('a1')?.parentId).toBeUndefined() // đã nâng gốc
    expect(byId.get('a')?.deletedAt).toBeDefined() // cha vẫn trong thùng rác
  })

  it('hardDeletePageTree xoá meta thật cả nhánh', () => {
    const doc = docWithTree()
    const ids = hardDeletePageTree(doc, 'a')
    expect(ids.sort()).toEqual(['a', 'a1', 'a1x'])
    expect(listPages(doc).map((p) => p.id)).toEqual(['b'])
  })

  it('purgeExpiredTrash chỉ xoá trang quá hạn', () => {
    const doc = docWithTree()
    const T0 = Date.parse('2026-08-02T00:00:00.000Z')
    softDeletePageTree(doc, 'a1', new Date(T0 - TRASH_GRACE_MS - 1000).toISOString()) // quá hạn
    softDeletePageTree(doc, 'b', new Date(T0 - 1000).toISOString()) // mới xoá
    const purged = purgeExpiredTrash(doc, T0)
    expect(purged.sort()).toEqual(['a1', 'a1x'])
    expect(listPages(doc).map((p) => p.id).sort()).toEqual(['a', 'b'])
  })

  it('movePageMeta đổi cha + đánh lại order anh em; parentId null = về gốc', () => {
    const doc = docWithTree()
    movePageMeta(doc, 'b', 'a', ['b', 'a1'])
    let byId = new Map(listPages(doc).map((p) => [p.id, p]))
    expect(byId.get('b')?.parentId).toBe('a')
    expect(byId.get('b')?.order).toBe(0)
    expect(byId.get('a1')?.order).toBe(1)
    movePageMeta(doc, 'b', null, ['a', 'b'])
    byId = new Map(listPages(doc).map((p) => [p.id, p]))
    expect(byId.get('b')?.parentId).toBeUndefined()
  })

  // Xoá cha KHÔNG được ghi đè mốc xoá của con đã nằm
  // sẵn trong thùng rác — ghi đè sẽ làm restore cha hồi sinh con mà người dùng
  // đã xoá riêng, và đặt lại đồng hồ purge 30 ngày của con từ đầu.
  it('softDeletePageTree giữ nguyên deletedAt của con đã xoá riêng trước đó', () => {
    const doc = docWithTree()
    softDeletePageTree(doc, 'a1x', '2026-06-01T00:00:00.000Z')
    const ids = softDeletePageTree(doc, 'a', '2026-08-01T00:00:00.000Z')
    expect(ids.sort()).toEqual(['a', 'a1']) // a1x đã trong thùng rác — không đánh dấu lại
    const byId = new Map(listPages(doc).map((p) => [p.id, p]))
    expect(byId.get('a1x')?.deletedAt).toBe('2026-06-01T00:00:00.000Z')
  })

  it('restorePageTree không hồi sinh con đã xoá riêng TRƯỚC khi xoá cha', () => {
    const doc = docWithTree()
    softDeletePageTree(doc, 'a1x', '2026-06-01T00:00:00.000Z') // người dùng xoá riêng con
    softDeletePageTree(doc, 'a', '2026-08-01T00:00:00.000Z') // rồi xoá cả nhánh cha
    restorePageTree(doc, 'a')
    const byId = new Map(listPages(doc).map((p) => [p.id, p]))
    expect(byId.get('a')?.deletedAt).toBeUndefined()
    expect(byId.get('a1')?.deletedAt).toBeUndefined()
    expect(byId.get('a1x')?.deletedAt).toBe('2026-06-01T00:00:00.000Z') // vẫn trong thùng rác
  })

  it('purgeExpiredTrash coi deletedAt không parse được là quá hạn — không kẹt vĩnh viễn', () => {
    const doc = docWithTree()
    softDeletePageTree(doc, 'b', 'khong-phai-mot-moc-iso')
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const purged = purgeExpiredTrash(doc, Date.parse('2026-08-02T00:00:00.000Z'))
    expect(purged).toEqual(['b'])
    expect(listPages(doc).some((p) => p.id === 'b')).toBe(false)
    expect(warn).toHaveBeenCalledOnce() // log riêng — phân biệt với purge hết hạn thường
    warn.mockRestore()
  })

  it('movePageMeta từ chối chu trình và cha không tồn tại — meta giữ nguyên', () => {
    const doc = docWithTree()
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    movePageMeta(doc, 'a', 'a1x', ['a']) // cha mới là hậu duệ của chính nó
    movePageMeta(doc, 'a', 'a', ['a']) // cha là chính nó
    movePageMeta(doc, 'b', 'khong-ton-tai', ['b']) // cha không có trong map
    const byId = new Map(listPages(doc).map((p) => [p.id, p]))
    expect(byId.get('a')?.parentId).toBeUndefined()
    expect(byId.get('b')?.parentId).toBeUndefined()
    expect(byId.get('b')?.order).toBe(1) // order không bị đánh lại khi bị từ chối
    expect(warn).toHaveBeenCalledTimes(3)
    warn.mockRestore()
  })

  it('setPageIcon set và gỡ icon', () => {
    const doc = docWithTree()
    setPageIcon(doc, 'a', '🚀')
    expect(listPages(doc).find((p) => p.id === 'a')?.icon).toBe('🚀')
    setPageIcon(doc, 'a', null)
    expect(listPages(doc).find((p) => p.id === 'a')?.icon).toBeUndefined()
  })
})

describe('categories — nhóm trang (tab sidebar)', () => {
  it('createCategory cấp id, listCategories sort theo order tăng dần', () => {
    const doc = new Y.Doc()
    expect(listCategories(doc)).toEqual([])
    const id1 = createCategory(doc, 'Công việc')
    const id2 = createCategory(doc, 'Cá nhân')
    const cats = listCategories(doc)
    expect(cats.map((c) => c.name)).toEqual(['Công việc', 'Cá nhân'])
    expect(cats.map((c) => c.id)).toEqual([id1, id2])
    expect(cats.map((c) => c.order)).toEqual([0, 1])
  })

  it('renameCategory đổi tên; id không tồn tại là no-op', () => {
    const doc = new Y.Doc()
    const id = createCategory(doc, 'Cũ')
    renameCategory(doc, id, 'Mới')
    renameCategory(doc, 'khong-co', 'X')
    expect(listCategories(doc).map((c) => c.name)).toEqual(['Mới'])
  })

  it('deleteCategory chỉ xoá entry nhóm — trang GIỮ NGUYÊN, categoryId dangling vẫn đọc được', () => {
    const doc = new Y.Doc()
    const id = createCategory(doc, 'Sắp xoá')
    upsertPageMeta(doc, { ...meta('a', 0), categoryId: id })
    deleteCategory(doc, id)
    expect(listCategories(doc)).toEqual([])
    const page = listPages(doc)[0]
    expect(page).toBeDefined()
    // KHÔNG quét sửa trang — id dangling ở lại, UI tự coi là chưa phân loại
    expect(page.categoryId).toBe(id)
  })

  it('reorderCategories ghi lại order theo mảng truyền vào', () => {
    const doc = new Y.Doc()
    const a = createCategory(doc, 'A')
    const b = createCategory(doc, 'B')
    reorderCategories(doc, [b, a])
    expect(listCategories(doc).map((c) => c.id)).toEqual([b, a])
  })

  it('setPageCategory gán và gỡ (null); trang không tồn tại là no-op', () => {
    const doc = new Y.Doc()
    upsertPageMeta(doc, meta('a', 0))
    setPageCategory(doc, 'a', 'cat-1')
    expect(listPages(doc)[0].categoryId).toBe('cat-1')
    setPageCategory(doc, 'a', null)
    expect(listPages(doc)[0].categoryId).toBeUndefined()
    setPageCategory(doc, 'khong-co', 'cat-1') // không ném
  })

  it('upsertPageMeta GIỮ categoryId khi truyền lại, XOÁ khi vắng mặt (hợp đồng ghi toàn phần)', () => {
    const doc = new Y.Doc()
    upsertPageMeta(doc, { ...meta('a', 0), categoryId: 'cat-1' })
    expect(listPages(doc)[0].categoryId).toBe('cat-1')
    upsertPageMeta(doc, { ...meta('a', 0), categoryId: 'cat-1' })
    expect(listPages(doc)[0].categoryId).toBe('cat-1')
    upsertPageMeta(doc, meta('a', 0)) // vắng mặt → bị delete, đúng hợp đồng
    expect(listPages(doc)[0].categoryId).toBeUndefined()
  })

  it('observeCategories bắn khi map đổi, unsubscribe ngừng bắn', () => {
    const doc = new Y.Doc()
    let count = 0
    const off = observeCategories(doc, () => {
      count += 1
    })
    createCategory(doc, 'A')
    expect(count).toBe(1)
    off()
    createCategory(doc, 'B')
    expect(count).toBe(1)
  })

  it('2 doc merge: nhóm tạo ở hai bên hội tụ', () => {
    const d1 = new Y.Doc()
    const d2 = new Y.Doc()
    createCategory(d1, 'Bên một')
    createCategory(d2, 'Bên hai')
    Y.applyUpdate(d2, Y.encodeStateAsUpdate(d1))
    Y.applyUpdate(d1, Y.encodeStateAsUpdate(d2))
    expect(listCategories(d1).map((c) => c.name).sort()).toEqual(['Bên hai', 'Bên một'])
    expect(listCategories(d1)).toEqual(listCategories(d2))
  })
})

describe('kiểu trình bày công khai (layout/accent)', () => {
  it('listPages đọc layout và accent khi có', () => {
    const doc = new Y.Doc()
    upsertPageMeta(doc, { id: 'p1', title: 'A', order: 0, createdAt: '2026-08-15T00:00:00.000Z' })
    setPageLayout(doc, 'p1', 'doc', '#112233')
    const meta = listPages(doc).find((p) => p.id === 'p1')
    expect(meta?.layout).toBe('doc')
    expect(meta?.accent).toBe('#112233')
  })

  it('giá trị lạ trong doc bị bỏ qua thay vì lọt ra ngoài', () => {
    // Dữ liệu tới từ workspace doc của người dùng khác (CRDT merge) — không có
    // gì bảo đảm kiểu. Đọc khoan dung: sai kiểu = coi như không có.
    const doc = new Y.Doc()
    upsertPageMeta(doc, { id: 'p1', title: 'A', order: 0, createdAt: '2026-08-15T00:00:00.000Z' })
    const entry = doc.getMap('pages').get('p1') as Y.Map<unknown>
    entry.set('layout', 'khong-phai-kieu-nao')
    entry.set('accent', 42)
    const meta = listPages(doc).find((p) => p.id === 'p1')
    expect(meta?.layout).toBeUndefined()
    expect(meta?.accent).toBeUndefined()
  })

  it('accent là CHUỖI nhưng sai dạng màu cũng bị bỏ qua', () => {
    // Chỉ kiểm `typeof === 'string'` là chưa đủ: chuỗi rác vẫn lọt tới ô hex
    // trong bảng chia sẻ, và bấm nút "Tài liệu" (`ápMau(accent ?? …)`) sẽ GHI
    // LẠI chính chuỗi rác đó thay vì rơi về navy mặc định.
    const doc = new Y.Doc()
    upsertPageMeta(doc, { id: 'p1', title: 'A', order: 0, createdAt: '2026-08-15T00:00:00.000Z' })
    const entry = doc.getMap('pages').get('p1') as Y.Map<unknown>
    entry.set('accent', 'red; background:url(x)')
    expect(listPages(doc).find((p) => p.id === 'p1')?.accent).toBeUndefined()

    entry.set('accent', '#fff')
    expect(listPages(doc).find((p) => p.id === 'p1')?.accent).toBeUndefined()

    // Cạnh còn lại: đúng dạng thì vẫn phải đọc được, kể cả viết hoa.
    entry.set('accent', '#00AB3F')
    expect(listPages(doc).find((p) => p.id === 'p1')?.accent).toBe('#00AB3F')
  })

  it('setPageLayout("note", null) xoá cả hai trường thay vì lưu mặc định', () => {
    const doc = new Y.Doc()
    upsertPageMeta(doc, { id: 'p1', title: 'A', order: 0, createdAt: '2026-08-15T00:00:00.000Z' })
    setPageLayout(doc, 'p1', 'doc', '#112233')
    setPageLayout(doc, 'p1', 'note', null)
    const entry = doc.getMap('pages').get('p1') as Y.Map<unknown>
    expect(entry.has('layout')).toBe(false)
    expect(entry.has('accent')).toBe(false)
  })

  it('setPageLayout KHÔNG đụng các trường khác của trang', () => {
    // Đây là lý do tồn tại của hàm này: upsertPageMeta ghi TOÀN PHẦN, gọi nó
    // để đặt layout sẽ xoá parentId/icon/categoryId nếu caller không truyền lại.
    const doc = new Y.Doc()
    upsertPageMeta(doc, {
      id: 'p1', title: 'A', order: 0, createdAt: '2026-08-15T00:00:00.000Z',
      parentId: 'cha', icon: '📘', categoryId: 'nhom1',
    })
    setPageLayout(doc, 'p1', 'doc', '#002471')
    const meta = listPages(doc).find((p) => p.id === 'p1')
    expect(meta?.parentId).toBe('cha')
    expect(meta?.icon).toBe('📘')
    expect(meta?.categoryId).toBe('nhom1')
  })

  it('setPageLayout trên id không tồn tại là no-op, không ném', () => {
    const doc = new Y.Doc()
    expect(() => setPageLayout(doc, 'khong-co', 'doc', '#002471')).not.toThrow()
    expect(listPages(doc)).toEqual([])
  })
})

describe('setCauHinhCot', () => {
  const luat = {
    cot: 'Hạn',
    phep: 'truocHomNay' as const,
    giaTri: '',
    giaTri2: '',
    mau: '#d92d20',
    to: 'nen' as const,
  }

  it('ghi rồi đọc lại ra đúng luật', () => {
    const doc = new Y.Doc()
    upsertPageMeta(doc, { id: 'p1', title: 'A', order: 0, createdAt: '2026-08-20T00:00:00.000Z' })
    expect(setCauHinhCot(doc, 'p1', { luat: [luat], luaChon: [] })).toBe('ok')
    const meta = listPages(doc).find((p) => p.id === 'p1')
    expect(parseCauHinhCot(meta?.cauHinhCot).luat).toHaveLength(1)
  })

  it('cấu hình rỗng → XOÁ field, không để lại chuỗi rác', () => {
    const doc = new Y.Doc()
    upsertPageMeta(doc, { id: 'p1', title: 'A', order: 0, createdAt: '2026-08-20T00:00:00.000Z' })
    setCauHinhCot(doc, 'p1', { luat: [luat], luaChon: [] })
    setCauHinhCot(doc, 'p1', { luat: [], luaChon: [] })
    expect(listPages(doc).find((p) => p.id === 'p1')?.cauHinhCot).toBeUndefined()
  })

  it('cấu hình rỗng trên trang CHƯA TỪNG có cauHinhCot → trả true, không ném, field vẫn vắng mặt', () => {
    const doc = new Y.Doc()
    upsertPageMeta(doc, { id: 'p1', title: 'A', order: 0, createdAt: '2026-08-20T00:00:00.000Z' })
    expect(() => setCauHinhCot(doc, 'p1', { luat: [], luaChon: [] })).not.toThrow()
    expect(setCauHinhCot(doc, 'p1', { luat: [], luaChon: [] })).toBe('ok')
    expect(listPages(doc).find((p) => p.id === 'p1')?.cauHinhCot).toBeUndefined()
  })

  it('vượt trần byte → trả false và KHÔNG ghi đè cấu hình cũ', () => {
    const doc = new Y.Doc()
    upsertPageMeta(doc, { id: 'p1', title: 'A', order: 0, createdAt: '2026-08-20T00:00:00.000Z' })
    setCauHinhCot(doc, 'p1', { luat: [luat], luaChon: [] })
    const beo = {
      luat: Array.from({ length: 20 }, () => ({ ...luat, cot: 'x'.repeat(64), giaTri: 'y'.repeat(64) })),
      luaChon: Array.from({ length: 20 }, () => ({
        cot: 'z'.repeat(64),
        luaChon: Array.from({ length: 20 }, () => 'w'.repeat(64)),
      })),
    }
    expect(setCauHinhCot(doc, 'p1', beo)).toBe('qua-dai')
    expect(parseCauHinhCot(listPages(doc).find((p) => p.id === 'p1')?.cauHinhCot).luat).toHaveLength(1)
  })

  it('trang không tồn tại → không ném', () => {
    const doc = new Y.Doc()
    expect(setCauHinhCot(doc, 'khong-co', { luat: [luat], luaChon: [] })).toBe('khong-co-trang')
  })

  it('đổi tên trang qua upsertPageMeta không làm mất cauHinhCot', () => {
    const doc = new Y.Doc()
    upsertPageMeta(doc, { id: 'p1', title: 'A', order: 0, createdAt: '2026-08-20T00:00:00.000Z' })
    setCauHinhCot(doc, 'p1', { luat: [luat], luaChon: [] })
    const meta = listPages(doc).find((p) => p.id === 'p1')
    // Đổi tên trang qua chính đường upsert, mang theo cauHinhCot đọc được.
    upsertPageMeta(doc, { ...meta!, title: 'B' })
    expect(parseCauHinhCot(listPages(doc).find((p) => p.id === 'p1')?.cauHinhCot).luat).toHaveLength(1)
  })

  it('upsertPageMeta là ghi TOÀN PHẦN: meta dựng tay thiếu cauHinhCot sẽ XOÁ field đó', () => {
    // Đây KHÔNG phải bug — cùng hợp đồng với layout/accent (xem docstring
    // upsertPageMeta). Mọi call site hiện tại của upsertPageMeta chỉ tạo
    // trang MỚI nên không ai mất dữ liệu; ca này khoá lại ràng buộc để lần
    // sau ai thêm một đường CẬP NHẬT trang đã tồn tại qua upsertPageMeta thì
    // thấy ngay là phải tự đọc entry cũ rồi merge trước khi gọi.
    const doc = new Y.Doc()
    upsertPageMeta(doc, { id: 'p1', title: 'A', order: 0, createdAt: '2026-08-20T00:00:00.000Z' })
    setCauHinhCot(doc, 'p1', { luat: [luat], luaChon: [] })
    upsertPageMeta(doc, { id: 'p1', title: 'B', order: 0, createdAt: '2026-08-20T00:00:00.000Z' })
    expect(listPages(doc).find((p) => p.id === 'p1')?.cauHinhCot).toBeUndefined()
  })

  it('hai lý do thất bại KHÁC nhau phải phân biệt được — gộp lại là bảo người dùng sửa nhầm chỗ', () => {
    const doc = new Y.Doc()
    upsertPageMeta(doc, { id: 'p1', title: 'A', order: 0, createdAt: '2026-08-20T00:00:00.000Z' })
    const beo = {
      luat: Array.from({ length: 20 }, () => ({ ...luat, cot: 'x'.repeat(64), giaTri: 'y'.repeat(64) })),
      luaChon: Array.from({ length: 20 }, () => ({
        cot: 'z'.repeat(64),
        luaChon: Array.from({ length: 20 }, () => 'w'.repeat(64)),
      })),
    }
    expect(setCauHinhCot(doc, 'p1', beo)).toBe('qua-dai')
    expect(setCauHinhCot(doc, 'khong-co', beo)).toBe('khong-co-trang')
  })

  it('cấu hình do bản MỚI HƠN đặt → từ chối ghi VÀ giữ nguyên chuỗi cũ', () => {
    const doc = new Y.Doc()
    upsertPageMeta(doc, { id: 'p1', title: 'A', order: 0, createdAt: '2026-08-20T00:00:00.000Z' })
    // Ghi thẳng vào Y.Map, mô phỏng một bundle mới hơn: cùng dữ liệu bản này
    // hiểu, cộng một mục thứ ba nó chưa biết đọc.
    const tuBanMoi = JSON.stringify({ luat: [luat], luaChon: [], kiemHopLe: [{ truong: 'x' }] })
    doc.getMap<Y.Map<unknown>>('pages').get('p1')!.set('cauHinhCot', tuBanMoi)

    expect(setCauHinhCot(doc, 'p1', { luat: [], luaChon: [] })).toBe('phien-ban-moi')
    expect(listPages(doc).find((p) => p.id === 'p1')?.cauHinhCot).toBe(tuBanMoi)
  })

  // Chốt `'phien-ban-moi'` phải có đường thoát. Nó đúng cho lượt ghi
  // THƯỜNG (người dùng chỉnh một mã màu, không hề biết mình đang xoá luật của
  // bản mới), nhưng sau một lần rollback — bản deploy tĩnh không deploy
  // `server/`, và deploy tay/rollback đã xảy ra nhiều lần — mọi trang từng bị
  // bản mới hơn ghi sẽ khoá VĨNH VIỄN: không sửa được, không xoá được, và lời
  // khuyên "tải lại trang" vô nghĩa vì bundle mới không còn được phục vụ nữa.
  it('ghiDeCauHinhCot ĐI QUA được chốt phien-ban-moi — đường thoát duy nhất', () => {
    const doc = new Y.Doc()
    upsertPageMeta(doc, { id: 'p1', title: 'A', order: 0, createdAt: '2026-08-20T00:00:00.000Z' })
    const tuBanMoi = JSON.stringify({ luat: [luat], luaChon: [], kiemHopLe: [{ truong: 'x' }] })
    doc.getMap<Y.Map<unknown>>('pages').get('p1')!.set('cauHinhCot', tuBanMoi)

    expect(ghiDeCauHinhCot(doc, 'p1', { luat: [luat, luat], luaChon: [] })).toBe('ok')
    const sau = listPages(doc).find((p) => p.id === 'p1')?.cauHinhCot
    expect(parseCauHinhCot(sau).luat).toHaveLength(2)
    // Phần bản mới hơn đặt ĐÃ MẤT — đó là cái giá người dùng vừa xác nhận, và
    // ca này khoá nó lại để không ai tưởng hàm còn giữ hộ.
    expect(sau).not.toContain('kiemHopLe')
  })

  it('ghiDeCauHinhCot với cấu hình RỖNG xoá hẳn field — ca xoá sạch cũng phải thoát được', () => {
    const doc = new Y.Doc()
    upsertPageMeta(doc, { id: 'p1', title: 'A', order: 0, createdAt: '2026-08-20T00:00:00.000Z' })
    doc
      .getMap<Y.Map<unknown>>('pages')
      .get('p1')!
      .set('cauHinhCot', JSON.stringify({ luat: [], luaChon: [], kiemHopLe: [{ truong: 'x' }] }))

    expect(ghiDeCauHinhCot(doc, 'p1', { luat: [], luaChon: [] })).toBe('ok')
    expect(listPages(doc).find((p) => p.id === 'p1')?.cauHinhCot).toBeUndefined()
  })

  it('ghiDeCauHinhCot vẫn tôn trọng HAI chốt còn lại — trần byte và trang đã bị xoá', () => {
    const doc = new Y.Doc()
    upsertPageMeta(doc, { id: 'p1', title: 'A', order: 0, createdAt: '2026-08-20T00:00:00.000Z' })
    // Cùng khuôn "béo" với ca `setCauHinhCot` ở trên — 20 luật tên 64 ký tự
    // KHÔNG đủ vượt 4096 byte, đã đo.
    const beo = {
      luat: Array.from({ length: 20 }, () => ({ ...luat, cot: 'x'.repeat(64), giaTri: 'y'.repeat(64) })),
      luaChon: Array.from({ length: 20 }, () => ({
        cot: 'z'.repeat(64),
        luaChon: Array.from({ length: 20 }, () => 'w'.repeat(64)),
      })),
    }
    expect(ghiDeCauHinhCot(doc, 'p1', beo)).toBe('qua-dai')
    expect(ghiDeCauHinhCot(doc, 'khong-co', { luat: [luat], luaChon: [] })).toBe('khong-co-trang')
  })

  it('cấu hình do CHÍNH bản này ghi ra thì sửa được bình thường', () => {
    const doc = new Y.Doc()
    upsertPageMeta(doc, { id: 'p1', title: 'A', order: 0, createdAt: '2026-08-20T00:00:00.000Z' })
    setCauHinhCot(doc, 'p1', { luat: [luat], luaChon: [] })
    expect(setCauHinhCot(doc, 'p1', { luat: [luat, luat], luaChon: [] })).toBe('ok')
    expect(parseCauHinhCot(listPages(doc).find((p) => p.id === 'p1')?.cauHinhCot).luat).toHaveLength(2)
  })
})

describe('trangThaiBai + seo (luồng bài blog)', () => {
  it('setTrangThaiBai ghi/gỡ, listPages đọc lại; giá trị rác trong CRDT bị bỏ qua', () => {
    const doc = new Y.Doc()
    upsertPageMeta(doc, meta('a', 0))
    setTrangThaiBai(doc, 'a', 'y_tuong')
    expect(listPages(doc)[0].trangThaiBai).toBe('y_tuong')
    setTrangThaiBai(doc, 'a', null)
    expect(listPages(doc)[0].trangThaiBai).toBeUndefined()
    // Rác từ CRDT merge (bản app khác/dữ liệu hỏng) — cùng triết lý field layout
    doc.getMap<Y.Map<unknown>>('pages').get('a')?.set('trangThaiBai', 'xong-roi')
    expect(listPages(doc)[0].trangThaiBai).toBeUndefined()
    // Trang không tồn tại: không ném, không tạo entry ma
    setTrangThaiBai(doc, 'khong-co', 'y_tuong')
    expect(listPages(doc)).toHaveLength(1)
  })

  it('setSeoBai ghi khối JSON, listPages parse lại; khối rỗng/null xoá field; JSON rác bị bỏ qua', () => {
    const doc = new Y.Doc()
    upsertPageMeta(doc, meta('a', 0))
    setSeoBai(doc, 'a', { title: 'Bài SEO', tags: ['blog'] })
    expect(listPages(doc)[0].seo).toEqual({ title: 'Bài SEO', tags: ['blog'] })
    setSeoBai(doc, 'a', { title: '', tags: [] }) // rỗng ruột → xoá
    expect(listPages(doc)[0].seo).toBeUndefined()
    setSeoBai(doc, 'a', { title: 'Còn' })
    setSeoBai(doc, 'a', null)
    expect(listPages(doc)[0].seo).toBeUndefined()
    doc.getMap<Y.Map<unknown>>('pages').get('a')?.set('seo', '{json hong')
    expect(listPages(doc)[0].seo).toBeUndefined()
  })

  // Nếu `PanelSeo` ghi CẢ khối dựng lại từ nháp cục bộ của nó thì
  // trường mà agent vừa PATCH (hoặc tab thứ hai vừa sửa) bị bản sao cũ đè im
  // lặng. `patchSeoBai` đọc khối HIỆN TẠI trong doc rồi chỉ thay MỘT trường —
  // bản sao ở phía UI không còn là nguồn của các trường khác nữa.
  it('patchSeoBai chỉ đổi trường được nêu, giữ nguyên trường mà nguồn khác vừa ghi', () => {
    const doc = new Y.Doc()
    upsertPageMeta(doc, meta('a', 0))
    setSeoBai(doc, 'a', { title: 'Tiêu đề', description: 'mô tả CŨ', tags: ['blog'] })
    // Agent PATCH trong lúc người dùng còn đang đặt tiêu điểm ở ô tiêu đề SEO:
    setSeoBai(doc, 'a', { title: 'Tiêu đề', description: 'mô tả MỚI', tags: ['blog'] })

    // ...rồi phím kế tiếp của người dùng, chỉ chạm ô tiêu đề.
    patchSeoBai(doc, 'a', { truong: 'title', giaTri: 'Tiêu đề X' })

    expect(listPages(doc)[0].seo).toEqual({
      title: 'Tiêu đề X', description: 'mô tả MỚI', tags: ['blog'],
    })
  })

  it('patchSeoBai giá trị rỗng XOÁ trường; xoá trường cuối XOÁ cả khối', () => {
    const doc = new Y.Doc()
    upsertPageMeta(doc, meta('a', 0))
    setSeoBai(doc, 'a', { title: 'Còn', tuKhoa: ['notion'] })

    patchSeoBai(doc, 'a', { truong: 'tuKhoa', giaTri: [] })
    expect(listPages(doc)[0].seo).toEqual({ title: 'Còn' })

    patchSeoBai(doc, 'a', { truong: 'title', giaTri: '' })
    expect(listPages(doc)[0].seo).toBeUndefined()
  })

  it('patchSeoBai tạo khối cho trang chưa có seo; trang không tồn tại không sinh entry ma', () => {
    const doc = new Y.Doc()
    upsertPageMeta(doc, meta('a', 0))

    patchSeoBai(doc, 'a', { truong: 'description', giaTri: 'Mới toanh' })
    expect(listPages(doc)[0].seo).toEqual({ description: 'Mới toanh' })

    patchSeoBai(doc, 'khong-co', { truong: 'title', giaTri: 'X' })
    expect(listPages(doc)).toHaveLength(1)
  })

  it('patchNhieuTruongSeo chỉ đè trường có mặt, giữ trường nguồn khác vừa ghi, MỘT update', () => {
    const doc = new Y.Doc()
    upsertPageMeta(doc, meta('a', 0))
    setSeoBai(doc, 'a', { title: 'cũ', description: 'mô tả agent vừa ghi', tags: ['blog'] })
    let soLanUpdate = 0
    doc.on('update', () => { soLanUpdate += 1 })

    patchNhieuTruongSeo(doc, 'a', { title: 'AI', tuKhoa: ['seo'] })

    expect(listPages(doc)[0].seo).toEqual({
      title: 'AI', description: 'mô tả agent vừa ghi', tags: ['blog'], tuKhoa: ['seo'],
    })
    expect(soLanUpdate).toBe(1)
  })

  // ĐỐI CHỨNG cho ca trên: không có ca này thì `toBe(1)` không chứng minh gì —
  // phải thấy bốn patch rời sinh BỐN update thì "một update" mới là một cam kết.
  it('đối chứng: bốn patchSeoBai rời sinh BỐN update', () => {
    const doc = new Y.Doc()
    upsertPageMeta(doc, meta('a', 0))
    let soLanUpdate = 0
    doc.on('update', () => { soLanUpdate += 1 })
    patchSeoBai(doc, 'a', { truong: 'title', giaTri: 'T' })
    patchSeoBai(doc, 'a', { truong: 'description', giaTri: 'D' })
    patchSeoBai(doc, 'a', { truong: 'tags', giaTri: ['a'] })
    patchSeoBai(doc, 'a', { truong: 'tuKhoa', giaTri: ['b'] })
    expect(soLanUpdate).toBe(4)
  })

  // Model rất hay trả `""`/`[]` cho trường nó không nghĩ ra (system prompt bắt
  // "đúng bốn khoá"). Quy ước "rỗng = XOÁ" của `gopTruongSeo` đúng cho panel —
  // nơi người dùng CHỦ Ý xoá ô — nhưng ở đường AI, rỗng nghĩa là "không có ý
  // kiến", không phải "xoá đi". Không có ca này thì `description`/`tuKhoa` tác
  // giả đã viết bị xoá im lặng mà toast vẫn báo thành công.
  it('patchNhieuTruongSeo: trường RỖNG từ AI KHÔNG xoá trường đã ghi', () => {
    const doc = new Y.Doc()
    upsertPageMeta(doc, meta('a', 0))
    setSeoBai(doc, 'a', { title: 'cũ', description: 'mô tả tác giả viết', tuKhoa: ['seo', 'blog'] })

    patchNhieuTruongSeo(doc, 'a', { title: 'AI', description: '', tags: ['a'], tuKhoa: [] })

    expect(listPages(doc)[0].seo).toEqual({
      title: 'AI', description: 'mô tả tác giả viết', tags: ['a'], tuKhoa: ['seo', 'blog'],
    })
  })

  it('patchNhieuTruongSeo: khối TOÀN trường rỗng → không ghi gì, không update', () => {
    const doc = new Y.Doc()
    upsertPageMeta(doc, meta('a', 0))
    setSeoBai(doc, 'a', { title: 'cũ' })
    let soLanUpdate = 0
    doc.on('update', () => { soLanUpdate += 1 })

    patchNhieuTruongSeo(doc, 'a', { title: '', description: '', tags: [], tuKhoa: [] })

    expect(listPages(doc)[0].seo).toEqual({ title: 'cũ' })
    expect(soLanUpdate).toBe(0)
  })

  it('patchNhieuTruongSeo với khối rỗng ({}) → không ghi gì, không update', () => {
    const doc = new Y.Doc()
    upsertPageMeta(doc, meta('a', 0))
    let soLanUpdate = 0
    doc.on('update', () => { soLanUpdate += 1 })
    patchNhieuTruongSeo(doc, 'a', {})
    expect(soLanUpdate).toBe(0)
  })

  it('patchNhieuTruongSeo trên trang không tồn tại → không ném, không ghi', () => {
    const doc = new Y.Doc()
    expect(() => patchNhieuTruongSeo(doc, 'khong-co', { title: 'x' })).not.toThrow()
    // Tên ca hứa "không ghi" — phải đo, nếu không thì một entry ma vẫn xanh.
    expect(listPages(doc)).toEqual([])
  })

  // Bất biến docblock của `setTrangThaiBai` tự khai ("Gỡ trạng thái KHÔNG xoá
  // khối seo: đưa lại vào luồng thì SEO cũ còn nguyên") — chưa ca nào giữ nó.
  // Không có ca này thì một dòng `entry.delete('seo')` thêm vào cho "dọn dẹp"
  // sẽ xoá công viết SEO của người dùng mỗi lần họ gỡ nhầm rồi đưa lại.
  it('gỡ trangThaiBai KHÔNG xoá khối seo (và ngược lại)', () => {
    const doc = new Y.Doc()
    upsertPageMeta(doc, meta('a', 0))
    setTrangThaiBai(doc, 'a', 'dang_viet')
    setSeoBai(doc, 'a', { title: 'Đã viết xong', tags: ['blog'] })

    setTrangThaiBai(doc, 'a', null)

    expect(listPages(doc)[0].trangThaiBai).toBeUndefined()
    expect(listPages(doc)[0].seo).toEqual({ title: 'Đã viết xong', tags: ['blog'] })

    setTrangThaiBai(doc, 'a', 'san_sang')
    setSeoBai(doc, 'a', null)

    expect(listPages(doc)[0].trangThaiBai).toBe('san_sang')
    expect(listPages(doc)[0].seo).toBeUndefined()
  })

  it('upsertPageMeta cho id MỚI mang được cả hai trường (đường taoTrangUpdate của agent)', () => {
    const doc = new Y.Doc()
    upsertPageMeta(doc, {
      ...meta('b', 0),
      trangThaiBai: 'san_sang',
      seo: { title: 'Từ agent', tuKhoa: ['notion'] },
    })
    const p = listPages(doc)[0]
    expect(p.trangThaiBai).toBe('san_sang')
    expect(p.seo).toEqual({ title: 'Từ agent', tuKhoa: ['notion'] })
  })

  it('hai trường hội tụ qua CRDT merge như mọi field khác', () => {
    const d1 = new Y.Doc()
    const d2 = new Y.Doc()
    upsertPageMeta(d1, meta('a', 0))
    Y.applyUpdate(d2, Y.encodeStateAsUpdate(d1))
    setTrangThaiBai(d1, 'a', 'dang_viet')
    setSeoBai(d2, 'a', { description: 'Mô tả' })
    Y.applyUpdate(d2, Y.encodeStateAsUpdate(d1))
    Y.applyUpdate(d1, Y.encodeStateAsUpdate(d2))
    for (const d of [d1, d2]) {
      const p = listPages(d)[0]
      expect(p.trangThaiBai).toBe('dang_viet')
      expect(p.seo).toEqual({ description: 'Mô tả' })
    }
  })
})

describe('henDang + ngonNguGoc', () => {
  it('henDang + ngonNguGoc: upsert then listPages reads back; foreign values dropped; setX(null) clears', () => {
    const doc = new Y.Doc()
    upsertPageMeta(doc, { ...meta('a', 0), henDang: '2026-11-17T13:00:00Z', ngonNguGoc: 'en' })
    expect(listPages(doc)[0].henDang).toBe('2026-11-17T13:00:00Z')
    expect(listPages(doc)[0].ngonNguGoc).toBe('en')

    const entry = doc.getMap<Y.Map<unknown>>('pages').get('a')!
    entry.set('ngonNguGoc', 'fr')
    entry.set('henDang', 'tomorrow')
    expect(listPages(doc)[0].ngonNguGoc).toBeUndefined()
    expect(listPages(doc)[0].henDang).toBeUndefined()
    expect(listPages(doc)[0].henDangLoi).toBe(true)

    setHenDang(doc, 'a', '2026-11-19T13:00:00.000Z')
    setNgonNguGoc(doc, 'a', 'vi')
    expect(listPages(doc)[0].henDang).toBe('2026-11-19T13:00:00.000Z')
    expect(listPages(doc)[0].ngonNguGoc).toBe('vi')
    expect('henDangLoi' in listPages(doc)[0]).toBe(false)
    setHenDang(doc, 'a', null)
    setNgonNguGoc(doc, 'a', null)
    expect(listPages(doc)[0].henDang).toBeUndefined()
    expect(listPages(doc)[0].ngonNguGoc).toBeUndefined()
    expect('henDangLoi' in listPages(doc)[0]).toBe(false)
  })

  it.each([['tomorrow'], [5], [null], [''], ['2026-02-30T13:00:00Z'], ['2026-11-17T20:00:00+07:00']])(
    'henDang thô %j không hợp lệ → henDangLoi: true, henDang vắng',
    (tho: unknown) => {
      const doc = new Y.Doc()
      upsertPageMeta(doc, meta('a', 0))
      doc.getMap<Y.Map<unknown>>('pages').get('a')!.set('henDang', tho)
      const m = listPages(doc)[0]
      expect(m.henDangLoi).toBe(true)
      expect('henDang' in m).toBe(false)
    },
  )

  it('laHenDang chỉ nhận ISO UTC kết thúc bằng Z và Date.parse hữu hạn', () => {
    expect(laHenDang('2026-11-17T13:00:00Z')).toBe(true)
    expect(laHenDang('2026-11-17T13:00:00.5Z')).toBe(true)
    expect(laHenDang('2026-11-17T13:00:00+07:00')).toBe(false)
    expect(laHenDang('2026-11-17')).toBe(false)
    expect(laHenDang('2026-13-45T99:00:00Z')).toBe(false)
    // Date.parse rolls these over instead of rejecting them.
    for (const v of ['2026-02-30T13:00:00Z', '2026-04-31T00:00:00Z', '2026-11-17T24:00:00Z']) {
      expect(laHenDang(v), v).toBe(false)
    }
    expect(laHenDang(5)).toBe(false)
  })
})

describe('dichPhatHanh + ghiChuPhatHanh', () => {
  it('setDichPhatHanh ghi mảng thuần, listPages đọc lại; null và [] đều xoá field', () => {
    const doc = new Y.Doc()
    upsertPageMeta(doc, meta('a', 0))
    setDichPhatHanh(doc, 'a', ['blog-a', 'blog-b'])
    expect(listPages(doc)[0].dichPhatHanh).toEqual(['blog-a', 'blog-b'])
    setDichPhatHanh(doc, 'a', [])
    expect(listPages(doc)[0].dichPhatHanh).toBeUndefined()
    setDichPhatHanh(doc, 'a', ['x'])
    setDichPhatHanh(doc, 'a', null)
    expect(listPages(doc)[0].dichPhatHanh).toBeUndefined()
    // trang không tồn tại: không ném, không tạo entry
    setDichPhatHanh(doc, 'khong-co', ['a'])
    expect(listPages(doc)).toHaveLength(1)
  })

  it('listPages đọc khoan dung: mục hỏng trong CRDT (bản app khác ghi) bị bỏ, toàn hỏng → vắng mặt', () => {
    const doc = new Y.Doc()
    upsertPageMeta(doc, meta('a', 0))
    doc.getMap<Y.Map<unknown>>('pages').get('a')!.set('dichPhatHanh', ['ok', 'Hoa', 7])
    expect(listPages(doc)[0].dichPhatHanh).toEqual(['ok'])
    doc.getMap<Y.Map<unknown>>('pages').get('a')!.set('dichPhatHanh', 'khong-phai-mang')
    expect(listPages(doc)[0].dichPhatHanh).toBeUndefined()
  })

  it('listPages trả MẢNG MỚI — sửa mảng trả về không chạm CRDT', () => {
    const doc = new Y.Doc()
    upsertPageMeta(doc, meta('a', 0))
    setDichPhatHanh(doc, 'a', ['a'])
    const ra = listPages(doc)[0].dichPhatHanh!
    ra.push('lau')
    expect(listPages(doc)[0].dichPhatHanh).toEqual(['a'])
  })

  // Chiều NGƯỢC của ca ngay trên, và là một bất biến KHÁC: ca đọc đi qua
  // `chuanHoaDichPhatHanh` (luôn dựng mảng mới) nên nó xanh bất kể setter có sao
  // chép hay không — bỏ `[...]` ở cả hai chỗ ghi vẫn không có ca nào đỏ.
  it('setDichPhatHanh sao chép mảng — caller push vào mảng gốc không chạm CRDT', () => {
    const doc = new Y.Doc()
    upsertPageMeta(doc, meta('a', 0))
    const goc = ['a']
    setDichPhatHanh(doc, 'a', goc)
    goc.push('lau')
    expect(listPages(doc)[0].dichPhatHanh).toEqual(['a'])
  })

  it('upsertPageMeta sao chép mảng — caller push vào mảng gốc không chạm CRDT', () => {
    const doc = new Y.Doc()
    const goc = ['a']
    upsertPageMeta(doc, { ...meta('a', 0), dichPhatHanh: goc })
    goc.push('lau')
    expect(listPages(doc)[0].dichPhatHanh).toEqual(['a'])
  })

  it('setGhiChuPhatHanh ghi/xoá; chuỗi rỗng xoá; listPages đọc lại', () => {
    const doc = new Y.Doc()
    upsertPageMeta(doc, meta('a', 0))
    setGhiChuPhatHanh(doc, 'a', 'blog-a ✅ 02/09 10:12')
    expect(listPages(doc)[0].ghiChuPhatHanh).toBe('blog-a ✅ 02/09 10:12')
    setGhiChuPhatHanh(doc, 'a', '')
    expect(listPages(doc)[0].ghiChuPhatHanh).toBeUndefined()
    setGhiChuPhatHanh(doc, 'a', 'x')
    setGhiChuPhatHanh(doc, 'a', null)
    expect(listPages(doc)[0].ghiChuPhatHanh).toBeUndefined()
  })

  it('upsertPageMeta mang cả hai field; vắng mặt thì XOÁ (ghi toàn phần)', () => {
    const doc = new Y.Doc()
    upsertPageMeta(doc, { ...meta('a', 0), dichPhatHanh: ['a'], ghiChuPhatHanh: 'ghi' })
    expect(listPages(doc)[0].dichPhatHanh).toEqual(['a'])
    expect(listPages(doc)[0].ghiChuPhatHanh).toBe('ghi')
    upsertPageMeta(doc, meta('a', 0))
    expect(listPages(doc)[0].dichPhatHanh).toBeUndefined()
    expect(listPages(doc)[0].ghiChuPhatHanh).toBeUndefined()
  })

  it('gỡ trạng thái KHÔNG xoá dichPhatHanh (cùng bất biến với seo)', () => {
    const doc = new Y.Doc()
    upsertPageMeta(doc, meta('a', 0))
    setTrangThaiBai(doc, 'a', 'san_sang')
    setDichPhatHanh(doc, 'a', ['blog-a'])
    setTrangThaiBai(doc, 'a', null)
    expect(listPages(doc)[0].trangThaiBai).toBeUndefined()
    expect(listPages(doc)[0].dichPhatHanh).toEqual(['blog-a'])
  })
})

describe('tomTat', () => {
  it('setTomTat ghi/xoá; chuỗi rỗng xoá; listPages đọc lại đã chuẩn hoá', () => {
    const doc = new Y.Doc()
    upsertPageMeta(doc, meta('a', 0))
    setTomTat(doc, 'a', 'Trang nói về hàng rào sở hữu theo nhãn wiki.')
    expect(listPages(doc)[0].tomTat).toBe('Trang nói về hàng rào sở hữu theo nhãn wiki.')
    setTomTat(doc, 'a', '')
    expect(listPages(doc)[0].tomTat).toBeUndefined()
    setTomTat(doc, 'a', 'x')
    setTomTat(doc, 'a', null)
    expect(listPages(doc)[0].tomTat).toBeUndefined()
    // Đường đọc khoan dung: rác đã lọt vào Y.Map (bản app cũ, CRDT merge) vẫn
    // ra một dòng sạch — cùng vai `chuanHoaGhiChuPhatHanh` trong listPages.
    setTomTat(doc, 'a', '  hai\n\ndòng  ')
    expect(listPages(doc)[0].tomTat).toBe('hai dòng')
  })

  it('upsertPageMeta mang tomTat; vắng mặt thì XOÁ (ghi toàn phần); entry lạ không ném', () => {
    const doc = new Y.Doc()
    upsertPageMeta(doc, { ...meta('a', 0), tomTat: 'Một câu.' })
    expect(listPages(doc)[0].tomTat).toBe('Một câu.')
    upsertPageMeta(doc, meta('a', 0))
    expect(listPages(doc)[0].tomTat).toBeUndefined()
    expect(() => setTomTat(doc, 'khong-co', 'x')).not.toThrow()
  })
})

describe('videoId — id YouTube của trang lồng tiếng', () => {
  it('upsertPageMeta mang videoId; vắng mặt thì XOÁ (ghi toàn phần)', () => {
    const doc = new Y.Doc()
    upsertPageMeta(doc, { ...meta('a', 0), videoId: 'dQw4w9WgXcQ' })
    expect(listPages(doc)[0].videoId).toBe('dQw4w9WgXcQ')
    upsertPageMeta(doc, meta('a', 0))
    expect(listPages(doc)[0].videoId).toBeUndefined()
  })

  it.each(['abc', 42, 'dQw4w9WgXcQx', '', 'dQw4w9WgXc/', 'dQw4w9WgXc ', 'dQw4w9WgXcQ\n', null, ['dQw4w9WgXcQ']])('videoId hỏng bị bỏ: %j', (x) => {
    const doc = new Y.Doc()
    upsertPageMeta(doc, meta('a', 0))
    doc.transact(() => {
      doc.getMap<Y.Map<unknown>>('pages').get('a')!.set('videoId', x)
    })
    expect(listPages(doc)[0].videoId).toBeUndefined()
  })
})

describe('lienKet — chỉ mục liên kết dẫn xuất', () => {
  const metaMeta = (id: string, them: Partial<PageMeta> = {}) => ({
    id, title: id, order: 0, createdAt: '2026-09-05T00:00:00.000Z', ...them,
  })

  it('setLienKet ghi mảng SAO CHÉP; [] xoá field; entry không có → im lặng', () => {
    const doc = new Y.Doc()
    upsertPageMeta(doc, metaMeta('a'))
    const ids = ['b', 'c']
    setLienKet(doc, 'a', ids)
    ids.push('rác')
    expect(listPages(doc)[0].lienKet).toEqual(['b', 'c'])
    setLienKet(doc, 'a', [])
    expect(listPages(doc)[0].lienKet).toBeUndefined()
    expect(() => setLienKet(doc, 'khong-co', ['x'])).not.toThrow()
  })

  it('listPages đọc khoan dung: mục rỗng/sai kiểu bị bỏ, không ném', () => {
    const doc = new Y.Doc()
    upsertPageMeta(doc, metaMeta('a'))
    doc.getMap<Y.Map<unknown>>('pages').get('a')!.set('lienKet', ['b', '', 7, 'b'])
    expect(listPages(doc)[0].lienKet).toEqual(['b'])
  })

  it('upsertPageMeta mang lienKet (đường nhập), vắng mặt thì xoá', () => {
    const doc = new Y.Doc()
    upsertPageMeta(doc, metaMeta('a', { lienKet: ['b'] }))
    expect(listPages(doc)[0].lienKet).toEqual(['b'])
    upsertPageMeta(doc, metaMeta('a'))
    expect(listPages(doc)[0].lienKet).toBeUndefined()
  })

  it('backlinksCua: trang sống có lienKet chứa id, giữ thứ tự, bỏ trang xoá mềm', () => {
    const pages: PageMeta[] = [
      metaMeta('a', { lienKet: ['x'] }),
      metaMeta('b', { lienKet: ['y'] }),
      metaMeta('c', { lienKet: ['x', 'y'], deletedAt: '2026-09-05T00:00:00.000Z' }),
      metaMeta('d', { lienKet: ['x'] }),
    ]
    expect(backlinksCua(pages, 'x').map((p) => p.id)).toEqual(['a', 'd'])
    expect(backlinksCua(pages, 'z')).toEqual([])
  })

  // Một trang có `@trang` trỏ chính nó thì tự hiện
  // trong mục "Được nhắc tới ở" của chính mình, vô nghĩa với người đọc. Lọc ở
  // tầng HIỂN THỊ thôi: `lienKet` vẫn giữ nguyên id của chính trang đó (nó là
  // sự thật về nội dung, và server/agent còn đọc trường này).
  it('backlinksCua: bỏ chính trang đó khi nó tự trỏ mình; dữ liệu lienKet không đổi', () => {
    const pages: PageMeta[] = [
      metaMeta('x', { lienKet: ['x', 'y'] }),
      metaMeta('a', { lienKet: ['x'] }),
    ]
    expect(backlinksCua(pages, 'x').map((p) => p.id)).toEqual(['a'])
    expect(pages[0].lienKet).toEqual(['x', 'y'])
  })
})

describe('nhan — nhãn trang', () => {
  it('setNhan ghi mảng thuần, listPages đọc lại; null và [] đều xoá field', () => {
    const doc = new Y.Doc()
    upsertPageMeta(doc, meta('a', 0))
    setNhan(doc, 'a', ['Kế hoạch', 'Blog'])
    expect(listPages(doc)[0].nhan).toEqual(['Kế hoạch', 'Blog'])
    setNhan(doc, 'a', [])
    expect(listPages(doc)[0].nhan).toBeUndefined()
    setNhan(doc, 'a', ['x'])
    setNhan(doc, 'a', null)
    expect(listPages(doc)[0].nhan).toBeUndefined()
    setNhan(doc, 'khong-co', ['a'])
    expect(listPages(doc)).toHaveLength(1)
  })

  it('setNhan chuẩn hoá từng mục và gộp trùng không phân biệt hoa/thường, giữ dạng viết đầu', () => {
    const doc = new Y.Doc()
    upsertPageMeta(doc, meta('a', 0))
    setNhan(doc, 'a', ['  Kế   hoạch ', 'kế hoạch', 'Blog'])
    expect(listPages(doc)[0].nhan).toEqual(['Kế hoạch', 'Blog'])
  })

  it('setNhan NÉM khi vượt trần, không ghi một phần', () => {
    const doc = new Y.Doc()
    upsertPageMeta(doc, meta('a', 0))
    setNhan(doc, 'a', ['cũ'])
    expect(() => setNhan(doc, 'a', Array.from({ length: 21 }, (_, i) => `n${i}`)))
      .toThrow('At most 20 tags per page.')
    expect(() => setNhan(doc, 'a', ['x'.repeat(41)])).toThrow('Each tag can be at most 40 characters.')
    expect(() => setNhan(doc, 'a', ['a', '  '])).toThrow('A tag cannot be empty.')
    expect(listPages(doc)[0].nhan).toEqual(['cũ'])
  })

  it('listPages đọc khoan dung: mục hỏng trong CRDT bị bỏ, toàn hỏng → vắng mặt', () => {
    const doc = new Y.Doc()
    upsertPageMeta(doc, meta('a', 0))
    doc.getMap<Y.Map<unknown>>('pages').get('a')!.set('nhan', ['ok', '', 7, 'OK'])
    expect(listPages(doc)[0].nhan).toEqual(['ok'])
    doc.getMap<Y.Map<unknown>>('pages').get('a')!.set('nhan', 'khong-phai-mang')
    expect(listPages(doc)[0].nhan).toBeUndefined()
  })

  it('listPages trả MẢNG MỚI; setNhan và upsertPageMeta sao chép mảng', () => {
    const doc = new Y.Doc()
    const goc = ['a']
    upsertPageMeta(doc, { ...meta('a', 0), nhan: goc })
    goc.push('lậu')
    expect(listPages(doc)[0].nhan).toEqual(['a'])
    const ra = listPages(doc)[0].nhan!
    ra.push('lậu')
    expect(listPages(doc)[0].nhan).toEqual(['a'])
    const goc2 = ['b']
    setNhan(doc, 'a', goc2)
    goc2.push('lậu')
    expect(listPages(doc)[0].nhan).toEqual(['b'])
  })

  it('upsertPageMeta mang nhan; vắng mặt thì XOÁ (ghi toàn phần); nhãn không kế thừa xuống trang con', () => {
    const doc = new Y.Doc()
    upsertPageMeta(doc, { ...meta('a', 0), nhan: ['Kế hoạch'] })
    upsertPageMeta(doc, { ...meta('con', 1), parentId: 'a' })
    const ds = listPages(doc)
    expect(ds.find((p) => p.id === 'a')!.nhan).toEqual(['Kế hoạch'])
    expect(ds.find((p) => p.id === 'con')!.nhan).toBeUndefined()
    upsertPageMeta(doc, meta('a', 0))
    expect(listPages(doc).find((p) => p.id === 'a')!.nhan).toBeUndefined()
  })

  it('xoá mềm rồi khôi phục KHÔNG mất nhãn', () => {
    const doc = new Y.Doc()
    upsertPageMeta(doc, meta('a', 0))
    setNhan(doc, 'a', ['Blog'])
    softDeletePageTree(doc, 'a', '2026-09-06T00:00:00.000Z')
    restorePageTree(doc, 'a')
    expect(listPages(doc)[0].nhan).toEqual(['Blog'])
  })
})
