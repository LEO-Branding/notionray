import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import 'fake-indexeddb/auto'
vi.mock('@hocuspocus/provider', () => ({
  HocuspocusProviderWebsocket: class {
    on() {}
    destroy() {}
  },
  HocuspocusProvider: class {
    attach() {}
    destroy() {}
  },
}))
import * as Y from 'yjs'
import {
  blocksPlainText, buildExportState, importIntoWorkspace, readPageBlocks,
  trichDoanCuaTrang, xayLaiChiMucLienKet,
} from './exportImport'
import { listPages, upsertPageMeta, listCategories, createCategory, setCauHinhCot } from './workspace'
import { timLienKetTrongFragment } from './lienKet'
import { resetConnectionForTest } from './connection'
import { openDoc } from './docManager'
import * as docManagerModule from './docManager'
import { blocksIntoFragment } from './conversion'
import { CURRENT_VERSION, parseImportedState, type AppState } from '../persistence/storage'
import type { Block } from '../models/types'
import { serializeQuestion, EMPTY_QUESTION } from '../blocknote/blocks/form/formModel'
import { parseCauHinhCot } from '../blocknote/cot/cotModel'
import { parseSeoBai, kiemTraSeoBai, TRAN_SEO_TITLE, TRAN_GHI_CHU_PHAT_HANH, type SeoBai } from './baiBlog'
import { TRAN_TOM_TAT } from './tomTat'

beforeEach(() => {
  localStorage.clear()
  resetConnectionForTest()
})

const paragraph = (text: string): Block =>
  ({
    id: crypto.randomUUID(),
    type: 'paragraph',
    props: {},
    content: [{ type: 'text', text, styles: {} }],
    children: [],
  }) as unknown as Block

describe('exportImport', () => {
  it('blocksPlainText gom text kể cả children', () => {
    const b = paragraph('cha') as unknown as { children: Block[] }
    b.children = [paragraph('con')]
    expect(blocksPlainText([b as unknown as Block])).toBe('cha\ncon')
  })

  it('import rồi export round-trip: đủ trang, đủ text, id được cấp mới', async () => {
    const ws = new Y.Doc()
    const input: AppState = {
      version: CURRENT_VERSION,
      pages: [
        { id: 'cu-1', title: 'Trang một', blocks: [paragraph('nội dung một')] },
        { id: 'cu-2', title: 'Trang hai', blocks: [paragraph('nội dung hai')] },
      ] as never,
      activePageId: 'cu-1',
    }
    const result = await importIntoWorkspace(ws, input)
    expect(result.count).toBe(2)
    const metas = listPages(ws)
    expect(metas.map((m) => m.title)).toEqual(['Trang một', 'Trang hai'])
    expect(metas.some((m) => m.id === 'cu-1')).toBe(false) // id mới
    // pageIds ĐÚNG THỨ TỰ input, khớp id thật đã cấp cho từng trang (App dùng pageIds[0] để tự chọn trang vừa nhập làm active).
    expect(result.pageIds).toHaveLength(2)
    expect(result.pageIds).toEqual(metas.map((m) => m.id))
    const blocks = await readPageBlocks(metas[0].id)
    expect(blocksPlainText(blocks)).toContain('nội dung một')
    const out = await buildExportState(ws)
    expect(out.version).toBe(CURRENT_VERSION)
    expect(out.pages).toHaveLength(2)
  })

  // Xuất/nhập JSON phải mang cả cây trang + icon, không chỉ id/title/blocks —
  // nếu không thì nhập lại một bản backup là toàn bộ cây trang bị làm phẳng + mất icon, âm
  // thầm, đúng lúc người dùng cần backup nhất (đổi máy, khôi phục sự cố).
  it('export/import giữ cây trang + icon — parentId được remap sang id mới', async () => {
    const ws = new Y.Doc()
    upsertPageMeta(ws, { id: 'r', title: 'Cha', order: 0, createdAt: '2026-08-01T00:00:00Z', icon: '📚' })
    upsertPageMeta(ws, { id: 'c', title: 'Con', order: 0, createdAt: '2026-08-01T00:00:01Z', parentId: 'r' })
    const out = await buildExportState(ws)
    const outById = new Map(out.pages.map((p) => [p.id, p]))
    expect(outById.get('r')?.icon).toBe('📚')
    expect(outById.get('c')?.parentId).toBe('r')

    const ws2 = new Y.Doc()
    await importIntoWorkspace(ws2, out)
    const metas = listPages(ws2)
    const rNew = metas.find((m) => m.title === 'Cha')
    const cNew = metas.find((m) => m.title === 'Con')
    expect(rNew?.icon).toBe('📚')
    expect(cNew?.parentId).toBe(rNew?.id) // id luôn cấp mới nên parentId phải remap theo
  })

  it('import: parentId trỏ trang không có trong file → trang về gốc', async () => {
    const ws = new Y.Doc()
    const state: AppState = {
      version: CURRENT_VERSION,
      activePageId: null,
      pages: [{ id: 'c', title: 'Mồ côi', parentId: 'ngoai-file', blocks: [paragraph('x')] }] as never,
    }
    await importIntoWorkspace(ws, state)
    expect(listPages(ws)[0].parentId).toBeUndefined()
  })

  it('buildExportState BỎ QUA trang đã vào thùng rác — nhập lại không hồi sinh trang đã xoá', async () => {
    const ws = new Y.Doc()
    upsertPageMeta(ws, { id: 'song', title: 'Trang sống', order: 0, createdAt: new Date().toISOString() })
    upsertPageMeta(ws, {
      id: 'rac',
      title: 'Trang trong thùng rác',
      order: 1,
      createdAt: new Date().toISOString(),
      deletedAt: new Date().toISOString(),
    })
    const out = await buildExportState(ws)
    expect(out.pages).toHaveLength(1)
    expect(out.pages[0]?.id).toBe('song')
  })

  it('export/import mang theo nhóm: category id cấp mới, categoryId của trang remap theo', async () => {
    const ws = new Y.Doc()
    const catId = createCategory(ws, 'Công việc')
    upsertPageMeta(ws, {
      id: 'r',
      title: 'Gốc có nhóm',
      order: 0,
      createdAt: '2026-08-05T00:00:00Z',
      categoryId: catId,
    })
    const out = await buildExportState(ws)
    expect(out.categories?.map((c) => c.name)).toEqual(['Công việc'])
    expect(out.pages.find((p) => p.title === 'Gốc có nhóm')?.categoryId).toBe(catId)

    const ws2 = new Y.Doc()
    await importIntoWorkspace(ws2, out)
    const cats2 = listCategories(ws2)
    expect(cats2.map((c) => c.name)).toEqual(['Công việc'])
    expect(cats2[0].id).not.toBe(catId) // id luôn cấp mới
    const imported = listPages(ws2).find((m) => m.title === 'Gốc có nhóm')
    expect(imported?.categoryId).toBe(cats2[0].id) // remap old→new, y hệt parentId
  })

  it('import: categoryId trỏ nhóm không có trong file → trang thành chưa phân loại', async () => {
    const ws = new Y.Doc()
    const state: AppState = {
      version: CURRENT_VERSION,
      pages: [{ id: 'p', title: 'Mồ côi nhóm', blocks: [paragraph('x')], categoryId: 'khong-co' }] as never,
      activePageId: null,
    }
    await importIntoWorkspace(ws, state)
    expect(listPages(ws)[0].categoryId).toBeUndefined()
    expect(listCategories(ws)).toEqual([])
  })

  it('nhập JSON remap CẢ pageId trong NỘI DUNG: lượt tự chữa sau đó không kéo chỉ mục về id đã chết', async () => {
    const ws = new Y.Doc()
    const state = {
      version: CURRENT_VERSION,
      pages: [
        { id: 'old-a', title: 'A', blocks: [
          { id: 'b1', type: 'paragraph', props: {}, children: [],
            content: [
              { type: 'text', text: 'xem ', styles: {} },
              { type: 'pageLink', props: { pageId: 'old-b' } },
            ] },
        ] },
        { id: 'old-b', title: 'B', blocks: [] },
      ],
    } as unknown as AppState
    const { pageIds } = await importIntoWorkspace(ws, state)
    const [newA, newB] = pageIds
    // NỘI DUNG là nguồn chân lý của `lienKet`. Nếu fragment còn mang `old-b`
    // thì lượt tự chữa ĐẦU TIÊN (mở trang → useCapNhatLienKet, hoặc bấm "Xây
    // lại chỉ mục") quét ra `old-b`, thấy lệch với chỉ mục đã remap đúng rồi
    // GHI ĐÈ bằng id đã chết — im lặng; và sau lượt đó nội dung với meta lại
    // khớp nhau nên không còn gì phát hiện ra được nữa.
    const h = openDoc(`page:${newA}`)
    await h.whenLoaded
    const quetLai = timLienKetTrongFragment(h.doc.getXmlFragment('document-store'))
    h.release()
    expect(quetLai).toEqual([newB])
    // Quét lại y hệt hook: không lệch nên không có gì bị ghi đè.
    expect(listPages(ws).find((p) => p.id === newA)?.lienKet).toEqual(quetLai)
    // Đoạn trích backlink cũng phải so đúng không gian id (nếu không, panel
    // liệt kê đúng nguồn nhưng phần trích dẫn trống trơn, trông như "không có
    // đoạn nào nhắc tới" chứ không phải lỗi).
    expect(await trichDoanCuaTrang(newA, newB)).toEqual(['xem '])
  })

  it('importIntoWorkspace tính lienKet từ nội dung nhập và remap old→new; id ngoài file GIỮ NGUYÊN; giữ self-link', async () => {
    const ws = new Y.Doc()
    const state = {
      version: CURRENT_VERSION,
      pages: [
        { id: 'old-a', title: 'A', blocks: [
          { id: 'b1', type: 'paragraph', props: {}, children: [],
            content: [
              { type: 'pageLink', props: { pageId: 'old-b' } },
              { type: 'pageLink', props: { pageId: 'old-a' } },
              { type: 'pageLink', props: { pageId: 'ngoai-file' } },
            ] },
        ] },
        { id: 'old-b', title: 'B', blocks: [] },
      ],
    } as unknown as AppState
    const { pageIds } = await importIntoWorkspace(ws, state)
    const [newA, newB] = pageIds
    // lienKet giữ thứ tự xuất hiện: B rồi A (self-link) rồi id ngoài bản xuất.
    // `ngoai-file` KHÔNG bị lọc: chỉ mục là dẫn xuất trung thực từ nội dung, mà
    // nội dung vẫn giữ nguyên id đó (không có trang mới nào để trỏ tới). Lọc ở
    // đây thì lượt tự chữa đầu tiên quét ra nó và thêm lại — hai đường ghi lệch
    // nhau. Id chết vô hại: `backlinksCua` và route `/backlinks` chỉ soi trang sống.
    expect(listPages(ws).find((p) => p.id === newA)?.lienKet).toEqual([newB, newA, 'ngoai-file'])
    expect(listPages(ws).find((p) => p.id === newB)?.lienKet).toBeUndefined()
  })

  it('import bản cũ không có categories vẫn hợp lệ: không tạo nhóm nào', async () => {
    const ws = new Y.Doc()
    const state: AppState = {
      version: CURRENT_VERSION,
      pages: [{ id: 'p', title: 'Bản cũ', blocks: [paragraph('x')] }] as never,
      activePageId: null,
    }
    await importIntoWorkspace(ws, state)
    expect(listPages(ws)[0].categoryId).toBeUndefined()
    expect(listCategories(ws)).toEqual([])
  })
})

// `buildExportState` phải mang hai field này theo, nếu không xuất JSON rồi
// nhập lại làm MẤT kiểu trình bày — im lặng, đúng lúc người dùng cần backup nhất.
describe('xuất/nhập giữ kiểu trình bày', () => {
  it('buildExportState xuất layout + accent của trang', async () => {
    const ws = new Y.Doc()
    upsertPageMeta(ws, {
      id: 'p1',
      title: 'Đặc tả',
      order: 0,
      createdAt: '2026-08-16T00:00:00.000Z',
      layout: 'doc',
      accent: '#067647',
    })

    const out = await buildExportState(ws)

    expect(out.pages[0].layout).toBe('doc')
    expect(out.pages[0].accent).toBe('#067647')
  })

  it('nhập lại khôi phục layout + accent, không làm trang thành kiểu ghi chú', async () => {
    const ws = new Y.Doc()
    upsertPageMeta(ws, {
      id: 'p1',
      title: 'Đặc tả',
      order: 0,
      createdAt: '2026-08-16T00:00:00.000Z',
      layout: 'doc',
      accent: '#067647',
    })
    const out = await buildExportState(ws)

    const ws2 = new Y.Doc()
    await importIntoWorkspace(ws2, out)

    const meta = listPages(ws2)[0]
    expect(meta.layout).toBe('doc')
    expect(meta.accent).toBe('#067647')
  })

  it('trang kiểu ghi chú không mọc thêm field nào trong bản xuất', async () => {
    // Bản xuất của trang chưa từng bật kiểu tài liệu phải giống HỆT trước đây:
    // thêm `layout: undefined`/`accent: null` vào JSON là đổi định dạng file
    // backup mà không ai được lợi gì.
    const ws = new Y.Doc()
    upsertPageMeta(ws, { id: 'p1', title: 'Ghi chú', order: 0, createdAt: '2026-08-16T00:00:00.000Z' })

    const out = await buildExportState(ws)

    expect('layout' in out.pages[0]).toBe(false)
    expect('accent' in out.pages[0]).toBe(false)
  })
})

// Cùng lỗ MẤT DỮ LIỆU với layout/accent (describe ngay trên): buildExportState
// và importIntoWorkspace không mang cauHinhCot theo thì xuất JSON rồi nhập lại
// một trang có luật tô màu là mất sạch luật, không một dấu hiệu nào.
describe('xuất/nhập giữ luật tô màu', () => {
  const luat = {
    cot: 'Hạn',
    phep: 'truocHomNay' as const,
    giaTri: '',
    giaTri2: '',
    mau: '#d92d20',
    to: 'nen' as const,
  }

  it('buildExportState xuất cauHinhCot của trang', async () => {
    const ws = new Y.Doc()
    upsertPageMeta(ws, { id: 'p1', title: 'Đặc tả', order: 0, createdAt: '2026-08-16T00:00:00.000Z' })
    setCauHinhCot(ws, 'p1', { luat: [luat], luaChon: [] })

    const out = await buildExportState(ws)

    expect(parseCauHinhCot(out.pages[0].cauHinhCot).luat).toHaveLength(1)
  })

  it('nhập lại khôi phục luật tô màu', async () => {
    const ws = new Y.Doc()
    upsertPageMeta(ws, { id: 'p1', title: 'Đặc tả', order: 0, createdAt: '2026-08-16T00:00:00.000Z' })
    setCauHinhCot(ws, 'p1', { luat: [luat], luaChon: [] })
    const out = await buildExportState(ws)

    const ws2 = new Y.Doc()
    await importIntoWorkspace(ws2, out)

    const meta = listPages(ws2)[0]
    expect(parseCauHinhCot(meta.cauHinhCot).luat).toHaveLength(1)
  })

  it('trang không có luật không mọc thêm field cauHinhCot trong bản xuất', async () => {
    const ws = new Y.Doc()
    upsertPageMeta(ws, { id: 'p1', title: 'Ghi chú', order: 0, createdAt: '2026-08-16T00:00:00.000Z' })

    const out = await buildExportState(ws)

    expect('cauHinhCot' in out.pages[0]).toBe(false)
  })

  // Vòng ĐỦ qua file JSON thật: buildExportState → JSON.stringify (đúng việc
  // exportStateAsJson làm với AppState) → parseImportedState (đường DUY NHẤT
  // dữ liệu từ file ngoài đi vào app, chạy qua migratePage) → importIntoWorkspace.
  // Hai test round-trip ở trên đi TẮT qua parseImportedState (đưa thẳng `out`
  // vào importIntoWorkspace) nên không bắt được nếu migratePage (storage.ts)
  // làm rớt cauHinhCot dọc đường — ca này bắt đúng chỗ đó. `toEqual` so cả
  // object (không chỉ độ dài mảng) để không mù với `giaTri`/`giaTri2`/`to` bị
  // đánh rơi dọc đường.
  it('vòng đủ qua file JSON thật (kể cả migratePage) vẫn giữ luật', async () => {
    const ws = new Y.Doc()
    upsertPageMeta(ws, { id: 'p1', title: 'Đặc tả', order: 0, createdAt: '2026-08-16T00:00:00.000Z' })
    setCauHinhCot(ws, 'p1', { luat: [luat], luaChon: [] })
    const out = await buildExportState(ws)
    const json = JSON.stringify(out)

    const parsed = parseImportedState(json)
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return

    const ws2 = new Y.Doc()
    await importIntoWorkspace(ws2, parsed.state)

    const meta = listPages(ws2)[0]
    expect(parseCauHinhCot(meta.cauHinhCot).luat).toEqual([luat])
  })

  // `luaChon` không được canh bởi bất kỳ ca nào ở trên (toàn bộ đều truyền
  // `luaChon: []` và chỉ đọc `.luat`) — một `normalizeImportedCauHinhCot`
  // "tối ưu" thành chỉ giữ `{luat}`, hoặc `docLuaChon` hỏng, sẽ lọt qua hết mà
  // vẫn xanh. Ca này khoá riêng `luaChon` qua đúng vòng đủ (kể cả migratePage).
  it('vòng đủ qua file JSON thật vẫn giữ luaChon', async () => {
    const luaChonMau = { cot: 'Trạng thái', luaChon: ['Đang làm', 'Xong'] }
    const ws = new Y.Doc()
    upsertPageMeta(ws, { id: 'p1', title: 'Đặc tả', order: 0, createdAt: '2026-08-16T00:00:00.000Z' })
    setCauHinhCot(ws, 'p1', { luat: [], luaChon: [luaChonMau] })
    const out = await buildExportState(ws)
    const json = JSON.stringify(out)

    const parsed = parseImportedState(json)
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return

    const ws2 = new Y.Doc()
    await importIntoWorkspace(ws2, parsed.state)

    const meta = listPages(ws2)[0]
    expect(parseCauHinhCot(meta.cauHinhCot).luaChon).toEqual([luaChonMau])
  })
})

// Cùng lỗ MẤT DỮ LIỆU với layout/accent/cauHinhCot (hai describe ngay trên):
// buildExportState và importIntoWorkspace chưa mang trangThaiBai + seo theo,
// nên xuất JSON rồi nhập lại một trang đã vào luồng blog là mất sạch trạng
// thái + khối SEO, không một dấu hiệu nào.
describe('xuất/nhập giữ trangThaiBai + seo', () => {
  const seo: SeoBai = { title: 'Bài', tags: ['a'] }

  it('buildExportState xuất trangThaiBai + seo (seo dạng chuỗi JSON)', async () => {
    const ws = new Y.Doc()
    upsertPageMeta(ws, {
      id: 'p1',
      title: 'Đặc tả',
      order: 0,
      createdAt: '2026-08-31T00:00:00.000Z',
      trangThaiBai: 'dang_viet',
      seo,
    })

    const out = await buildExportState(ws)

    expect(out.pages[0].trangThaiBai).toBe('dang_viet')
    expect(parseSeoBai(out.pages[0].seo)).toEqual(seo)
  })

  it('nhập lại khôi phục trangThaiBai + seo', async () => {
    const ws = new Y.Doc()
    upsertPageMeta(ws, {
      id: 'p1',
      title: 'Đặc tả',
      order: 0,
      createdAt: '2026-08-31T00:00:00.000Z',
      trangThaiBai: 'dang_viet',
      seo,
    })
    const out = await buildExportState(ws)

    const ws2 = new Y.Doc()
    await importIntoWorkspace(ws2, out)

    const meta = listPages(ws2)[0]
    expect(meta.trangThaiBai).toBe('dang_viet')
    expect(meta.seo).toEqual(seo)
  })

  it('trang ngoài luồng blog không mọc thêm field nào trong bản xuất', async () => {
    const ws = new Y.Doc()
    upsertPageMeta(ws, { id: 'p1', title: 'Ghi chú', order: 0, createdAt: '2026-08-31T00:00:00.000Z' })

    const out = await buildExportState(ws)

    expect('trangThaiBai' in out.pages[0]).toBe(false)
    expect('seo' in out.pages[0]).toBe(false)
  })

  // Vòng ĐỦ qua file JSON thật (kể cả migratePage) — cùng lý do describe
  // cauHinhCot ngay trên: hai test round-trip phía trên đi TẮT qua
  // parseImportedState nên không bắt được nếu migratePage làm rớt hai field
  // này dọc đường.
  it('vòng đủ qua file JSON thật (kể cả migratePage) vẫn giữ trangThaiBai + seo', async () => {
    const ws = new Y.Doc()
    upsertPageMeta(ws, {
      id: 'p1',
      title: 'Đặc tả',
      order: 0,
      createdAt: '2026-08-31T00:00:00.000Z',
      trangThaiBai: 'dang_viet',
      seo,
    })
    const out = await buildExportState(ws)
    const json = JSON.stringify(out)

    const parsed = parseImportedState(json)
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return

    const ws2 = new Y.Doc()
    await importIntoWorkspace(ws2, parsed.state)

    const meta = listPages(ws2)[0]
    expect(meta.trangThaiBai).toBe('dang_viet')
    expect(meta.seo).toEqual(seo)
  })

  it('nhánh rác trong file import: trangThaiBai lạ / seo chuỗi hỏng → field vắng mặt, không ném', async () => {
    const state: AppState = {
      version: CURRENT_VERSION,
      activePageId: null,
      pages: [
        {
          id: 'p1',
          title: 'Rác',
          blocks: [paragraph('x')],
          trangThaiBai: 'khong-hop-le',
          seo: '{oops',
        },
      ] as never,
    }

    const parsed = parseImportedState(JSON.stringify(state))
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return

    const ws = new Y.Doc()
    await expect(importIntoWorkspace(ws, parsed.state)).resolves.toBeDefined()

    const meta = listPages(ws)[0]
    expect(meta.trangThaiBai).toBeUndefined()
    expect(meta.seo).toBeUndefined()
  })

  // Biên NGOÀI→TRONG: một file backup chỉnh tay (hoặc bản xuất của bundle mang
  // trần khác) đưa vào giá trị quá khổ. `parseSeoBai` CỐ TÌNH không cắt, nên
  // nếu đường nhập không ép trần thì giá trị đó nằm im trong Y.Doc và khoá
  // cứng panel SEO — mọi lượt ghi sau đó bị `kiemTraSeoBai` chặn, kể cả khi
  // người dùng đang sửa một ô khác hẳn.
  it('nhập ép trần giá trị quá khổ — khối vào Y.Doc luôn ghi lại được', async () => {
    const state: AppState = {
      version: CURRENT_VERSION,
      activePageId: null,
      pages: [
        {
          id: 'p1',
          title: 'Từ file lạ',
          blocks: [paragraph('x')],
          seo: JSON.stringify({ title: 'x'.repeat(TRAN_SEO_TITLE + 25), tuKhoa: ['', 'ok'] }),
        },
      ] as never,
    }

    const ws = new Y.Doc()
    await importIntoWorkspace(ws, state)

    const meta = listPages(ws)[0]
    expect(meta.seo?.title).toHaveLength(TRAN_SEO_TITLE)
    expect(meta.seo?.tuKhoa).toEqual(['ok'])
    expect(kiemTraSeoBai(meta.seo ?? {})).toBeNull()
  })
})

describe('blocksPlainText đọc được chữ ngoài content', () => {
  it('đọc câu hỏi và đáp án của trường nhập', () => {
    const blocks = [
      {
        type: 'formQuestion',
        props: {
          data: serializeQuestion({
            ...EMPTY_QUESTION,
            prompt: 'Hạn chốt phương án',
            kind: 'date',
            answer: ['2026-08-20'],
          }),
        },
      },
    ] as unknown as Block[]
    const text = blocksPlainText(blocks)
    expect(text).toContain('Hạn chốt phương án')
    expect(text).toContain('20/08/2026')
  })

  it('đọc chữ trong ô bảng', () => {
    const blocks = [
      {
        type: 'table',
        content: {
          type: 'tableContent',
          rows: [
            { cells: [[{ type: 'text', text: 'Thiết kế CSDL' }], [{ type: 'text', text: '8' }]] },
          ],
        },
      },
    ] as unknown as Block[]
    expect(blocksPlainText(blocks)).toContain('Thiết kế CSDL')
  })

  it('ô công thức ra CHUỖI CÔNG THỨC, không ra kết quả', () => {
    // Kết quả công thức không được lưu ở đâu — nó là decoration tính lại mỗi
    // lần render. Khoá hành vi này để không ai tưởng là bỏ sót.
    const blocks = [
      {
        type: 'table',
        content: {
          type: 'tableContent',
          rows: [{ cells: [[{ type: 'text', text: '=SUM(A1:A2)' }]] }],
        },
      },
    ] as unknown as Block[]
    expect(blocksPlainText(blocks)).toContain('=SUM(A1:A2)')
  })

  it('ô bọc trong tableCell cũng đọc được', () => {
    const blocks = [
      {
        type: 'table',
        content: {
          type: 'tableContent',
          rows: [{ cells: [{ type: 'tableCell', content: [{ type: 'text', text: 'Trong ô' }] }] }],
        },
      },
    ] as unknown as Block[]
    expect(blocksPlainText(blocks)).toContain('Trong ô')
  })

  it('hàng bảng là null/undefined không làm ném — vẫn đọc được các hàng hợp lệ còn lại', () => {
    const blocks = [
      {
        type: 'table',
        content: {
          type: 'tableContent',
          rows: [null, { cells: [[{ type: 'text', text: 'Hàng hợp lệ' }]] }, undefined],
        },
      },
    ] as unknown as Block[]
    expect(() => blocksPlainText(blocks)).not.toThrow()
    expect(blocksPlainText(blocks)).toContain('Hàng hợp lệ')
  })

  it('mẩu inline lồng quá sâu không làm ném / tràn ngăn xếp', () => {
    // Dựng cấu trúc link-trong-link lồng rất sâu bằng vòng lặp — mô phỏng dữ
    // liệu rác từ file JSON người dùng tự tay chỉnh hoặc từ bản backup cũ.
    let sau: unknown = { type: 'text', text: 'Đáy' }
    for (let i = 0; i < 100_000; i++) {
      sau = { type: 'link', content: [sau] }
    }
    const blocks = [
      {
        type: 'paragraph',
        content: [sau],
      },
    ] as unknown as Block[]
    expect(() => blocksPlainText(blocks)).not.toThrow()
  })

  it('block con lồng quá sâu không làm ném / tràn ngăn xếp', () => {
    // Cùng lớp lỗi với inline lồng sâu, ở tầng block thay vì tầng inline —
    // dựng bằng vòng lặp, không gõ tay.
    let con: unknown = { type: 'paragraph', content: [{ type: 'text', text: 'Đáy' }], children: [] }
    for (let i = 0; i < 100_000; i++) {
      con = { type: 'paragraph', content: [], children: [con] }
    }
    const blocks = [con] as unknown as Block[]
    expect(() => blocksPlainText(blocks)).not.toThrow()
  })

  // Hai ca dưới canh một lỗi RẤT DỄ tái phát: ngưỡng chống lồng sâu chỉ được
  // phép đếm ĐỘ SÂU, không được đếm BỀ RỘNG. Viết `.map(inlineText)` thay vì
  // `.map((c) => inlineText(c))` là đủ để `Array.prototype.map` đẩy index vào
  // đúng vị trí tham số `doSau`, biến ngưỡng thành máy cắt chữ theo số thứ tự
  // mẩu. Không ném, không log — chỉ lặng lẽ mất chữ khỏi ô tìm kiếm.
  it('đoạn văn có RẤT NHIỀU mẩu inline phẳng vẫn đọc đủ chữ (bề rộng không phải độ sâu)', () => {
    const soMau = 150
    const blocks = [
      {
        type: 'paragraph',
        content: Array.from({ length: soMau }, () => ({ type: 'text', text: 'x' })),
      },
    ] as unknown as Block[]
    expect(blocksPlainText(blocks)).toContain('x'.repeat(soMau))
  })

  it('ô bảng có RẤT NHIỀU mẩu inline phẳng vẫn đọc đủ chữ', () => {
    const soMau = 150
    const blocks = [
      {
        type: 'table',
        content: {
          type: 'tableContent',
          rows: [{ cells: [Array.from({ length: soMau }, () => ({ type: 'text', text: 'y' }))] }],
        },
      },
    ] as unknown as Block[]
    expect(blocksPlainText(blocks)).toContain('y'.repeat(soMau))
  })
})

// Thêm field vào PageMeta mà chỉ sửa một chỗ là export → import
// mất dữ liệu im lặng. Bốn ca dưới khoá
// cả bốn chỗ của checklist trong comment buildExportState.
describe('xuất/nhập giữ dichPhatHanh + ghiChuPhatHanh', () => {
  const dich = ['blog-a', 'blog-b']

  it('buildExportState xuất cả hai field (mảng thuần + chuỗi)', async () => {
    const ws = new Y.Doc()
    upsertPageMeta(ws, {
      id: 'p1', title: 'Bài', order: 0, createdAt: '2026-09-02T00:00:00.000Z',
      trangThaiBai: 'dang_dang', dichPhatHanh: dich, ghiChuPhatHanh: 'blog-a ⏳ lượt 1/3',
    })
    const out = await buildExportState(ws)
    expect(out.pages[0].trangThaiBai).toBe('dang_dang')
    expect(out.pages[0].dichPhatHanh).toEqual(dich)
    expect(out.pages[0].ghiChuPhatHanh).toBe('blog-a ⏳ lượt 1/3')
  })

  it('nhập lại (trong bộ nhớ) khôi phục cả hai field', async () => {
    const ws = new Y.Doc()
    upsertPageMeta(ws, {
      id: 'p1', title: 'Bài', order: 0, createdAt: '2026-09-02T00:00:00.000Z',
      dichPhatHanh: dich, ghiChuPhatHanh: 'ghi',
    })
    const out = await buildExportState(ws)
    const ws2 = new Y.Doc()
    await importIntoWorkspace(ws2, out)
    const meta = listPages(ws2)[0]
    expect(meta.dichPhatHanh).toEqual(dich)
    expect(meta.ghiChuPhatHanh).toBe('ghi')
  })

  it('trang không có đích/ghi chú không mọc thêm field nào trong bản xuất', async () => {
    const ws = new Y.Doc()
    upsertPageMeta(ws, { id: 'p1', title: 'Thường', order: 0, createdAt: '2026-09-02T00:00:00.000Z' })
    const out = await buildExportState(ws)
    expect('dichPhatHanh' in out.pages[0]).toBe(false)
    expect('ghiChuPhatHanh' in out.pages[0]).toBe(false)
  })

  it('vòng đủ qua file JSON thật (kể cả migratePage) vẫn giữ cả hai field', async () => {
    const ws = new Y.Doc()
    upsertPageMeta(ws, {
      id: 'p1', title: 'Bài', order: 0, createdAt: '2026-09-02T00:00:00.000Z',
      dichPhatHanh: dich, ghiChuPhatHanh: 'ghi',
    })
    const out = await buildExportState(ws)
    const doc = parseImportedState(JSON.stringify(out))
    expect(doc.ok).toBe(true)
    if (!doc.ok) return
    const ws2 = new Y.Doc()
    await importIntoWorkspace(ws2, doc.state)
    const meta = listPages(ws2)[0]
    expect(meta.dichPhatHanh).toEqual(dich)
    expect(meta.ghiChuPhatHanh).toBe('ghi')
  })

  it('file nhập có mục đích hỏng / ghi chú quá trần → mục hỏng bị bỏ, ghi chú bị cắt, không ném', async () => {
    const doc = parseImportedState(JSON.stringify({
      version: CURRENT_VERSION,
      pages: [{
        id: 'p1', title: 'x', blocks: [],
        dichPhatHanh: ['ok', 'Hoa', 5], ghiChuPhatHanh: 'x'.repeat(TRAN_GHI_CHU_PHAT_HANH + 9),
      }],
    }))
    expect(doc.ok).toBe(true)
    if (!doc.ok) return
    const ws2 = new Y.Doc()
    await importIntoWorkspace(ws2, doc.state)
    const meta = listPages(ws2)[0]
    expect(meta.dichPhatHanh).toEqual(['ok'])
    expect(meta.ghiChuPhatHanh).toHaveLength(TRAN_GHI_CHU_PHAT_HANH)
  })
})

describe('xuất/nhập henDang + ngonNguGoc', () => {
  const co = { henDang: '2026-11-17T13:00:00Z', ngonNguGoc: 'en' as const }

  it('buildExportState xuất cả hai field; trang thường không mọc field', async () => {
    const ws = new Y.Doc()
    upsertPageMeta(ws, { id: 'p1', title: 'Post', order: 0, createdAt: '2026-11-11T00:00:00.000Z', ...co })
    upsertPageMeta(ws, { id: 'p2', title: 'Thường', order: 1, createdAt: '2026-11-11T00:00:00.000Z' })
    const out = await buildExportState(ws)
    expect(out.pages[0].henDang).toBe(co.henDang)
    expect(out.pages[0].ngonNguGoc).toBe('en')
    expect('henDang' in out.pages[1]).toBe(false)
    expect('ngonNguGoc' in out.pages[1]).toBe(false)
  })

  it('vòng đủ qua file JSON thật (kể cả migratePage): giữ ngonNguGoc, BỎ henDang', async () => {
    const ws = new Y.Doc()
    upsertPageMeta(ws, { id: 'p1', title: 'Post', order: 0, createdAt: '2026-11-11T00:00:00.000Z', ...co })
    const out = await buildExportState(ws)
    const doc = parseImportedState(JSON.stringify(out))
    expect(doc.ok).toBe(true)
    if (!doc.ok) return
    const ws2 = new Y.Doc()
    await importIntoWorkspace(ws2, doc.state)
    const meta = listPages(ws2)[0]
    expect(meta.ngonNguGoc).toBe('en')
    expect('henDang' in meta).toBe(false)
    expect('henDangLoi' in meta).toBe(false)
  })

  // Bản nhập là trang id MỚI, ledger của dispatcher theo id nên coi nó là bài mới:
  // mang `san_sang` sang là đăng trùng, và bỏ `henDang` mà giữ `san_sang` còn tệ
  // hơn (vắng `henDang` = đăng ngay).
  it.each([
    ['san_sang', 'dang_viet'],
    ['y_tuong', 'y_tuong'],
    ['dang_viet', 'dang_viet'],
    ['da_dang', 'da_dang'],
  ])('nhập trang %s → trangThaiBai %s', async (truoc: string, sau: string) => {
    const doc = parseImportedState(JSON.stringify({
      version: CURRENT_VERSION,
      pages: [{ id: 'p1', title: 'x', blocks: [], trangThaiBai: truoc, henDang: co.henDang }],
    }))
    expect(doc.ok).toBe(true)
    if (!doc.ok) return
    const ws2 = new Y.Doc()
    await importIntoWorkspace(ws2, doc.state)
    const meta = listPages(ws2)[0]
    expect(meta.trangThaiBai).toBe(sau)
    expect('henDang' in meta).toBe(false)
  })

  it('file nhập có henDang sai dạng / ngonNguGoc lạ → field vắng mặt, không ném', async () => {
    const doc = parseImportedState(JSON.stringify({
      version: CURRENT_VERSION,
      pages: [{ id: 'p1', title: 'x', blocks: [], henDang: 'tomorrow', ngonNguGoc: 'fr' }],
    }))
    expect(doc.ok).toBe(true)
    if (!doc.ok) return
    const ws2 = new Y.Doc()
    await importIntoWorkspace(ws2, doc.state)
    const meta = listPages(ws2)[0]
    expect(meta.henDang).toBeUndefined()
    expect(meta.ngonNguGoc).toBeUndefined()
  })
})

describe('xuất/nhập giữ tomTat — cùng bốn chỗ của checklist buildExportState', () => {
  it('buildExportState xuất tomTat; trang không có thì không mọc field', async () => {
    const ws = new Y.Doc()
    upsertPageMeta(ws, {
      id: 'p1', title: 'Wiki', order: 0, createdAt: '2026-09-09T00:00:00.000Z', tomTat: 'Một câu.',
    })
    upsertPageMeta(ws, { id: 'p2', title: 'Thường', order: 1, createdAt: '2026-09-09T00:00:00.000Z' })
    const out = await buildExportState(ws)
    expect(out.pages[0].tomTat).toBe('Một câu.')
    expect('tomTat' in out.pages[1]).toBe(false)
  })

  it('vòng đủ qua file JSON thật (kể cả migratePage) giữ tomTat', async () => {
    const ws = new Y.Doc()
    upsertPageMeta(ws, {
      id: 'p1', title: 'Wiki', order: 0, createdAt: '2026-09-09T00:00:00.000Z', tomTat: 'Một câu.',
    })
    const out = await buildExportState(ws)
    const doc = parseImportedState(JSON.stringify(out))
    expect(doc.ok).toBe(true)
    if (!doc.ok) return
    const ws2 = new Y.Doc()
    await importIntoWorkspace(ws2, doc.state)
    expect(listPages(ws2)[0].tomTat).toBe('Một câu.')
  })

  it('file nhập có tomTat quá trần / nhiều dòng → cắt và gộp, không ném', async () => {
    const doc = parseImportedState(JSON.stringify({
      version: CURRENT_VERSION,
      pages: [
        { id: 'p1', title: 'x', blocks: [], tomTat: 'x'.repeat(TRAN_TOM_TAT + 9) },
        { id: 'p2', title: 'y', blocks: [], tomTat: 'hai\n\ndòng' },
      ],
    }))
    expect(doc.ok).toBe(true)
    if (!doc.ok) return
    const ws2 = new Y.Doc()
    await importIntoWorkspace(ws2, doc.state)
    const [p1, p2] = listPages(ws2)
    expect(p1.tomTat).toHaveLength(TRAN_TOM_TAT)
    expect(p2.tomTat).toBe('hai dòng')
  })
})

describe('chỉ mục liên kết qua đường đọc doc', () => {
  const chu = (text: string) => ({ type: 'text', text, styles: {} })
  const link = (pageId: string) => ({ type: 'pageLink', props: { pageId } })
  async function ghiTrang(id: string, content: unknown[]) {
    const h = openDoc(`page:${id}`)
    await h.whenLoaded
    blocksIntoFragment(
      [{ id: 'b1', type: 'paragraph', props: {}, content, children: [] }] as unknown as Block[],
      h.doc.getXmlFragment('document-store'),
    )
    return h
  }

  afterEach(() => {
    // Ca soLoi bên dưới spy openDoc có chủ đích — phục hồi ngay sau MỖI test
    // trong describe này để không rò sang describe khác dù assertion có ném
    // giữa chừng (afterEach vẫn chạy dù it throw).
    vi.restoreAllMocks()
  })

  it('trichDoanCuaTrang trả đoạn có @trang trỏ pageId', async () => {
    const h = await ghiTrang('nguon-1', [chu('Nhắc '), link('dich')])
    // `trichDoanCoLink` (xem lienKet.test.ts) KHÔNG trim — giữ nguyên
    // khoảng trắng thô của mẩu inline, nên đoạn trích giữ dấu cách sau "Nhắc ".
    expect(await trichDoanCuaTrang('nguon-1', 'dich')).toEqual(['Nhắc '])
    h.release()
  })

  it('xayLaiChiMucLienKet ghi lienKet cho trang lệch, bỏ qua trang đã khớp, đếm đúng', async () => {
    const ws = new Y.Doc()
    upsertPageMeta(ws, { id: 'a', title: 'A', order: 0, createdAt: 'x' })
    upsertPageMeta(ws, { id: 'b', title: 'B', order: 1, createdAt: 'x', lienKet: ['a'] })
    upsertPageMeta(ws, { id: 'c', title: 'C', order: 2, createdAt: 'x', deletedAt: 'x' })
    const ha = await ghiTrang('a', [link('b')])
    const hb = await ghiTrang('b', [link('a')])
    const kq = await xayLaiChiMucLienKet(ws)
    expect(kq).toEqual({ soTrang: 2, soDoi: 1, soLoi: 0 })
    expect(listPages(ws).find((p) => p.id === 'a')?.lienKet).toEqual(['b'])
    ha.release(); hb.release()
  })

  it('xayLaiChiMucLienKet: trang lỗi sync không sập cả lượt — soLoi tăng đúng, trang sau vẫn được quét, handle vẫn release', async () => {
    const ws = new Y.Doc()
    upsertPageMeta(ws, { id: 'p1', title: 'P1', order: 0, createdAt: 'x' })
    // p2 nằm GIỮA p1 và p3, sẽ lỗi khi mở doc — chọn vị trí giữa để chứng
    // minh trang SAU nó (p3) vẫn được quét tiếp, không phải sweep dừng ngang.
    upsertPageMeta(ws, { id: 'p2', title: 'P2', order: 1, createdAt: 'x' })
    upsertPageMeta(ws, { id: 'p3', title: 'P3', order: 2, createdAt: 'x' })
    const h1 = await ghiTrang('p1', [link('p3')])
    const h3 = await ghiTrang('p3', [link('p1')])

    const releaseLoiSpy = vi.fn()
    const openDocGoc = docManagerModule.openDoc
    vi.spyOn(docManagerModule, 'openDoc').mockImplementation((name: string) => {
      if (name === 'page:p2') {
        // Giả lập lỗi sync: whenLoaded reject trước khi tới waitProviderSynced
        // — đúng nhánh catch của xayLaiChiMucLienKet, không phải nhánh happy path.
        return {
          name,
          doc: new Y.Doc(),
          provider: null,
          whenLoaded: Promise.reject(new Error('giả lập lỗi sync')),
          release: releaseLoiSpy,
        }
      }
      return openDocGoc(name)
    })

    const kq = await xayLaiChiMucLienKet(ws)

    // (a) soLoi tăng đúng — 3 trang sống, p2 lỗi, 2 trang còn lại lệch chỉ mục
    expect(kq).toEqual({ soTrang: 3, soDoi: 2, soLoi: 1 })
    // (b) trang SAU trang lỗi (p3) vẫn được quét — không abort cả sweep
    expect(listPages(ws).find((p) => p.id === 'p1')?.lienKet).toEqual(['p3'])
    expect(listPages(ws).find((p) => p.id === 'p3')?.lienKet).toEqual(['p1'])
    // p2 lỗi nên không có gì được ghi cho nó
    expect(listPages(ws).find((p) => p.id === 'p2')?.lienKet).toBeUndefined()
    // (c) handle của trang lỗi vẫn được release đúng một lần (finally chạy)
    expect(releaseLoiSpy).toHaveBeenCalledTimes(1)

    h1.release(); h3.release()
  })

  // CÙNG LỚP LỖI với guard fragment rỗng ở
  // `useCapNhatLienKet` (hooks.ts), nhưng trên đường NGUY HIỂM HƠN: nút "Xây
  // lại chỉ mục liên kết" quét MỌI trang sống, kể cả trang máy này chưa từng
  // mở (doc IndexedDB rỗng). `waitProviderSynced` trả `true` NGAY khi
  // `provider === null` (tắt đồng bộ, hoặc key bị thu hồi), nên không có gì
  // chặn: `moi = []` → lệch với `lienKet` đã lưu → XOÁ SẠCH field của mọi
  // trang, `soLoi` vẫn 0 và toast báo thành công.
  it('xayLaiChiMucLienKet: trang có doc RỖNG (chưa nạp được) đếm vào soLoi, KHÔNG xoá lienKet đã lưu', async () => {
    const ws = new Y.Doc()
    upsertPageMeta(ws, { id: 'rong', title: 'Rỗng', order: 0, createdAt: 'x', lienKet: ['x'] })
    upsertPageMeta(ws, { id: 'day', title: 'Đầy', order: 1, createdAt: 'x' })
    // `rong` KHÔNG được ghi nội dung — mô phỏng trang chưa từng mở trên máy này.
    const hd = await ghiTrang('day', [link('rong')])

    const kq = await xayLaiChiMucLienKet(ws)

    expect(kq).toEqual({ soTrang: 2, soDoi: 1, soLoi: 1 })
    expect(listPages(ws).find((p) => p.id === 'rong')?.lienKet).toEqual(['x'])
    // Trang có nội dung thật vẫn được cập nhật — lỗi một trang không chặn trang khác.
    expect(listPages(ws).find((p) => p.id === 'day')?.lienKet).toEqual(['rong'])

    hd.release()
  })
})

describe('xuất/nhập giữ nhan', () => {
  const nhan = ['Kế hoạch', 'Blog']

  it('buildExportState xuất nhan dạng mảng thuần', async () => {
    const ws = new Y.Doc()
    upsertPageMeta(ws, { id: 'p1', title: 'Bài', order: 0, createdAt: '2026-09-06T00:00:00.000Z', nhan })
    const out = await buildExportState(ws)
    expect(out.pages[0].nhan).toEqual(nhan)
  })

  it('nhập lại (trong bộ nhớ) khôi phục nhan', async () => {
    const ws = new Y.Doc()
    upsertPageMeta(ws, { id: 'p1', title: 'Bài', order: 0, createdAt: '2026-09-06T00:00:00.000Z', nhan })
    const ws2 = new Y.Doc()
    await importIntoWorkspace(ws2, await buildExportState(ws))
    expect(listPages(ws2)[0].nhan).toEqual(nhan)
  })

  it('trang không nhãn không mọc field nhan trong bản xuất', async () => {
    const ws = new Y.Doc()
    upsertPageMeta(ws, { id: 'p1', title: 'Thường', order: 0, createdAt: '2026-09-06T00:00:00.000Z' })
    const out = await buildExportState(ws)
    expect('nhan' in out.pages[0]).toBe(false)
  })

  it('vòng đủ qua file JSON thật (kể cả migratePage) vẫn giữ nhan', async () => {
    const ws = new Y.Doc()
    upsertPageMeta(ws, { id: 'p1', title: 'Bài', order: 0, createdAt: '2026-09-06T00:00:00.000Z', nhan })
    const doc = parseImportedState(JSON.stringify(await buildExportState(ws)))
    expect(doc.ok).toBe(true)
    if (!doc.ok) return
    const ws2 = new Y.Doc()
    await importIntoWorkspace(ws2, doc.state)
    expect(listPages(ws2)[0].nhan).toEqual(nhan)
  })

  it('file nhập có nhãn hỏng/trùng/quá trần → bỏ mục hỏng, gộp trùng, không ném', async () => {
    const doc = parseImportedState(JSON.stringify({
      version: CURRENT_VERSION,
      pages: [{ id: 'p1', title: 'x', blocks: [], nhan: [' Kế  hoạch ', 'kế hoạch', 5, '', 'x'.repeat(41), 'Blog'] }],
    }))
    expect(doc.ok).toBe(true)
    if (!doc.ok) return
    const ws2 = new Y.Doc()
    await importIntoWorkspace(ws2, doc.state)
    expect(listPages(ws2)[0].nhan).toEqual(['Kế hoạch', 'Blog'])
  })
})
